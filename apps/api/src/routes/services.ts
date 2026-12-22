import { Router } from 'express';
import { Prisma } from '@prisma/client';
import {
  SERVICE_CATEGORIES,
  SERVICE_STATUSES,
  createServiceSchema,
  updateServiceSchema,
  type ServiceCategory,
  type ServiceStatus,
} from '@fastline/shared';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requirePermission } from '../middlewares/auth.js';
import { recordAudit } from '../lib/audit.js';
import { sendError, sendOk } from '../lib/response.js';

export const servicesRouter = Router();
servicesRouter.use(requireAuth);

function paramId(raw: string | string[] | undefined): string {
  return Array.isArray(raw) ? raw[0] ?? '' : raw ?? '';
}

function buildTenantFilter(tenantId: string | null): Prisma.ServiceWhereInput {
  if (tenantId) {
    return { tenantId };
  }
  return {};
}

async function generateServiceCode(tenantId: string | null): Promise<string> {
  const count = await prisma.service.count({
    where: buildTenantFilter(tenantId),
  });
  let seq = count + 1;
  for (let attempt = 0; attempt < 20; attempt++) {
    const candidate = `SRV-${String(seq).padStart(4, '0')}`;
    const existing = await prisma.service.findFirst({
      where: {
        ...buildTenantFilter(tenantId),
        code: candidate,
      },
      select: { id: true },
    });
    if (!existing) return candidate;
    seq += 1;
  }
  return `SRV-${Date.now().toString().slice(-6)}`;
}

servicesRouter.get('/services/stats', requirePermission('services.read'), async (req, res) => {
  const tenantWhere = buildTenantFilter(req.auth!.tenantId);

  const [total, active, inactive, draft, featured, avgAgg, allCats] = await Promise.all([
    prisma.service.count({ where: tenantWhere }),
    prisma.service.count({ where: { ...tenantWhere, status: 'ACTIVE' } }),
    prisma.service.count({ where: { ...tenantWhere, status: 'INACTIVE' } }),
    prisma.service.count({ where: { ...tenantWhere, status: 'DRAFT' } }),
    prisma.service.count({ where: { ...tenantWhere, isFeatured: true } }),
    prisma.service.aggregate({
      where: { ...tenantWhere, status: 'ACTIVE' },
      _avg: { priceCents: true },
    }),
    prisma.service.findMany({
      where: tenantWhere,
      select: { category: true, categories: true },
    }),
  ]);

  const byCategory: Record<ServiceCategory, number> = {
    INTERNET: 0,
    TV: 0,
    BUNDLE: 0,
    ADDON: 0,
    OTHER: 0,
  };
  for (const row of allCats) {
    const cats =
      row.categories && row.categories.length > 0
        ? (row.categories as ServiceCategory[])
        : [row.category as ServiceCategory];
    for (const c of new Set(cats)) {
      byCategory[c] = (byCategory[c] ?? 0) + 1;
    }
  }

  return sendOk(res, {
    total,
    active,
    inactive,
    draft,
    featured,
    avgPriceCents: Math.round(avgAgg._avg.priceCents ?? 0),
    byCategory,
  });
});

servicesRouter.get('/services', requirePermission('services.read'), async (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const statusRaw = typeof req.query.status === 'string' ? req.query.status.trim().toUpperCase() : '';
  const categoryRaw =
    typeof req.query.category === 'string' ? req.query.category.trim().toUpperCase() : '';

  const where: Prisma.ServiceWhereInput = {
    ...buildTenantFilter(req.auth!.tenantId),
  };

  if (statusRaw && (SERVICE_STATUSES as readonly string[]).includes(statusRaw)) {
    where.status = statusRaw as ServiceStatus;
  }

  if (categoryRaw && (SERVICE_CATEGORIES as readonly string[]).includes(categoryRaw)) {
    const cat = categoryRaw as ServiceCategory;
    where.OR = [
      ...(where.OR ?? []),
      { categories: { has: cat } },
      { category: cat },
    ];
  }

  if (search) {
    const searchCond: Prisma.ServiceWhereInput = {
      OR: [
        { name: { contains: search, mode: 'insensitive' } },
        { code: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
      ],
    };
    where.AND = [...(Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : []), searchCond];
  }

  const items = await prisma.service.findMany({
    where,
    orderBy: [{ isFeatured: 'desc' }, { createdAt: 'desc' }],
  });

  return sendOk(res, items);
});

servicesRouter.get('/services/:id', requirePermission('services.read'), async (req, res) => {
  const id = paramId(req.params.id);
  const service = await prisma.service.findFirst({
    where: {
      id,
      ...buildTenantFilter(req.auth!.tenantId),
    },
  });

  if (!service) {
    return sendError(res, 404, 'NOT_FOUND', 'Servicio no encontrado.');
  }

  return sendOk(res, service);
});

servicesRouter.post('/services', requirePermission('services.create'), async (req, res) => {
  const parsed = createServiceSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(
      res,
      400,
      'VALIDATION_ERROR',
      'Datos del servicio inválidos.',
      parsed.error.flatten().fieldErrors,
    );
  }

  const d = parsed.data;
  const tenantId = req.auth!.tenantId;
  const code = d.code ?? (await generateServiceCode(tenantId));

  if (d.code) {
    const duplicate = await prisma.service.findFirst({
      where: {
        ...buildTenantFilter(tenantId),
        code: d.code,
      },
      select: { id: true },
    });
    if (duplicate) {
      return sendError(
        res,
        409,
        'CODE_EXISTS',
        `Ya existe un servicio con el código "${d.code}".`,
      );
    }
  }

  try {
    const resolvedCategories: ServiceCategory[] =
      d.categories && d.categories.length > 0
        ? Array.from(new Set(d.categories))
        : [d.category];
    const primaryCategory = resolvedCategories[0];

    const created = await prisma.service.create({
      data: {
        tenantId,
        code,
        name: d.name,
        description: d.description ?? null,
        category: primaryCategory,
        categories: resolvedCategories,
        priceCents: d.priceCents,
        currency: d.currency.toUpperCase(),
        billingCycle: d.billingCycle,
        downloadMbps: d.downloadMbps ?? null,
        uploadMbps: d.uploadMbps ?? null,
        features: d.features,
        isFeatured: d.isFeatured,
        status: d.status,
      },
    });

    await recordAudit({
      userId: req.auth!.sub,
      tenantId,
      action: 'services.create',
      entity: 'Service',
      metadata: { serviceId: created.id, code: created.code, name: created.name },
      ipAddress: req.ip,
    });

    return sendOk(res, created, undefined, 201);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      return sendError(res, 409, 'DUPLICATE_SERVICE', 'Ya existe un servicio con ese código.');
    }
    throw err;
  }
});

