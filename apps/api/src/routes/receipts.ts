import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requirePermission } from '../middlewares/auth.js';
import { sendError, sendOk } from '../lib/response.js';

export const receiptsRouter = Router();
receiptsRouter.use(requireAuth);

const RECEIPT_STATUSES = ['PENDING', 'PAID', 'OVERDUE', 'VOID'] as const;

const receiptItemSchema = z.object({
  description: z.string().trim().min(1).max(200),
  quantity: z.number().min(1).max(1000).default(1),
  unitPriceCents: z.number().int().min(0).max(100_000_000),
});

const createReceiptSchema = z.object({
  customerId: z.string().trim().min(1),
  serviceId: z.string().trim().optional().nullable(),
  periodLabel: z.string().trim().min(2).max(120),
  dueDate: z.string().min(4),
  issuedAt: z.string().optional(),
  currency: z.string().trim().min(3).max(5).default('PEN'),
  igvRate: z.number().int().min(0).max(30).default(18),
  items: z.array(receiptItemSchema).min(1).max(30),
  technology: z.string().trim().max(40).optional().default('FTTH'),
  downloadLabel: z.string().trim().max(40).optional().default('Ilimitada'),
  billingCycleDays: z.number().int().min(1).max(366).optional().default(30),
  downloadMaxMbps: z.number().int().min(0).nullable().optional(),
  uploadMaxMbps: z.number().int().min(0).nullable().optional(),
  notes: z.string().trim().max(2000).optional().nullable(),
});

const updateStatusSchema = z.object({
  status: z.enum(RECEIPT_STATUSES),
});

function paramId(raw: string | string[] | undefined): string {
  return Array.isArray(raw) ? raw[0] ?? '' : raw ?? '';
}

async function generateReceiptCode(tenantId: string | null): Promise<string> {
  const count = await prisma.receipt.count({
    where: tenantId ? { tenantId } : {},
  });
  let seq = count + 1;
  for (let i = 0; i < 30; i++) {
    const candidate = `REC-${String(seq).padStart(4, '0')}`;
    const exists = await prisma.receipt.findFirst({
      where: { ...(tenantId ? { tenantId } : {}), code: candidate },
      select: { id: true },
    });
    if (!exists) return candidate;
    seq += 1;
  }
  return `REC-${Date.now().toString().slice(-6)}`;
}

receiptsRouter.get('/receipts', requirePermission('customers.read'), async (req, res) => {
  const customerId = typeof req.query.customerId === 'string' ? req.query.customerId.trim() : '';
  const statusFilter =
    typeof req.query.status === 'string' &&
    RECEIPT_STATUSES.includes(req.query.status as (typeof RECEIPT_STATUSES)[number])
      ? req.query.status
      : '';
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const sortDir = req.query.sortDir === 'asc' ? 'asc' : 'desc';
  const hasPagination = req.query.page !== undefined || req.query.limit !== undefined;
  const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit ?? '25'), 10) || 25));
  const tenantId = req.auth!.tenantId;

  const where = {
    ...(tenantId ? { tenantId } : {}),
    ...(customerId ? { customerId } : {}),
    ...(statusFilter ? { status: statusFilter } : {}),
    ...(search
      ? {
          OR: [
            { code: { contains: search, mode: 'insensitive' as const } },
            { periodLabel: { contains: search, mode: 'insensitive' as const } },
            { customer: { fullName: { contains: search, mode: 'insensitive' as const } } },
          ],
        }
      : {}),
  };

  const include = {
    customer: {
      select: {
        id: true,
        code: true,
        fullName: true,
        documentType: true,
        documentNumber: true,
        email: true,
        phone: true,
        address: true,
        city: true,
        zone: true,
      },
    },
    service: {
      select: {
        id: true,
        name: true,
        downloadMbps: true,
        uploadMbps: true,
        priceCents: true,
        currency: true,
      },
    },
  };

  if (hasPagination) {
    const [items, total] = await Promise.all([
      prisma.receipt.findMany({
        where,
        orderBy: { issuedAt: sortDir },
        skip: (page - 1) * limit,
        take: limit,
        include,
      }),
      prisma.receipt.count({ where }),
    ]);

    return sendOk(res, {
      items,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    });
  }

  const items = await prisma.receipt.findMany({
    where,
    orderBy: { issuedAt: sortDir },
    take: 250,
    include,
  });

  return sendOk(res, items);
});

