import { Router, type Request, type Response, type NextFunction } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { hashPassword } from '../lib/password.js';
import { requireAuth } from '../middlewares/auth.js';
import { recordAudit } from '../lib/audit.js';
import { sendError, sendOk } from '../lib/response.js';

export const techniciansRouter = Router();
techniciansRouter.use(requireAuth);

const TECHNICIAN_ROLE_SLUG = 'technician';
const TECHNICIAN_PERMISSIONS = [
  'dashboard.read',
  'customers.read',
  'services.read',
  'installations.read',
  'installations.create',
  'installations.update',
  'backpack.read',
  'maps.read',
  'maps.create',
  'maps.update',
  'messages.read',
  'messages.create',
];

function requireTechPermission(action: 'read' | 'manage') {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.auth) {
      return sendError(res, 401, 'UNAUTHORIZED', 'Sesión requerida.');
    }
    const perms = req.auth.permissions;
    if (
      req.auth.roleSlug === 'superadmin' ||
      req.auth.roleSlug === 'tenant_admin' ||
      perms.includes('users.manage') ||
      perms.includes('technicians.manage') ||
      (action === 'read' &&
        (perms.includes('users.read') ||
          perms.includes('technicians.read') ||
          perms.includes('installations.read')))
    ) {
      return next();
    }
    return sendError(res, 403, 'FORBIDDEN', 'No tienes permisos para gestionar técnicos.');
  };
}

function paramId(raw: string | string[] | undefined): string {
  return Array.isArray(raw) ? raw[0] ?? '' : raw ?? '';
}

async function ensureTechnicianRole() {
  return prisma.role.upsert({
    where: { slug: TECHNICIAN_ROLE_SLUG },
    update: {},
    create: {
      slug: TECHNICIAN_ROLE_SLUG,
      name: 'Técnico',
      description:
        'Personal técnico de campo con rol fijo: actas de instalación, mapa FTTH y atención operativa.',
      permissions: TECHNICIAN_PERMISSIONS,
      isSystem: true,
    },
  });
}

function buildTechnicianWhere(
  roleId: string,
  tenantId: string | null,
  extra?: Prisma.UserWhereInput,
): Prisma.UserWhereInput {
  return {
    AND: [
      { roleId },
      ...(tenantId
        ? [
            {
              memberships: {
                some: { tenantId },
              },
            },
          ]
        : []),
      ...(extra ? [extra] : []),
    ],
  };
}

const createTechnicianSchema = z.object({
  fullName: z.string().trim().min(2, 'Ingresa el nombre completo'),
  email: z.string().trim().email('Correo electrónico inválido'),
  password: z.string().min(8, 'La contraseña debe tener al menos 8 caracteres'),
  isActive: z.boolean().default(true),
});

const updateTechnicianSchema = z.object({
  fullName: z.string().trim().min(2, 'Ingresa el nombre completo').optional(),
  email: z.string().trim().email('Correo electrónico inválido').optional(),
  password: z
    .string()
    .min(8, 'La contraseña debe tener al menos 8 caracteres')
    .optional()
    .or(z.literal('')),
  isActive: z.boolean().optional(),
});

techniciansRouter.get('/technicians/stats', requireTechPermission('read'), async (req, res) => {
  const role = await ensureTechnicianRole();
  const tenantId = req.auth!.tenantId;

  const [total, active, inactive, techIds] = await Promise.all([
    prisma.user.count({ where: buildTechnicianWhere(role.id, tenantId) }),
    prisma.user.count({ where: buildTechnicianWhere(role.id, tenantId, { isActive: true }) }),
    prisma.user.count({ where: buildTechnicianWhere(role.id, tenantId, { isActive: false }) }),
    prisma.user.findMany({
      where: buildTechnicianWhere(role.id, tenantId),
      select: { id: true },
    }),
  ]);

  const ids = techIds.map((t) => t.id);
  const [totalInstallations, completedInstallations] =
    ids.length > 0
      ? await Promise.all([
          prisma.installationRecord.count({
            where: {
              technicianId: { in: ids },
              ...(tenantId ? { tenantId } : {}),
            },
          }),
          prisma.installationRecord.count({
            where: {
              technicianId: { in: ids },
              status: { in: ['INSTALLED', 'COMPLETED'] },
              ...(tenantId ? { tenantId } : {}),
            },
          }),
        ])
      : [0, 0];

  return sendOk(res, {
    total,
    active,
    inactive,
    totalInstallations,
    completedInstallations,
    role: {
      id: role.id,
      slug: role.slug,
      name: role.name,
      permissions: role.permissions,
    },
  });
});