servicesRouter.put('/services/:id', requirePermission('services.update'), async (req, res) => {
  const id = paramId(req.params.id);
  const parsed = updateServiceSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(
      res,
      400,
      'VALIDATION_ERROR',
      'Datos del servicio inválidos.',
      parsed.error.flatten().fieldErrors,
    );
  }

  const tenantId = req.auth!.tenantId;
  const existing = await prisma.service.findFirst({
    where: {
      id,
      ...buildTenantFilter(tenantId),
    },
  });

  if (!existing) {
    return sendError(res, 404, 'NOT_FOUND', 'Servicio no encontrado.');
  }

  const d = parsed.data;
  if (d.code && d.code !== existing.code) {
    const duplicate = await prisma.service.findFirst({
      where: {
        ...buildTenantFilter(existing.tenantId),
        code: d.code,
        NOT: { id: existing.id },
      },
      select: { id: true },
    });
    if (duplicate) {
      return sendError(
        res,
        409,
        'CODE_EXISTS',
        `Ya existe otro servicio con el código "${d.code}".`,
      );
    }
  }

  const nextCategories =
    d.categories && d.categories.length > 0
      ? Array.from(new Set(d.categories))
      : undefined;

  const updated = await prisma.service.update({
    where: { id: existing.id },
    data: {
      ...(d.code !== undefined ? { code: d.code } : {}),
      ...(d.name !== undefined ? { name: d.name } : {}),
      ...(d.description !== undefined ? { description: d.description } : {}),
      ...(nextCategories
        ? { categories: nextCategories, category: nextCategories[0] }
        : d.category !== undefined
          ? { category: d.category, categories: [d.category] }
          : {}),
      ...(d.priceCents !== undefined ? { priceCents: d.priceCents } : {}),
      ...(d.currency !== undefined ? { currency: d.currency.toUpperCase() } : {}),
      ...(d.billingCycle !== undefined ? { billingCycle: d.billingCycle } : {}),
      ...(d.downloadMbps !== undefined ? { downloadMbps: d.downloadMbps } : {}),
      ...(d.uploadMbps !== undefined ? { uploadMbps: d.uploadMbps } : {}),
      ...(d.features !== undefined ? { features: d.features } : {}),
      ...(d.isFeatured !== undefined ? { isFeatured: d.isFeatured } : {}),
      ...(d.status !== undefined ? { status: d.status } : {}),
    },
  });

  await recordAudit({
    userId: req.auth!.sub,
    tenantId: existing.tenantId,
    action: 'services.update',
    entity: 'Service',
    metadata: { serviceId: updated.id, code: updated.code, status: updated.status },
    ipAddress: req.ip,
  });

  return sendOk(res, updated);
});

servicesRouter.delete('/services/:id', requirePermission('services.delete'), async (req, res) => {
  const id = paramId(req.params.id);
  const existing = await prisma.service.findFirst({
    where: {
      id,
      ...buildTenantFilter(req.auth!.tenantId),
    },
  });

  if (!existing) {
    return sendError(res, 404, 'NOT_FOUND', 'Servicio no encontrado.');
  }

  await prisma.service.delete({ where: { id: existing.id } });

  await recordAudit({
    userId: req.auth!.sub,
    tenantId: existing.tenantId,
    action: 'services.delete',
    entity: 'Service',
    metadata: { serviceId: existing.id, code: existing.code, name: existing.name },
    ipAddress: req.ip,
  });

  return sendOk(res, { deleted: true });
});
