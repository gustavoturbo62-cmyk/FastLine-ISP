import { Router } from 'express';
import { z } from 'zod';
import { pinFormatSchema } from '@fastline/shared';
import { prisma } from '../lib/prisma.js';
import { hashPassword } from '../lib/password.js';
import { hashPin } from '../lib/crypto.js';
import { requireStaffAuth, requirePermission } from '../middlewares/auth.js';
import { recordAudit } from '../lib/audit.js';
import { sendError, sendOk } from '../lib/response.js';
import { loadHrStore, makeDefaultProfile, saveHrStore } from './hr.js';

export const usersRouter = Router();
usersRouter.use(requireStaffAuth);

function isSuperadmin(req: Express.Request): boolean {
  return req.auth?.roleSlug === 'superadmin';
}

async function assertTargetUserInScope(req: Express.Request, targetUserId: string) {
  const target = await prisma.user.findUnique({
    where: { id: targetUserId },
    select: {
      id: true,
      role: { select: { id: true, slug: true, isSystem: true } },
      memberships: { select: { tenantId: true } },
    },
  });
  if (!target) return { ok: false as const, status: 404, code: 'NOT_FOUND', message: 'Usuario no encontrado.' };
  if (isSuperadmin(req)) return { ok: true as const, target };
  if (target.role.slug === 'superadmin') {
    return { ok: false as const, status: 403, code: 'FORBIDDEN', message: 'No puedes modificar una cuenta Superadmin.' };
  }
  const callerTenantId = req.auth?.tenantId;
  const inTenant = Boolean(callerTenantId && target.memberships.some((m) => m.tenantId === callerTenantId));
  if (!inTenant) {
    return { ok: false as const, status: 404, code: 'NOT_FOUND', message: 'Usuario no encontrado en tu empresa.' };
  }
  return { ok: true as const, target };
}

async function assertRoleAssignable(req: Express.Request, roleId: string) {
  const role = await prisma.role.findUnique({ where: { id: roleId } });
  if (!role) return { ok: false as const, status: 404, code: 'ROLE_NOT_FOUND', message: 'Rol no encontrado.' };
  if (isSuperadmin(req)) return { ok: true as const, role };
  if (role.slug === 'superadmin') {
    return { ok: false as const, status: 403, code: 'FORBIDDEN', message: 'Solo un Superadmin puede asignar el rol Superadmin.' };
  }
  const callerPerms = new Set(req.auth?.permissions ?? []);
  const unauthorized = role.permissions.filter((p) => !callerPerms.has(p));
  if (unauthorized.length > 0) {
    return {
      ok: false as const,
      status: 403,
      code: 'FORBIDDEN',
      message: 'No puedes asignar un rol con permisos superiores a los tuyos.',
    };
  }
  return { ok: true as const, role };
}

const createUserSchema = z.object({
  fullName: z.string().trim().min(2),
  email: z.string().trim().email(),
  password: z.string().min(8),
  pin: pinFormatSchema.optional().nullable().or(z.literal('')),
  roleId: z.string().min(1),
  tenantId: z.string().optional(),
  tenantIds: z.array(z.string().min(1)).optional(),
  isActive: z.boolean().default(true),
  hrProfile: z
    .object({
      dni: z.string().optional().default(''),
      area: z.enum(['CDS', 'ADM', 'VTAS']).optional().default('ADM'),
      position: z.string().optional().default('Colaborador'),
      phone: z.string().optional().default(''),
      emergencyContact: z.string().optional().default(''),
      birthDate: z.string().optional().default(''),
      baseSalary: z.number().min(0).optional().default(0),
      monthlyBonus: z.number().min(0).optional().default(0),
      bonusReason: z.string().optional().default(''),
      workModality: z.string().optional().default('Tienda / Sede Fija (GPS Móvil)'),
      entryTime: z.string().optional().default('08:00'),
      exitTime: z.string().optional().default('17:00'),
      shiftLabel: z.string().optional().default('08:00 - 17:00'),
      workDays: z.array(z.string()).optional().default(['LUN', 'MAR', 'MIE', 'JUE', 'VIE', 'SAB']),
      specialDays: z
        .array(
          z.object({
            day: z.string(),
            shift: z.string(),
            entryTime: z.string(),
          }),
        )
        .optional()
        .default([]),
      contractType: z.string().optional().default('Plazo Fijo (Renovable)'),
      hireDate: z.string().optional().default(''),
      contractEndDate: z.string().optional().default(''),
      pensionRegime: z.string().optional().default('AFP Integra - Comisión Mixta (11.37%)'),
      vacationDays: z.number().min(0).optional().default(15),
      accountStatus: z.enum(['ACTIVE', 'VACATION', 'LICENSE', 'INACTIVE']).optional().default('ACTIVE'),
    })
    .optional(),
});