receiptsRouter.post('/receipts', requirePermission('customers.update'), async (req, res) => {
  const parsed = createReceiptSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(
      res,
      400,
      'VALIDATION_ERROR',
      'Revisa los datos del recibo.',
      parsed.error.flatten().fieldErrors,
    );
  }

  const d = parsed.data;
  const tenantId = req.auth!.tenantId;

  const customer = await prisma.customer.findFirst({
    where: { id: d.customerId, ...(tenantId ? { tenantId } : {}) },
    include: { service: true },
  });

  if (!customer) {
    return sendError(res, 404, 'NOT_FOUND', 'Cliente no encontrado.');
  }

  const serviceId = d.serviceId !== undefined ? d.serviceId : customer.serviceId;
  const service = serviceId
    ? await prisma.service.findUnique({ where: { id: serviceId } })
    : customer.service;

  const lineItems = d.items.map((item) => ({
    description: item.description,
    quantity: item.quantity,
    unitPriceCents: item.unitPriceCents,
    totalCents: Math.round(item.quantity * item.unitPriceCents),
  }));

  // Prices include IGV (Peru contract standard: "Todos los precios incluyen IGV")
  const totalCents = lineItems.reduce((acc, row) => acc + row.totalCents, 0);
  const igvMultiplier = 1 + d.igvRate / 100;
  const subtotalCents = d.igvRate > 0 ? Math.round(totalCents / igvMultiplier) : totalCents;
  const igvCents = totalCents - subtotalCents;

  const downloadMaxMbps = d.downloadMaxMbps ?? service?.downloadMbps ?? null;
  const uploadMaxMbps = d.uploadMaxMbps ?? service?.uploadMbps ?? null;
  const downloadMinMbps =
    downloadMaxMbps !== null ? Math.round(downloadMaxMbps * 0.7) : null;
  const uploadMinMbps =
    uploadMaxMbps !== null ? Math.round(uploadMaxMbps * 0.7) : null;

  const code = await generateReceiptCode(customer.tenantId ?? tenantId);
  const shareToken = crypto.randomBytes(16).toString('base64url');

  const dueDate = new Date(d.dueDate);
  if (Number.isNaN(dueDate.getTime())) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Fecha de vencimiento inválida.');
  }
  const issuedAt = d.issuedAt && !Number.isNaN(new Date(d.issuedAt).getTime())
    ? new Date(d.issuedAt)
    : new Date();

  const created = await prisma.receipt.create({
    data: {
      tenantId: customer.tenantId ?? tenantId,
      customerId: customer.id,
      serviceId: service?.id ?? null,
      code,
      shareToken,
      periodLabel: d.periodLabel,
      issuedAt,
      dueDate,
      status: 'PENDING',
      currency: d.currency || service?.currency || 'PEN',
      igvRate: d.igvRate,
      subtotalCents,
      igvCents,
      totalCents,
      items: lineItems,
      technicalDetails: {
        planName: service?.name ?? 'Internet Fijo',
        technology: d.technology,
        downloadLabel: d.downloadLabel,
        billingCycleDays: d.billingCycleDays,
        downloadMaxMbps,
        downloadMinMbps,
        uploadMaxMbps,
        uploadMinMbps,
        guaranteedPercent: 70,
        equipmentPolicy:
          'Los equipos (ONT/router) son propiedad del proveedor en calidad de comodato. Deben devolverse dentro de los 15 días calendario de finalizado el contrato.',
      },
      notes: d.notes ?? null,
    },
    include: {
      customer: {
        select: {
          id: true,
          code: true,
          fullName: true,
          documentType: true,
          documentNumber: true,
          email: true,
          phone: true,
          address: true,
          city: true,
          zone: true,
        },
      },
      service: {
        select: {
          id: true,
          name: true,
          downloadMbps: true,
          uploadMbps: true,
          priceCents: true,
          currency: true,
        },
      },
    },
  });

  return sendOk(res, created, undefined, 201);
});

receiptsRouter.patch(
  '/receipts/:id/status',
  requirePermission('customers.update'),
  async (req, res) => {
    const id = paramId(req.params.id);
    const parsed = updateStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Estado de recibo inválido.');
    }

    const existing = await prisma.receipt.findFirst({
      where: { id, ...(req.auth!.tenantId ? { tenantId: req.auth!.tenantId } : {}) },
    });
    if (!existing) {
      return sendError(res, 404, 'NOT_FOUND', 'Recibo no encontrado.');
    }

    const updated = await prisma.receipt.update({
      where: { id: existing.id },
      data: {
        status: parsed.data.status,
        paidAt: parsed.data.status === 'PAID' ? new Date() : null,
      },
    });

    return sendOk(res, updated);
  },
);

receiptsRouter.delete(
  '/receipts/:id',
  requirePermission('customers.delete'),
  async (req, res) => {
    const id = paramId(req.params.id);
    const existing = await prisma.receipt.findFirst({
      where: { id, ...(req.auth!.tenantId ? { tenantId: req.auth!.tenantId } : {}) },
    });
    if (!existing) {
      return sendError(res, 404, 'NOT_FOUND', 'Recibo no encontrado.');
    }
    await prisma.receipt.delete({ where: { id: existing.id } });
    return sendOk(res, { deleted: true });
  },
);