techniciansRouter.get('/technicians', requireTechPermission('read'), async (req, res) => {
  const role = await ensureTechnicianRole();
  const tenantId = req.auth!.tenantId;
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const status = typeof req.query.status === 'string' ? req.query.status.toUpperCase() : 'ALL';
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));

  const extra: Prisma.UserWhereInput = {
    ...(status === 'ACTIVE' ? { isActive: true } : status === 'INACTIVE' ? { isActive: false } : {}),
    ...(search
      ? {
          OR: [
            { fullName: { contains: search, mode: 'insensitive' as const } },
            { email: { contains: search, mode: 'insensitive' as const } },
          ],
        }
      : {}),
  };

  const where = buildTechnicianWhere(role.id, tenantId, extra);

  const [total, items] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        fullName: true,
        email: true,
        avatarUrl: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
        role: { select: { id: true, slug: true, name: true } },
        _count: {
          select: {
            installations: true,
          },
        },
        installations: {
          where: { status: { in: ['INSTALLED', 'COMPLETED'] } },
          select: { id: true },
        },
      },
    }),
  ]);

  const mapped = items.map((u) => ({
    id: u.id,
    fullName: u.fullName,
    email: u.email,
    avatarUrl: u.avatarUrl,
    isActive: u.isActive,
    lastLoginAt: u.lastLoginAt,
    createdAt: u.createdAt,
    role: u.role,
    totalInstallations: u._count.installations,
    completedInstallations: u.installations.length,
  }));

  return sendOk(res, mapped, { page, limit, total });
});

techniciansRouter.post('/technicians', requireTechPermission('manage'), async (req, res) => {
  const parsed = createTechnicianSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(
      res,
      400,
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message ?? 'Datos inválidos.',
      parsed.error.flatten().fieldErrors,
    );
  }
  const role = await ensureTechnicianRole();
  const d = parsed.data;
  const email = d.email.toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    return sendError(res, 409, 'EMAIL_EXISTS', 'Ya existe un usuario con ese correo electrónico.');
  }

  const passwordHash = await hashPassword(d.password);
  const tenantId = req.auth!.tenantId;

  const created = await prisma.user.create({
    data: {
      fullName: d.fullName,
      email,
      passwordHash,
      roleId: role.id, // Fixed role enforced server-side
      isActive: d.isActive,
      ...(tenantId
        ? {
            memberships: {
              create: { tenantId, roleId: role.id },
            },
          }
        : {}),
    },
    select: {
      id: true,
      fullName: true,
      email: true,
      avatarUrl: true,
      isActive: true,
      lastLoginAt: true,
      createdAt: true,
      role: { select: { id: true, slug: true, name: true } },
    },
  });

  await recordAudit({
    userId: req.auth!.sub,
    tenantId,
    action: 'technicians.create',
    entity: 'User',
    metadata: { technicianId: created.id, email: created.email, role: TECHNICIAN_ROLE_SLUG },
    ipAddress: req.ip,
  });

  return sendOk(
    res,
    { ...created, totalInstallations: 0, completedInstallations: 0 },
    undefined,
    201,
  );
});

techniciansRouter.patch('/technicians/:id', requireTechPermission('manage'), async (req, res) => {
  const id = paramId(req.params.id);
  const parsed = updateTechnicianSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(
      res,
      400,
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message ?? 'Datos inválidos.',
    );
  }

  const role = await ensureTechnicianRole();
  const tenantId = req.auth!.tenantId;
  const existing = await prisma.user.findFirst({
    where: buildTechnicianWhere(role.id, tenantId, { id }),
  });
  if (!existing) {
    return sendError(res, 404, 'NOT_FOUND', 'Técnico no encontrado.');
  }

  const d = parsed.data;
  if (d.email && d.email.toLowerCase() !== existing.email) {
    const dup = await prisma.user.findUnique({ where: { email: d.email.toLowerCase() } });
    if (dup) {
      return sendError(res, 409, 'EMAIL_EXISTS', 'Ya existe otro usuario con ese correo.');
    }
  }

  const passwordHash =
    d.password && d.password.trim().length >= 8 ? await hashPassword(d.password) : undefined;

  const updated = await prisma.user.update({
    where: { id },
    data: {
      ...(d.fullName !== undefined ? { fullName: d.fullName } : {}),
      ...(d.email !== undefined ? { email: d.email.toLowerCase() } : {}),
      ...(d.isActive !== undefined ? { isActive: d.isActive } : {}),
      ...(passwordHash ? { passwordHash } : {}),
      roleId: role.id, // Role remains locked to Técnico
    },
    select: {
      id: true,
      fullName: true,
      email: true,
      avatarUrl: true,
      isActive: true,
      lastLoginAt: true,
      createdAt: true,
      role: { select: { id: true, slug: true, name: true } },
    },
  });

  await recordAudit({
    userId: req.auth!.sub,
    tenantId,
    action: 'technicians.update',
    entity: 'User',
    metadata: { technicianId: updated.id, passwordReset: Boolean(passwordHash) },
    ipAddress: req.ip,
  });

  return sendOk(res, updated);
});

techniciansRouter.delete('/technicians/:id', requireTechPermission('manage'), async (req, res) => {
  const id = paramId(req.params.id);
  const role = await ensureTechnicianRole();
  const tenantId = req.auth!.tenantId;

  const existing = await prisma.user.findFirst({
    where: buildTechnicianWhere(role.id, tenantId, { id }),
  });
  if (!existing) {
    return sendError(res, 404, 'NOT_FOUND', 'Técnico no encontrado.');
  }

  await prisma.user.delete({ where: { id } });

  await recordAudit({
    userId: req.auth!.sub,
    tenantId,
    action: 'technicians.delete',
    entity: 'User',
    metadata: { technicianId: id, email: existing.email },
    ipAddress: req.ip,
  });

  return sendOk(res, { deleted: true });
});