const updateUserSchema = z.object({
  fullName: z.string().trim().min(2).optional(),
  email: z.string().trim().email().optional(),
  password: z.string().min(8).optional().or(z.literal('')),
  roleId: z.string().min(1).optional(),
  tenantIds: z.array(z.string().min(1)).optional(),
  isActive: z.boolean().optional(),
  pin: pinFormatSchema.optional().nullable().or(z.literal('')),
});

usersRouter.get('/users', requirePermission('users.manage'), async (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 10));

  const tenantScope =
    !isSuperadmin(req) && req.auth?.tenantId
      ? { memberships: { some: { tenantId: req.auth.tenantId } } }
      : {};

  const where = {
    ...tenantScope,
    ...(search
      ? {
          OR: [
            { fullName: { contains: search, mode: 'insensitive' as const } },
            { email: { contains: search, mode: 'insensitive' as const } },
          ],
        }
      : {}),
  };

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
        isActive: true,
        pinLookupHash: true,
        lastLoginAt: true,
        createdAt: true,
        role: { select: { id: true, slug: true, name: true } },
        memberships: {
          select: { tenant: { select: { id: true, name: true, slug: true } } },
        },
      },
    }),
  ]);

  const sanitized = items.map(({ pinLookupHash, ...rest }) => ({
    ...rest,
    hasPin: Boolean(pinLookupHash),
  }));

  return sendOk(res, sanitized, { page, limit, total });
});

