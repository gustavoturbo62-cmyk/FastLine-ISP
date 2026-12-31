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
import { decryptSecret } from '../lib/crypto.js';
import { buildMikroTikRateLimit } from '../lib/ipam.js';
import { parseMikroTikConnection, upsertMikroTikPppProfile } from '../lib/mikrotik.js';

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

function computePriceBreakdown(d: {
  priceCents?: number;
  basePriceCents?: number | null;
  taxPercent?: number | null;
}) {
  const tax = d.taxPercent ?? null;
  let base = d.basePriceCents ?? null;
  let total = d.priceCents;

  if (base !== null && tax !== null && tax >= 0) {
    total = Math.round(base * (1 + tax / 100));
  } else if (total !== undefined && tax !== null && tax > 0 && base === null) {
    base = Math.round(total / (1 + tax / 100));
  }
  return { priceCents: total, basePriceCents: base, taxPercent: tax };
}

function serializeService(s: any) {
  return {
    ...s,
    taxPercent: s.taxPercent !== null && s.taxPercent !== undefined ? Number(s.taxPercent) : null,
  };
}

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

  return sendOk(res, items.map(serializeService));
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

  return sendOk(res, serializeService(service));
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

    const pricing = computePriceBreakdown({
      priceCents: d.priceCents,
      basePriceCents: d.basePriceCents,
      taxPercent: d.taxPercent,
    });

    const created = await prisma.service.create({
      data: {
        tenantId,
        code,
        name: d.name,
        description: d.description ?? null,
        category: primaryCategory,
        categories: resolvedCategories,
        priceCents: pricing.priceCents ?? d.priceCents,
        basePriceCents: pricing.basePriceCents,
        taxPercent: pricing.taxPercent,
        currency: d.currency.toUpperCase(),
        billingCycle: d.billingCycle,
        downloadMbps: d.downloadMbps ?? (d.downloadKbps ? Math.round(d.downloadKbps / 1000) : null),
        uploadMbps: d.uploadMbps ?? (d.uploadKbps ? Math.round(d.uploadKbps / 1000) : null),
        qosMode: d.qosMode ?? 'NONE',
        downloadKbps: d.downloadKbps ?? (d.downloadMbps ? d.downloadMbps * 1000 : null),
        uploadKbps: d.uploadKbps ?? (d.uploadMbps ? d.uploadMbps * 1000 : null),
        burstLimitDownKbps: d.burstLimitDownKbps ?? null,
        burstLimitUpKbps: d.burstLimitUpKbps ?? null,
        burstThresholdDownKbps: d.burstThresholdDownKbps ?? null,
        burstThresholdUpKbps: d.burstThresholdUpKbps ?? null,
        burstTimeDownSec: d.burstTimeDownSec ?? null,
        burstTimeUpSec: d.burstTimeUpSec ?? null,
        speedtestControlEnabled: d.speedtestControlEnabled ?? false,
        speedtestDownKbps: d.speedtestDownKbps ?? null,
        speedtestUpKbps: d.speedtestUpKbps ?? null,
        smartoltDownProfile: d.smartoltDownProfile ?? null,
        smartoltUpProfile: d.smartoltUpProfile ?? null,
        cableType: d.cableType ?? null,
        channelCount: d.channelCount ?? null,
        mikrotikProfileName: d.mikrotikProfileName ?? null,
        applyToAllRouters: d.applyToAllRouters ?? false,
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

    return sendOk(res, serializeService(created), undefined, 201);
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

  const pricing =
    d.basePriceCents !== undefined || d.taxPercent !== undefined || d.priceCents !== undefined
      ? computePriceBreakdown({
          priceCents: d.priceCents ?? existing.priceCents,
          basePriceCents:
            d.basePriceCents !== undefined ? d.basePriceCents : existing.basePriceCents,
          taxPercent:
            d.taxPercent !== undefined
              ? d.taxPercent
              : existing.taxPercent !== null
              ? Number(existing.taxPercent)
              : null,
        })
      : null;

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
      ...(pricing?.priceCents !== undefined ? { priceCents: pricing.priceCents } : {}),
      ...(pricing ? { basePriceCents: pricing.basePriceCents, taxPercent: pricing.taxPercent } : {}),
      ...(d.currency !== undefined ? { currency: d.currency.toUpperCase() } : {}),
      ...(d.billingCycle !== undefined ? { billingCycle: d.billingCycle } : {}),
      ...(d.downloadMbps !== undefined ? { downloadMbps: d.downloadMbps } : {}),
      ...(d.uploadMbps !== undefined ? { uploadMbps: d.uploadMbps } : {}),
      ...(d.qosMode !== undefined ? { qosMode: d.qosMode } : {}),
      ...(d.downloadKbps !== undefined ? { downloadKbps: d.downloadKbps } : {}),
      ...(d.uploadKbps !== undefined ? { uploadKbps: d.uploadKbps } : {}),
      ...(d.burstLimitDownKbps !== undefined ? { burstLimitDownKbps: d.burstLimitDownKbps } : {}),
      ...(d.burstLimitUpKbps !== undefined ? { burstLimitUpKbps: d.burstLimitUpKbps } : {}),
      ...(d.burstThresholdDownKbps !== undefined ? { burstThresholdDownKbps: d.burstThresholdDownKbps } : {}),
      ...(d.burstThresholdUpKbps !== undefined ? { burstThresholdUpKbps: d.burstThresholdUpKbps } : {}),
      ...(d.burstTimeDownSec !== undefined ? { burstTimeDownSec: d.burstTimeDownSec } : {}),
      ...(d.burstTimeUpSec !== undefined ? { burstTimeUpSec: d.burstTimeUpSec } : {}),
      ...(d.speedtestControlEnabled !== undefined ? { speedtestControlEnabled: d.speedtestControlEnabled } : {}),
      ...(d.speedtestDownKbps !== undefined ? { speedtestDownKbps: d.speedtestDownKbps } : {}),
      ...(d.speedtestUpKbps !== undefined ? { speedtestUpKbps: d.speedtestUpKbps } : {}),
      ...(d.smartoltDownProfile !== undefined ? { smartoltDownProfile: d.smartoltDownProfile } : {}),
      ...(d.smartoltUpProfile !== undefined ? { smartoltUpProfile: d.smartoltUpProfile } : {}),
      ...(d.cableType !== undefined ? { cableType: d.cableType } : {}),
      ...(d.channelCount !== undefined ? { channelCount: d.channelCount } : {}),
      ...(d.mikrotikProfileName !== undefined ? { mikrotikProfileName: d.mikrotikProfileName } : {}),
      ...(d.applyToAllRouters !== undefined ? { applyToAllRouters: d.applyToAllRouters } : {}),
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

  return sendOk(res, serializeService(updated));
});

servicesRouter.post('/services/:id/sync-mikrotik', requirePermission('services.update'), async (req, res) => {
  const id = paramId(req.params.id);
  const routerId = typeof req.body?.routerId === 'string' ? req.body.routerId.trim() : '';
  const service = await prisma.service.findFirst({
    where: { id, ...buildTenantFilter(req.auth!.tenantId) },
  });
  if (!service) return sendError(res, 404, 'NOT_FOUND', 'Servicio no encontrado.');

  const allConns = await prisma.apiConnection.findMany({ where: { isEnabled: true } });
  const tenantId = req.auth!.tenantId;
  const routers = allConns.filter((c) => {
    const extra = (c.extraConfig ?? null) as Record<string, unknown> | null;
    const ct = typeof extra?.tenantId === 'string' ? extra.tenantId.trim() : null;
    if (tenantId && ct && ct !== tenantId) return false;
    if (routerId) return c.id === routerId;
    const s = (c.slug || '').toLowerCase();
    const n = (c.name || '').toLowerCase();
    const kind = String(extra?.networkKind || '').toLowerCase();
    return kind === 'mikrotik' || s.includes('mikrotik') || n.includes('mikrotik') || n.includes('routeros');
  });

  if (routers.length === 0) {
    return sendError(res, 404, 'NO_ROUTERS', 'No hay routers MikroTik disponibles para sincronizar.');
  }

  const profileName =
    service.mikrotikProfileName?.trim() ||
    service.name.replace(/[^a-zA-Z0-9_-]/g, '_').toUpperCase().slice(0, 48);
  const rateLimit = buildMikroTikRateLimit({
    uploadKbps: service.uploadKbps ?? (service.uploadMbps ? service.uploadMbps * 1000 : null),
    downloadKbps: service.downloadKbps ?? (service.downloadMbps ? service.downloadMbps * 1000 : null),
    burstLimitUpKbps: service.burstLimitUpKbps,
    burstLimitDownKbps: service.burstLimitDownKbps,
    burstThresholdUpKbps: service.burstThresholdUpKbps,
    burstThresholdDownKbps: service.burstThresholdDownKbps,
    burstTimeUpSec: service.burstTimeUpSec,
    burstTimeDownSec: service.burstTimeDownSec,
  });

  const results = [];
  for (const r of routers) {
    const dec = (enc: string | null) => {
      if (!enc) return '';
      try { return decryptSecret(enc); } catch { return ''; }
    };
    const mkRes = await upsertMikroTikPppProfile(
      parseMikroTikConnection({
        name: r.name,
        baseUrl: r.baseUrl,
        apiKey: dec(r.apiKeyEnc),
        apiSecret: dec(r.apiSecretEnc),
      }),
      {
        name: profileName,
        rateLimit: service.qosMode === 'NONE' || service.qosMode === 'OLT_PROFILE' ? null : rateLimit,
        comment: `FASTLINE ${service.code || ''} · ${service.name} (${service.qosMode})`,
      },
    );
    results.push({ routerId: r.id, routerName: r.name, ...mkRes });
  }

  return sendOk(res, { profileName, rateLimit, results });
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
