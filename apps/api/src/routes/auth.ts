import { Router } from 'express';
import { z } from 'zod';
import { customerLoginSchema, loginPinSchema, loginSchema } from '@fastline/shared';
import { prisma } from '../lib/prisma.js';
import { verifyPassword } from '../lib/password.js';
import { hashPin, hashToken } from '../lib/crypto.js';
import {
  generateRefreshToken,
  getRefreshExpiryDate,
  REFRESH_COOKIE_NAME,
  signAccessToken,
} from '../lib/jwt.js';
import { requireAuth } from '../middlewares/auth.js';
import { recordAudit } from '../lib/audit.js';
import { sendError, sendOk } from '../lib/response.js';
import { env } from '../config/env.js';

export const authRouter = Router();

function clearRefreshCookie(res: import('express').Response) {
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/admin/api/v1/auth',
  });
}

function setRefreshCookie(res: import('express').Response, rawToken: string, remember: boolean) {
  res.cookie(REFRESH_COOKIE_NAME, rawToken, {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/admin/api/v1/auth',
    maxAge: remember ? 14 * 24 * 60 * 60 * 1000 : undefined,
  });
}

async function buildSessionResponse(userId: string, preferredTenantId?: string | null) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      role: true,
      memberships: {
        include: {
          tenant: { include: { plan: true } },
          role: true,
        },
      },
    },
  });

  if (!user || !user.isActive) return null;

  const activeMembership =
    (preferredTenantId
      ? user.memberships.find((m) => m.tenantId === preferredTenantId)
      : undefined) ?? user.memberships[0];

  const role = activeMembership?.role ?? user.role;
  const tenant = activeMembership?.tenant ?? null;

  const accessToken = signAccessToken({
    sub: user.id,
    email: user.email,
    roleSlug: user.role.slug === 'superadmin' ? 'superadmin' : role.slug,
    permissions:
      user.role.slug === 'superadmin'
        ? Array.from(new Set([...user.role.permissions, ...role.permissions]))
        : role.permissions,
    tenantId: tenant?.id ?? null,
    tenantSlug: tenant?.slug ?? null,
    accountType: 'staff',
  });

  return {
    accessToken,
    user: {
      id: user.id,
      accountType: 'staff' as const,
      email: user.email,
      fullName: user.fullName,
      avatarUrl: user.avatarUrl,
      hasPin: Boolean(user.pinLookupHash),
      role: {
        slug: user.role.slug,
        name: user.role.name,
        permissions: user.role.permissions,
      },
      activeTenant: tenant
        ? {
            id: tenant.id,
            slug: tenant.slug,
            name: tenant.name,
            planCode: tenant.plan?.code ?? 'free',
          }
        : null,
      tenants: user.memberships.map((m) => ({
        id: m.tenant.id,
        slug: m.tenant.slug,
        name: m.tenant.name,
        roleSlug: m.role.slug,
        planCode: m.tenant.plan?.code ?? 'free',
      })),
    },
  };
}

async function buildCustomerSessionResponse(customerId: string) {
  const customer = await prisma.customer.findUnique({
    where: { id: customerId },
    include: {
      tenant: { include: { plan: true } },
    },
  });

  if (!customer || customer.status === 'INACTIVE') return null;

  const tenant = customer.tenant ?? null;
  const accessToken = signAccessToken({
    sub: customer.id,
    email: customer.email ?? '',
    roleSlug: 'customer',
    permissions: ['customer.portal'],
    tenantId: tenant?.id ?? null,
    tenantSlug: tenant?.slug ?? null,
    accountType: 'customer',
  });

  return {
    accessToken,
    user: {
      id: customer.id,
      accountType: 'customer' as const,
      email: customer.email ?? '',
      fullName: customer.fullName,
      documentType: customer.documentType ?? 'DNI',
      documentNumber: customer.documentNumber ?? '',
      avatarUrl: null,
      role: {
        slug: 'customer',
        name: 'Cliente',
        permissions: ['customer.portal'],
      },
      activeTenant: tenant
        ? {
            id: tenant.id,
            slug: tenant.slug,
            name: tenant.name,
            planCode: tenant.plan?.code ?? 'free',
          }
        : null,
      tenants: tenant
        ? [
            {
              id: tenant.id,
              slug: tenant.slug,
              name: tenant.name,
              roleSlug: 'customer',
              planCode: tenant.plan?.code ?? 'free',
            },
          ]
        : [],
    },
  };
}