usersRouter.post('/users', requirePermission('users.manage'), async (req, res) => {
  const parsed = createUserSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(
      res,
      400,
      'VALIDATION_ERROR',
      'Datos de usuario inválidos.',
      parsed.error.flatten().fieldErrors,
    );
  }
  const d = parsed.data;
  const existing = await prisma.user.findUnique({ where: { email: d.email.toLowerCase() } });
  if (existing) {
    return sendError(res, 409, 'EMAIL_EXISTS', 'Ya existe un usuario con ese correo.');
  }

  const passwordHash = await hashPassword(d.password);
  const rawPin = d.pin?.trim() ? d.pin.trim() : null;
  let pinLookupHash: string | null = null;
  if (rawPin) {
    pinLookupHash = hashPin(rawPin);
    const pinOwner = await prisma.user.findUnique({ where: { pinLookupHash } });
    if (pinOwner) {
      return sendError(res, 409, 'PIN_EXISTS', 'Ese PIN ya está asignado a otro usuario.');
    }
  }

  const roleCheck = await assertRoleAssignable(req, d.roleId);
  if (!roleCheck.ok) {
    return sendError(res, roleCheck.status, roleCheck.code, roleCheck.message);
  }

  const requestedTenantIds = Array.from(
    new Set(
      [
        ...(Array.isArray(d.tenantIds) ? d.tenantIds : []),
        ...(d.tenantId ? [d.tenantId] : []),
      ].filter(Boolean),
    ),
  );

  let targetTenantIds: string[];
  if (isSuperadmin(req)) {
    targetTenantIds =
      requestedTenantIds.length > 0
        ? requestedTenantIds
        : req.auth!.tenantId
          ? [req.auth!.tenantId]
          : [];
  } else {
    const callerMemberships = await prisma.tenantMember.findMany({
      where: { userId: req.auth!.sub },
      select: { tenantId: true },
    });
    const allowedSet = new Set(callerMemberships.map((m) => m.tenantId));
    if (req.auth!.tenantId) allowedSet.add(req.auth!.tenantId);
    const filtered = requestedTenantIds.filter((tid) => allowedSet.has(tid));
    targetTenantIds =
      filtered.length > 0
        ? filtered
        : req.auth!.tenantId
          ? [req.auth!.tenantId]
          : [];
  }

  const user = await prisma.user.create({
    data: {
      fullName: d.fullName,
      email: d.email.toLowerCase(),
      passwordHash,
      pinLookupHash,
      roleId: d.roleId,
      isActive: d.isActive,
      ...(targetTenantIds.length > 0
        ? {
            memberships: {
              createMany: {
                data: targetTenantIds.map((tId) => ({ tenantId: tId, roleId: d.roleId })),
                skipDuplicates: true,
              },
            },
          }
        : {}),
    },
    select: {
      id: true,
      fullName: true,
      email: true,
      isActive: true,
      createdAt: true,
      role: { select: { id: true, slug: true, name: true } },
      memberships: {
        select: { tenant: { select: { id: true, name: true, slug: true } } },
      },
    },
  });

  if (d.hrProfile) {
    const hrTargets = targetTenantIds.length > 0 ? targetTenantIds : [req.auth!.tenantId];
    for (const tid of hrTargets) {
      const store = await loadHrStore(tid);
      const base = makeDefaultProfile(user.id, user.fullName);
      store.profiles[user.id] = {
        ...base,
        ...d.hrProfile,
        userId: user.id,
        fullName: user.fullName,
        updatedAt: new Date().toISOString(),
      };
      await saveHrStore(tid, store);
    }
  }

  await recordAudit({
    userId: req.auth!.sub,
    tenantId: req.auth!.tenantId,
    action: 'users.create',
    entity: 'User',
    metadata: { createdUserId: user.id, email: user.email },
    ipAddress: req.ip,
  });

  return sendOk(res, user, undefined, 201);
});

