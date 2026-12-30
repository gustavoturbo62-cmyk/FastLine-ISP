import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requirePermission } from '../middlewares/auth.js';
import { sendError, sendOk } from '../lib/response.js';

export const tenantsRouter = Router();
tenantsRouter.use(requireAuth);

const tenantSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(2)
    .max(40)
    .regex(/^[a-z0-9-]+$/, 'Solo minúsculas, números y guiones'),
  name: z.string().trim().min(2),
  customDomain: z.string().trim().nullable().optional(),
  planId: z.string().nullable().optional(),
  isActive: z.boolean().default(true),
});

tenantsRouter.get('/plans', requirePermission('tenants.read'), async (_req, res) => {
  const plans = await prisma.plan.findMany({ orderBy: { priceMonthly: 'asc' } });
  return sendOk(res, plans);
});

tenantsRouter.get('/tenants', requirePermission('tenants.manage'), async (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const where = search
    ? {
        OR: [
          { name: { contains: search, mode: 'insensitive' as const } },
          { slug: { contains: search, mode: 'insensitive' as const } },
        ],
      }
    : {};
  const tenants = await prisma.tenant.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    include: {
      plan: true,
      subscription: true,
      _count: { select: { memberships: true } },
    },
  });
  const mapped = tenants.map((t) => {
    const ov = (t.brandingOverride ?? {}) as Record<string, unknown>;
    return { ...t, isPrimary: ov.isPrimary === true };
  });
  return sendOk(res, mapped);
});

tenantsRouter.get('/tenants/:id/primary-status', requireAuth, async (req, res) => {
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  if (
    req.auth?.accountType === 'customer' ||
    (req.auth?.roleSlug !== 'superadmin' && req.auth?.tenantId !== id)
  ) {
    return sendError(res, 403, 'FORBIDDEN', 'No tienes acceso al estado de este tenant.');
  }
  const tenant = await prisma.tenant.findUnique({
    where: { id },
    select: { id: true, brandingOverride: true },
  });
  if (!tenant) {
    return sendError(res, 404, 'NOT_FOUND', 'Tenant no encontrado.');
  }
  const ov = (tenant.brandingOverride ?? {}) as Record<string, unknown>;
  return sendOk(res, { id: tenant.id, isPrimary: ov.isPrimary === true });
});

tenantsRouter.post('/tenants/:id/set-primary', requirePermission('tenants.manage'), async (req, res) => {
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const target = await prisma.tenant.findUnique({
    where: { id },
    select: { id: true, name: true, slug: true, brandingOverride: true },
  });
  if (!target) {
    return sendError(res, 404, 'NOT_FOUND', 'Tenant no encontrado.');
  }

  const allTenants = await prisma.tenant.findMany({
    select: { id: true, brandingOverride: true },
  });

  await prisma.$transaction(
    allTenants.map((t) => {
      const prev = (t.brandingOverride && typeof t.brandingOverride === 'object'
        ? (t.brandingOverride as Record<string, unknown>)
        : {}) as Record<string, unknown>;
      const next = { ...prev, isPrimary: t.id === id };
      return prisma.tenant.update({
        where: { id: t.id },
        data: { brandingOverride: next as object },
      });
    }),
  );

  return sendOk(res, {
    id: target.id,
    name: target.name,
    slug: target.slug,
    isPrimary: true,
  });
});

tenantsRouter.post('/tenants', requirePermission('tenants.manage'), async (req, res) => {
  const parsed = tenantSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(
      res,
      400,
      'VALIDATION_ERROR',
      'Datos del tenant inválidos.',
      parsed.error.flatten().fieldErrors,
    );
  }
  const d = parsed.data;

  const existing = await prisma.tenant.findUnique({ where: { slug: d.slug } });
  if (existing) {
    return sendError(res, 409, 'TENANT_SLUG_EXISTS', `Ya existe un tenant con el slug "${d.slug}".`);
  }

  const creator = await prisma.user.findUnique({
    where: { id: req.auth!.sub },
    select: { id: true, roleId: true },
  });

  const created = await prisma.$transaction(async (tx) => {
    const tenant = await tx.tenant.create({
      data: {
        slug: d.slug,
        name: d.name,
        customDomain: d.customDomain || null,
        planId: d.planId || null,
        isActive: d.isActive,
      },
      include: { plan: true },
    });

    if (creator) {
      await tx.tenantMember.create({
        data: {
          tenantId: tenant.id,
          userId: creator.id,
          roleId: creator.roleId,
        },
      });
    }

    return tenant;
  });

  return sendOk(res, created, undefined, 201);
});

tenantsRouter.put('/tenants/:id', requirePermission('tenants.manage'), async (req, res) => {
  const parsed = tenantSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Datos inválidos.');
  }
  const d = parsed.data;
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const updated = await prisma.tenant.update({
    where: { id },
    data: {
      ...(d.slug !== undefined && { slug: d.slug }),
      ...(d.name !== undefined && { name: d.name }),
      ...(d.customDomain !== undefined && { customDomain: d.customDomain || null }),
      ...(d.planId !== undefined && { planId: d.planId || null }),
      ...(d.isActive !== undefined && { isActive: d.isActive }),
    },
    include: { plan: true },
  });
  return sendOk(res, updated);
});