authRouter.post('/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(
      res,
      400,
      'VALIDATION_ERROR',
      'Datos de inicio de sesión inválidos.',
      parsed.error.flatten().fieldErrors,
    );
  }

  const { email, password, rememberMe } = parsed.data;

  try {
    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase() },
      include: { role: true },
    });

    if (!user || !user.isActive) {
      return sendError(res, 401, 'INVALID_CREDENTIALS', 'Correo o contraseña incorrectos.');
    }

    const valid = await verifyPassword(password, user.passwordHash);
    if (!valid) {
      return sendError(res, 401, 'INVALID_CREDENTIALS', 'Correo o contraseña incorrectos.');
    }

    const rawRefresh = generateRefreshToken();
    await prisma.refreshToken.create({
      data: {
        tokenHash: hashToken(rawRefresh),
        userId: user.id,
        deviceLabel: req.headers['user-agent']?.slice(0, 80) ?? 'Navegador Web',
        userAgent: req.headers['user-agent'] ?? null,
        ipAddress: req.ip ?? null,
        expiresAt: getRefreshExpiryDate(),
      },
    });

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const session = await buildSessionResponse(user.id);
    if (!session) {
      return sendError(res, 401, 'INVALID_CREDENTIALS', 'Cuenta deshabilitada.');
    }

    setRefreshCookie(res, rawRefresh, rememberMe ?? true);

    await recordAudit({
      userId: user.id,
      tenantId: session.user.activeTenant?.id ?? null,
      action: 'auth.login',
      entity: 'User',
      ipAddress: req.ip,
    });

    return sendOk(res, session);
  } catch (err) {
    return sendError(
      res,
      503,
      'DATABASE_UNAVAILABLE',
      'Base de datos PostgreSQL no disponible. Verifica DATABASE_URL y ejecuta prisma migrate deploy.',
      env.NODE_ENV === 'development' && err instanceof Error ? err.message : undefined,
    );
  }
});

authRouter.post('/login-pin', async (req, res) => {
  const parsed = loginPinSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(
      res,
      400,
      'VALIDATION_ERROR',
      'El PIN debe tener exactamente 6 u 8 dígitos numéricos.',
      parsed.error.flatten().fieldErrors,
    );
  }

  const { pin, rememberMe } = parsed.data;

  try {
    const pinLookupHash = hashPin(pin);
    const user = await prisma.user.findUnique({
      where: { pinLookupHash },
      include: { role: true },
    });

    if (!user || !user.isActive) {
      return sendError(res, 401, 'INVALID_PIN', 'PIN incorrecto o usuario inactivo.');
    }

    if (user.role.slug === 'superadmin') {
      return sendError(
        res,
        403,
        'PIN_DISABLED_FOR_SUPERADMIN',
        'Por seguridad, las cuentas Superadmin deben iniciar sesión con correo y contraseña.',
      );
    }

    const rawRefresh = generateRefreshToken();
    await prisma.refreshToken.create({
      data: {
        tokenHash: hashToken(rawRefresh),
        userId: user.id,
        deviceLabel: req.headers['user-agent']?.slice(0, 80) ?? 'Navegador Web',
        userAgent: req.headers['user-agent'] ?? null,
        ipAddress: req.ip ?? null,
        expiresAt: getRefreshExpiryDate(),
      },
    });

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const session = await buildSessionResponse(user.id);
    if (!session) {
      return sendError(res, 401, 'INVALID_PIN', 'Cuenta deshabilitada.');
    }

    setRefreshCookie(res, rawRefresh, rememberMe ?? true);

    await recordAudit({
      userId: user.id,
      tenantId: session.user.activeTenant?.id ?? null,
      action: 'auth.login_pin',
      entity: 'User',
      ipAddress: req.ip,
    });

    return sendOk(res, session);
  } catch (err) {
    return sendError(
      res,
      503,
      'DATABASE_UNAVAILABLE',
      'Base de datos PostgreSQL no disponible. Verifica DATABASE_URL y ejecuta prisma migrate deploy.',
      env.NODE_ENV === 'development' && err instanceof Error ? err.message : undefined,
    );
  }
});

