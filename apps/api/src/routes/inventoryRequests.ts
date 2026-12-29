import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requireAnyPermission } from '../middlewares/auth.js';
import { sendError, sendOk } from '../lib/response.js';
import { buildUidTag, computeBackpacks } from '../lib/backpack.js';
import { emitBackpackUpdate } from '../lib/backpackEvents.js';

export const inventoryRequestsRouter = Router();

function tenantScope(tenantId: string | null | undefined) {
  return tenantId ? { tenantId } : {};
}

function computeStatus(stock: number, minStock: number, currentStatus: string): string {
  if (currentStatus === 'Inactivo') return 'Inactivo';
  if (stock <= 0) return 'Agotado';
  if (minStock > 0 && stock <= minStock) return 'Bajo stock';
  return 'Activo';
}

function serializeRequest(r: any) {
  return {
    ...r,
    quantity: Number(r.quantity),
    evidences: Array.isArray(r.evidences) ? r.evidences : [],
  };
}

// Listar solicitudes
inventoryRequestsRouter.get(
  '/inventory-requests',
  requireAuth,
  requireAnyPermission('inventory.read', 'inventory.assign', 'backpack.read', 'installations.read'),
  async (req, res) => {
    const auth = req.auth!;
    const mineOnly = String(req.query.mine || '') === '1';

    const list = await prisma.inventoryRequest.findMany({
      where: {
        ...tenantScope(auth.tenantId),
        ...(mineOnly ? { userId: auth.sub } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    return sendOk(res, { requests: list.map(serializeRequest) });
  },
);

const createSchema = z.object({
  kind: z.enum(['REQUEST_MORE', 'RETURN_REQUEST']),
  productId: z.string().min(1),
  quantity: z.coerce.number().positive('La cantidad debe ser mayor a 0'),
  variantName: z.string().optional().default(''),
  serialMac: z.string().optional().default(''),
  condition: z.enum(['BUENO', 'DANADO', 'EXTRAVIADO']).optional(),
  notes: z.string().optional().default(''),
  evidences: z
    .array(
      z.object({
        type: z.enum(['image', 'video']),
        dataUrl: z.string().min(1),
        name: z.string().optional(),
      }),
    )
    .max(5)
    .optional()
    .default([]),
});

inventoryRequestsRouter.post('/inventory-requests', requireAuth, async (req, res) => {
  const auth = req.auth!;
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Datos inválidos');
  }

  const [dbUser, product] = await Promise.all([
    prisma.user.findUnique({ where: { id: auth.sub }, select: { id: true, fullName: true } }),
    prisma.inventoryProduct.findFirst({ where: { id: parsed.data.productId, ...tenantScope(auth.tenantId) } }),
  ]);

  if (!dbUser || !product) {
    return sendError(res, 404, 'NOT_FOUND', 'Usuario o producto no encontrado.');
  }

  if (parsed.data.kind === 'RETURN_REQUEST') {
    const bps = await computeBackpacks(auth.tenantId, dbUser.id);
    const held = bps[0]?.items.find(
      (i) =>
        i.productId === product.id &&
        i.variantName.trim().toLowerCase() === parsed.data.variantName.trim().toLowerCase() &&
        i.serialMac.trim().toLowerCase() === parsed.data.serialMac.trim().toLowerCase(),
    );
    if (!held || held.quantity < parsed.data.quantity) {
      return sendError(
        res,
        400,
        'INSUFFICIENT_BACKPACK',
        `Solo tienes ${held?.quantity ?? 0} ${product.unit} disponible(s) en tu mochila.`,
      );
    }
  }

  const photos = Array.isArray(product.photos) ? product.photos : [];
  const created = await prisma.inventoryRequest.create({
    data: {
      tenantId: auth.tenantId,
      kind: parsed.data.kind,
      status: 'PENDIENTE',
      userId: dbUser.id,
      userName: dbUser.fullName,
      productId: product.id,
      productName: product.name,
      productCode: product.code,
      productPhoto: typeof photos[0] === 'string' ? photos[0] : null,
      unit: product.unit || 'Unidad',
      variantName: parsed.data.variantName.trim(),
      serialMac: parsed.data.serialMac.trim(),
      quantity: parsed.data.quantity,
      condition: parsed.data.kind === 'RETURN_REQUEST' ? parsed.data.condition || 'BUENO' : null,
      notes: parsed.data.notes.trim(),
      evidences: parsed.data.evidences,
    },
  });

  emitBackpackUpdate(auth.tenantId, {
    action: 'request-created',
    userId: dbUser.id,
    productId: product.id,
  });

  return sendOk(res, { request: serializeRequest(created) }, undefined, 201);
});

const decideSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT']),
  reviewNote: z.string().optional().default(''),
});

inventoryRequestsRouter.post(
  '/inventory-requests/:id/decide',
  requireAuth,
  requireAnyPermission('inventory.assign', 'inventory.update', 'inventory.create'),
  async (req, res) => {
    const auth = req.auth!;
    const id = String(req.params.id);
    const parsed = decideSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Decisión inválida.');
    }

    const reqItem = await prisma.inventoryRequest.findFirst({
      where: { id, ...tenantScope(auth.tenantId) },
    });
    if (!reqItem) {
      return sendError(res, 404, 'NOT_FOUND', 'Solicitud no encontrada.');
    }
    if (reqItem.status !== 'PENDIENTE') {
      return sendError(res, 400, 'ALREADY_PROCESSED', 'Esta solicitud ya fue procesada.');
    }

    const reviewer = await prisma.user.findUnique({
      where: { id: auth.sub },
      select: { fullName: true },
    });
    const reviewerName = reviewer?.fullName || auth.email;

    if (parsed.data.decision === 'REJECT') {
      const updated = await prisma.inventoryRequest.update({
        where: { id: reqItem.id },
        data: {
          status: 'RECHAZADA',
          reviewedBy: reviewerName,
          reviewedAt: new Date(),
          reviewNote: parsed.data.reviewNote.trim(),
        },
      });
      emitBackpackUpdate(auth.tenantId, {
        action: 'request-rejected',
        userId: reqItem.userId,
        productId: reqItem.productId,
      });
      return sendOk(res, { request: serializeRequest(updated) });
    }

    const product = await prisma.inventoryProduct.findFirst({
      where: { id: reqItem.productId, ...tenantScope(auth.tenantId) },
    });
    if (!product) {
      return sendError(res, 404, 'NOT_FOUND', 'El producto ya no existe.');
    }

    const unitCost = Number(product.purchasePrice) || 0;
    const qty = Number(reqItem.quantity);

    if (reqItem.kind === 'REQUEST_MORE') {
      const currentStock = Number(product.stock) || 0;
      if (qty > currentStock) {
        return sendError(
          res,
          400,
          'INSUFFICIENT_STOCK',
          `Stock insuficiente en almacén (disponible: ${currentStock} ${product.unit}).`,
        );
      }
      const nextStock = Math.round((currentStock - qty) * 100) / 100;

      const updated = await prisma.$transaction(async (tx) => {
        await tx.inventoryMovement.create({
          data: {
            tenantId: auth.tenantId,
            productId: product.id,
            kind: 'ASSIGNMENT',
            quantity: qty,
            unitCost,
            totalCost: Math.round(qty * unitCost * 100) / 100,
            status: 'EN_CUSTODIA',
            staffName: reqItem.userName,
            serialMac: reqItem.serialMac,
            variantName: reqItem.variantName,
            notes: buildUidTag(
              reqItem.userId,
              `Solicitud aprobada por ${reviewerName}${reqItem.notes ? ` · ${reqItem.notes}` : ''}`,
            ),
            occurredAt: new Date(),
          },
        });
        await tx.inventoryProduct.update({
          where: { id: product.id },
          data: {
            stock: nextStock,
            status: computeStatus(nextStock, Number(product.minStock), product.status),
          },
        });
        return tx.inventoryRequest.update({
          where: { id: reqItem.id },
          data: {
            status: 'APROBADA',
            reviewedBy: reviewerName,
            reviewedAt: new Date(),
            reviewNote: parsed.data.reviewNote.trim(),
          },
        });
      });

      emitBackpackUpdate(auth.tenantId, {
        action: 'request-approved',
        userId: reqItem.userId,
        productId: reqItem.productId,
      });
      return sendOk(res, { request: serializeRequest(updated) });
    }

    // RETURN_REQUEST
    const condition = reqItem.condition || 'BUENO';
    const returnToStock = condition === 'BUENO';
    const nextStock = returnToStock
      ? Math.round((Number(product.stock) + qty) * 100) / 100
      : Number(product.stock);
    const label =
      condition === 'BUENO'
        ? 'Devolución aprobada (buen estado)'
        : condition === 'DANADO'
        ? 'Devolución aprobada (dañado / merma)'
        : 'Baja aprobada (extraviado)';

    const updated = await prisma.$transaction(async (tx) => {
      await tx.inventoryMovement.create({
        data: {
          tenantId: auth.tenantId,
          productId: product.id,
          kind: returnToStock ? 'RETURN' : 'DAMAGED',
          quantity: qty,
          unitCost,
          totalCost: Math.round(qty * unitCost * 100) / 100,
          status: 'COMPLETADO',
          staffName: reqItem.userName,
          serialMac: reqItem.serialMac,
          variantName: reqItem.variantName,
          notes: buildUidTag(
            reqItem.userId,
            `${label} por ${reviewerName}${reqItem.notes ? ` · ${reqItem.notes}` : ''}`,
          ),
          occurredAt: new Date(),
        },
      });
      if (returnToStock) {
        await tx.inventoryProduct.update({
          where: { id: product.id },
          data: {
            stock: nextStock,
            status: computeStatus(nextStock, Number(product.minStock), product.status),
          },
        });
      }
      return tx.inventoryRequest.update({
        where: { id: reqItem.id },
        data: {
          status: 'APROBADA',
          reviewedBy: reviewerName,
          reviewedAt: new Date(),
          reviewNote: parsed.data.reviewNote.trim(),
        },
      });
    });

    emitBackpackUpdate(auth.tenantId, {
      action: 'request-approved',
      userId: reqItem.userId,
      productId: reqItem.productId,
    });
    return sendOk(res, { request: serializeRequest(updated) });
  },
);