usersRouter.put('/users/:id', requirePermission('users.manage'), async (req, res) => {
  const parsed = updateUserSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Datos inválidos.');
  }
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const scopeCheck = await assertTargetUserInScope(req, id);
  if (!scopeCheck.ok) {
    return sendError(res, scopeCheck.status, scopeCheck.code, scopeCheck.message);
  }
  const { pin, email, password, tenantIds, ...restData } = parsed.data;
  if (restData.roleId) {
    const roleCheck = await assertRoleAssignable(req, restData.roleId);
    if (!roleCheck.ok) {
      return sendError(res, roleCheck.status, roleCheck.code, roleCheck.message);
    }
  }
  const dataToUpdate: {
    fullName?: string;
    email?: string;
    passwordHash?: string;
    roleId?: string;
    isActive?: boolean;
    pinLookupHash?: string | null;
  } = { ...restData };

  if (email !== undefined) {
    const normalizedEmail = email.toLowerCase();
    const emailOwner = await prisma.user.findFirst({
      where: { email: normalizedEmail, id: { not: id } },
      select: { id: true },
    });
    if (emailOwner) {
      return sendError(res, 409, 'EMAIL_EXISTS', 'Ya existe otro usuario con ese correo.');
    }
    dataToUpdate.email = normalizedEmail;
  }

  if (password && password.length >= 8) {
    dataToUpdate.passwordHash = await hashPassword(password);
  }

  if (pin !== undefined) {
    const cleanPin = pin?.trim() ? pin.trim() : null;
    if (cleanPin) {
      const nextHash = hashPin(cleanPin);
      const pinOwner = await prisma.user.findFirst({
        where: { pinLookupHash: nextHash, id: { not: id } },
      });
      if (pinOwner) {
        return sendError(res, 409, 'PIN_EXISTS', 'Ese PIN ya está asignado a otro usuario.');
      }
      dataToUpdate.pinLookupHash = nextHash;
    } else {
      dataToUpdate.pinLookupHash = null;
    }
  }

  const updated = await prisma.user.update({
    where: { id },
    data: dataToUpdate,
    select: {
      id: true,
      fullName: true,
      email: true,
      isActive: true,
      pinLookupHash: true,
      role: { select: { id: true, slug: true, name: true } },
    },
  });

  if (Array.isArray(tenantIds) && tenantIds.length > 0) {
    const desiredIds = Array.from(new Set(tenantIds.filter(Boolean)));
    let allowedIds = desiredIds;
    if (!isSuperadmin(req)) {
      const callerMemberships = await prisma.tenantMember.findMany({
        where: { userId: req.auth!.sub },
        select: { tenantId: true },
      });
      const callerAllowed = new Set(callerMemberships.map((m) => m.tenantId));
      if (req.auth!.tenantId) callerAllowed.add(req.auth!.tenantId);
      allowedIds = desiredIds.filter((tid) => callerAllowed.has(tid));
    }
    if (allowedIds.length > 0) {
      const effectiveRoleId = restData.roleId ?? scopeCheck.target.role.id;
      const existingMemberships = await prisma.tenantMember.findMany({
        where: { userId: id },
        select: { id: true, tenantId: true },
      });
      const existingSet = new Set(existingMemberships.map((m) => m.tenantId));
      const allowedSet = new Set(allowedIds);
      const toAdd = allowedIds.filter((tid) => !existingSet.has(tid));
      const toRemove = existingMemberships
        .filter((m) => !allowedSet.has(m.tenantId))
        .map((m) => m.id);

      await prisma.$transaction([
        ...(toRemove.length > 0
          ? [prisma.tenantMember.deleteMany({ where: { id: { in: toRemove } } })]
          : []),
        ...(toAdd.length > 0
          ? [
              prisma.tenantMember.createMany({
                data: toAdd.map((tenantId) => ({ userId: id, tenantId, roleId: effectiveRoleId })),
                skipDuplicates: true,
              }),
            ]
          : []),
        ...(restData.roleId
          ? [
              prisma.tenantMember.updateMany({
                where: { userId: id, tenantId: { in: allowedIds } },
                data: { roleId: restData.roleId },
              }),
            ]
          : []),
      ]);
    }
  }

  const memberships = await prisma.tenantMember.findMany({
    where: { userId: id },
    select: { tenant: { select: { id: true, name: true, slug: true } } },
  });

  const { pinLookupHash, ...safeUpdated } = updated;
  return sendOk(res, { ...safeUpdated, hasPin: Boolean(pinLookupHash), memberships });
});

usersRouter.post(
  '/users/:id/pin',
  requirePermission('users.manage'),
  async (req, res) => {
    const schema = z.object({ pin: pinFormatSchema.nullable().or(z.literal('')) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'El PIN debe tener 6 u 8 dígitos numéricos.');
    }
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const scopeCheck = await assertTargetUserInScope(req, id);
    if (!scopeCheck.ok) {
      return sendError(res, scopeCheck.status, scopeCheck.code, scopeCheck.message);
    }
    const cleanPin = parsed.data.pin?.trim() ? parsed.data.pin.trim() : null;
    let pinLookupHash: string | null = null;
    if (cleanPin) {
      pinLookupHash = hashPin(cleanPin);
      const pinOwner = await prisma.user.findFirst({
        where: { pinLookupHash, id: { not: id } },
      });
      if (pinOwner) {
        return sendError(res, 409, 'PIN_EXISTS', 'Ese PIN ya está asignado a otro usuario.');
      }
    }
    await prisma.user.update({ where: { id }, data: { pinLookupHash } });
    return sendOk(res, { hasPin: Boolean(pinLookupHash) });
  },
);