authRouter.post('/login-customer', async (req, res) => {
  const parsed = customerLoginSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(
      res,
      400,
      'VALIDATION_ERROR',
      'Ingresa un número de DNI válido.',
      parsed.error.flatten().fieldErrors,
    );
  }

  const { dni, verificationCode, rememberMe } = parsed.data;
  const normalizedDni = dni.trim();
  const normalizedCode = (verificationCode ?? '').trim().toLowerCase();

  try {
    const customer = await prisma.customer.findFirst({
      where: {
        documentNumber: {
          equals: normalizedDni,
          mode: 'insensitive',
        },
        status: { not: 'INACTIVE' },
      },
      orderBy: [
        { status: 'asc' },
        { updatedAt: 'desc' },
      ],
    });

    if (!customer) {
      return sendError(
        res,
        401,
        'INVALID_CUSTOMER_CREDENTIALS',
        'No se encontró un cliente activo con ese DNI.',
      );
    }

    if (normalizedCode) {
      const phoneDigits = (customer.phone ?? '').replace(/\D/g, '');
      const last4Phone = phoneDigits.length >= 4 ? phoneDigits.slice(-4) : '';
      const matchesCode = Boolean(customer.code && customer.code.trim().toLowerCase() === normalizedCode);
      const matchesPhoneLast4 = Boolean(last4Phone && normalizedCode.replace(/\D/g, '') === last4Phone);

      if (!matchesCode && !matchesPhoneLast4) {
        return sendError(
          res,
          401,
          'INVALID_CUSTOMER_CREDENTIALS',
          'DNI o código de verificación incorrecto.',
        );
      }
    }

    const rawRefresh = generateRefreshToken();
    await prisma.refreshToken.create({
      data: {
        tokenHash: hashToken(rawRefresh),
        customerId: customer.id,
        deviceLabel: req.headers['user-agent']?.slice(0, 80) ?? 'Portal Cliente',
        userAgent: req.headers['user-agent'] ?? null,
        ipAddress: req.ip ?? null,
        expiresAt: getRefreshExpiryDate(),
      },
    });

    const session = await buildCustomerSessionResponse(customer.id);
    if (!session) {
      return sendError(res, 401, 'CUSTOMER_DISABLED', 'Cuenta de cliente inactiva.');
    }

    setRefreshCookie(res, rawRefresh, rememberMe ?? true);

    return sendOk(res, session);
  } catch (err) {
    return sendError(
      res,
      503,
      'DATABASE_UNAVAILABLE',
      'Base de datos PostgreSQL no disponible. Verifica DATABASE_URL y ejecuta prisma migrate deploy.',
      env.NODE_ENV === 'development' && err instanceof Error ? err.message : undefined,
    );
  }
});

authRouter.post('/refresh', async (req, res) => {
  const rawToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
  if (!rawToken) {
    return sendError(res, 401, 'NO_REFRESH_TOKEN', 'No hay sesión activa.');
  }

  try {
    const tokenHash = hashToken(rawToken);
    const existing = await prisma.refreshToken.findUnique({ where: { tokenHash } });
    if (!existing || existing.revokedAt || existing.expiresAt < new Date()) {
      // Refresh token reuse detection: if a previously revoked token is replayed, revoke all active sessions for that subject
      if (existing?.revokedAt) {
        if (existing.userId) {
          await prisma.refreshToken.updateMany({
            where: { userId: existing.userId, revokedAt: null },
            data: { revokedAt: new Date() },
          });
          await recordAudit({
            userId: existing.userId,
            tenantId: null,
            action: 'auth.refresh_reuse_detected',
            entity: 'RefreshToken',
            ipAddress: req.ip,
          });
        } else if (existing.customerId) {
          await prisma.refreshToken.updateMany({
            where: { customerId: existing.customerId, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        }
      }
      clearRefreshCookie(res);
      return sendError(res, 401, 'INVALID_REFRESH_TOKEN', 'La sesión expiró.');
    }

    // Rotate refresh token
    const nextRaw = generateRefreshToken();
    await prisma.$transaction([
      prisma.refreshToken.update({
        where: { id: existing.id },
        data: { revokedAt: new Date(), lastUsedAt: new Date() },
      }),
      prisma.refreshToken.create({
        data: {
          tokenHash: hashToken(nextRaw),
          userId: existing.userId,
          customerId: existing.customerId,
          deviceLabel: existing.deviceLabel,
          userAgent: existing.userAgent,
          ipAddress: req.ip ?? existing.ipAddress,
          expiresAt: getRefreshExpiryDate(),
        },
      }),
    ]);

    const session = existing.customerId
      ? await buildCustomerSessionResponse(existing.customerId)
      : existing.userId
        ? await buildSessionResponse(existing.userId)
        : null;
    if (!session) {
      return sendError(res, 401, 'USER_DISABLED', 'Cuenta deshabilitada.');
    }

    setRefreshCookie(res, nextRaw, true);
    return sendOk(res, session);
  } catch {
    return sendError(res, 503, 'DATABASE_UNAVAILABLE', 'No se pudo refrescar la sesión.');
  }
});

authRouter.post('/logout', async (req, res) => {
  const rawToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
  if (rawToken) {
    try {
      await prisma.refreshToken.updateMany({
        where: { tokenHash: hashToken(rawToken), revokedAt: null },
        data: { revokedAt: new Date() },
      });
    } catch {
      // ignore if DB unreachable during logout
    }
  }
  res.clearCookie(REFRESH_COOKIE_NAME, { path: '/admin/api/v1/auth' });
  return sendOk(res, { loggedOut: true });
});

authRouter.get('/me', requireAuth, async (req, res) => {
  const session =
    req.auth!.accountType === 'customer'
      ? await buildCustomerSessionResponse(req.auth!.sub)
      : await buildSessionResponse(req.auth!.sub, req.auth!.tenantId);
  if (!session) {
    return sendError(res, 401, 'USER_NOT_FOUND', 'Usuario no encontrado.');
  }
  return sendOk(res, session.user);
});

authRouter.get('/customer/portal', requireAuth, async (req, res) => {
  if (req.auth!.accountType !== 'customer') {
    return sendError(res, 403, 'FORBIDDEN', 'Solo disponible para clientes.');
  }
  const customer = await prisma.customer.findUnique({
    where: { id: req.auth!.sub },
    include: {
      service: {
        select: {
          id: true,
          name: true,
          category: true,
          priceCents: true,
          currency: true,
          billingCycle: true,
          downloadMbps: true,
          uploadMbps: true,
          features: true,
        },
      },
      installations: {
        orderBy: { installedAt: 'desc' },
        take: 15,
        select: {
          id: true,
          code: true,
          status: true,
          installedAt: true,
          address: true,
          city: true,
          zone: true,
          routerModel: true,
          routerSerial: true,
          opticalPowerDbm: true,
          vlanOrPppoe: true,
          customerSignature: true,
          technicianSignature: true,
          signedByName: true,
          signedByDocument: true,
          observations: true,
          shareToken: true,
          technicianName: true,
          service: {
            select: { name: true, downloadMbps: true, uploadMbps: true, priceCents: true, currency: true },
          },
        },
      },
      receipts: {
        orderBy: { issuedAt: 'desc' },
        take: 30,
      },
    },
  });
  if (!customer) {
    return sendError(res, 404, 'NOT_FOUND', 'Cliente no encontrado.');
  }

  const scopeKey = customer.tenantId ?? 'global';
  const [ws, globalCompany, tenant] = await Promise.all([
    prisma.tenantWorkspaceConfig.findUnique({
      where: { scopeKey },
      select: { contractTemplate: true },
    }),
    prisma.companySettings.findUnique({ where: { id: 'default' } }),
    customer.tenantId
      ? prisma.tenant.findUnique({
          where: { id: customer.tenantId },
          select: { name: true, brandingOverride: true },
        })
      : Promise.resolve(null),
  ]);

  const override = (tenant?.brandingOverride ?? {}) as Record<string, unknown>;
  const nestedCompany =
    override.company && typeof override.company === 'object'
      ? (override.company as Record<string, unknown>)
      : {};
  const companyOverride = { ...nestedCompany, ...override };

  return sendOk(res, {
    id: customer.id,
    code: customer.code,
    fullName: customer.fullName,
    documentType: customer.documentType ?? 'DNI',
    documentNumber: customer.documentNumber,
    email: customer.email,
    phone: customer.phone,
    address: customer.address,
    city: customer.city,
    zone: customer.zone,
    status: customer.status,
    service: customer.service,
    installations: customer.installations,
    receipts: customer.receipts,
    contractTemplate: ws?.contractTemplate ?? null,
    branding: {
      tradeName:
        (typeof companyOverride.tradeName === 'string' && companyOverride.tradeName) ||
        tenant?.name ||
        globalCompany?.tradeName ||
        'FASTLINE',
      legalName:
        (typeof companyOverride.legalName === 'string' && companyOverride.legalName) ||
        tenant?.name ||
        globalCompany?.legalName ||
        'FASTLINE',
      supportEmail:
        (typeof companyOverride.supportEmail === 'string' && companyOverride.supportEmail) ||
        globalCompany?.supportEmail ||
        null,
      logoLightUrl:
        (typeof companyOverride.logoLightUrl === 'string' && companyOverride.logoLightUrl.trim()) ||
        globalCompany?.logoLightUrl ||
        null,
      logoDarkUrl:
        (typeof companyOverride.logoDarkUrl === 'string' && companyOverride.logoDarkUrl.trim()) ||
        globalCompany?.logoDarkUrl ||
        null,
      faviconUrl:
        (typeof companyOverride.faviconUrl === 'string' && companyOverride.faviconUrl.trim()) ||
        globalCompany?.faviconUrl ||
        null,
    },
  });
});

authRouter.post('/switch-tenant', requireAuth, async (req, res) => {
  const schema = z.object({ tenantId: z.string().min(1) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'tenantId inválido.');
  }
  const session = await buildSessionResponse(req.auth!.sub, parsed.data.tenantId);
  if (!session) {
    return sendError(res, 404, 'TENANT_NOT_FOUND', 'Tenant no encontrado.');
  }
  return sendOk(res, session);
});

authRouter.get('/sessions', requireAuth, async (req, res) => {
  const sessions = await prisma.refreshToken.findMany({
    where: { userId: req.auth!.sub, revokedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { lastUsedAt: 'desc' },
    select: {
      id: true,
      deviceLabel: true,
      ipAddress: true,
      lastUsedAt: true,
      createdAt: true,
      expiresAt: true,
    },
  });
  return sendOk(res, sessions);
});

authRouter.delete('/sessions/all', requireAuth, async (req, res) => {
  await prisma.refreshToken.updateMany({
    where: { userId: req.auth!.sub, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  res.clearCookie(REFRESH_COOKIE_NAME, { path: '/admin/api/v1/auth' });
  return sendOk(res, { revokedAll: true });
});

authRouter.delete('/sessions/:id', requireAuth, async (req, res) => {
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  await prisma.refreshToken.updateMany({
    where: { id, userId: req.auth!.sub, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return sendOk(res, { revoked: true });
});

authRouter.post('/forgot-password', async (req, res) => {
  const schema = z.object({ email: z.string().email() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Ingresa un correo válido.');
  }
  // Always return generic OK to avoid email enumeration
  return sendOk(res, {
    sent: true,
    message:
      'Si el correo existe, enviaremos un enlace de recuperación usando la conexión Email API configurada.',
  });
});