usersRouter.post(
  '/users/:id/reset-password',
  requirePermission('users.manage'),
  async (req, res) => {
    const schema = z.object({ newPassword: z.string().min(8) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Contraseña mínima de 8 caracteres.');
    }
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const scopeCheck = await assertTargetUserInScope(req, id);
    if (!scopeCheck.ok) {
      return sendError(res, scopeCheck.status, scopeCheck.code, scopeCheck.message);
    }
    const passwordHash = await hashPassword(parsed.data.newPassword);
    await prisma.user.update({ where: { id }, data: { passwordHash } });
    return sendOk(res, { reset: true });
  },
);

usersRouter.delete('/users/:id', requirePermission('users.manage'), async (req, res) => {
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  if (id === req.auth!.sub) {
    return sendError(res, 400, 'SELF_DELETE', 'No puedes eliminar tu propia cuenta.');
  }
  const scopeCheck = await assertTargetUserInScope(req, id);
  if (!scopeCheck.ok) {
    return sendError(res, scopeCheck.status, scopeCheck.code, scopeCheck.message);
  }
  await prisma.user.delete({ where: { id } });
  return sendOk(res, { deleted: true });
});

// Roles & Visual Permission Matrix
const roleSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(2)
    .regex(/^[a-z0-9_-]+$/),
  name: z.string().trim().min(2),
  description: z.string().trim().nullable().optional(),
  permissions: z.array(z.string()).default([]),
});

usersRouter.get('/roles', requirePermission('roles.manage'), async (_req, res) => {
  const roles = await prisma.role.findMany({
    orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
    include: { _count: { select: { users: true } } },
  });
  return sendOk(res, roles);
});

usersRouter.post('/roles', requirePermission('roles.manage'), async (req, res) => {
  const parsed = roleSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Datos de rol inválidos.');
  }
  if (!isSuperadmin(req)) {
    const callerPerms = new Set(req.auth?.permissions ?? []);
    if (parsed.data.permissions.some((p) => !callerPerms.has(p))) {
      return sendError(res, 403, 'FORBIDDEN', 'No puedes crear un rol con permisos que no posees.');
    }
  }
  const created = await prisma.role.create({
    data: { ...parsed.data, isSystem: false },
  });
  return sendOk(res, created, undefined, 201);
});

usersRouter.put('/roles/:id', requirePermission('roles.manage'), async (req, res) => {
  const parsed = roleSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Datos inválidos.');
  }
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const existingRole = await prisma.role.findUnique({ where: { id } });
  if (!existingRole) {
    return sendError(res, 404, 'NOT_FOUND', 'Rol no encontrado.');
  }
  if (existingRole.isSystem && !isSuperadmin(req)) {
    return sendError(res, 403, 'FORBIDDEN', 'Solo un Superadmin puede modificar roles del sistema.');
  }
  if (!isSuperadmin(req) && parsed.data.permissions) {
    const callerPerms = new Set(req.auth?.permissions ?? []);
    if (parsed.data.permissions.some((p) => !callerPerms.has(p))) {
      return sendError(res, 403, 'FORBIDDEN', 'No puedes asignar permisos que no posees.');
    }
  }
  const updated = await prisma.role.update({
    where: { id },
    data: parsed.data,
  });
  return sendOk(res, updated);
});

usersRouter.delete('/roles/:id', requirePermission('roles.manage'), async (req, res) => {
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const role = await prisma.role.findUnique({ where: { id } });
  if (!role) return sendError(res, 404, 'NOT_FOUND', 'Rol no encontrado.');
  if (role.isSystem) {
    return sendError(res, 400, 'SYSTEM_ROLE', 'No se pueden eliminar roles del sistema.');
  }
  await prisma.role.delete({ where: { id: role.id } });
  return sendOk(res, { deleted: true });
});

usersRouter.get('/audit-logs', requirePermission('audit.read'), async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const auditWhere = !isSuperadmin(req) && req.auth?.tenantId ? { tenantId: req.auth.tenantId } : {};
  const [total, items] = await Promise.all([
    prisma.auditLog.count({ where: auditWhere }),
    prisma.auditLog.findMany({
      where: auditWhere,
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        user: { select: { fullName: true, email: true } },
        tenant: { select: { name: true, slug: true } },
      },
    }),
  ]);
  return sendOk(res, items, { page, limit, total });
});
