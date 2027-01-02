import { Router } from 'express';
import { z } from 'zod';
import {
  API_CONNECTION_TYPES,
  appearanceSchema,
  DEFAULT_APPEARANCE_VERCEL,
  getAccessibleForeground,
} from '@fastline/shared';
import { prisma } from '../lib/prisma.js';
import { decryptSecret, encryptSecret } from '../lib/crypto.js';
import {
  discoverOctuviaAccount,
  findOctuviaConnection,
  type OctuviaWhatsAppAccount,
} from '../lib/octuvia.js';
import { requireStaffAuth, requirePermission } from '../middlewares/auth.js';
import { recordAudit } from '../lib/audit.js';
import { deleteSmartOltSyncedCustomers } from '../lib/smartoltCleanup.js';
import { resolveBrandingLogos } from '../lib/branding.js';
import { sendError, sendOk } from '../lib/response.js';

export const settingsRouter = Router();
settingsRouter.use(requireStaffAuth);

const assetUrlSchema = z
  .string()
  .trim()
  .max(700_000, 'La imagen es demasiado grande (máximo ~500 KB)')
  .refine(
    (val) =>
      val === '' ||
      val.startsWith('https://') ||
      val.startsWith('http://') ||
      val.startsWith('/') ||
      val.startsWith('data:image/'),
    'Usa una URL válida (https://...) o sube una imagen',
  )
  .nullable()
  .optional();

const companySchema = z.object({
  legalName: z.string().trim().min(2),
  tradeName: z.string().trim().min(2),
  taxId: z.string().trim().nullable().optional(),
  logoLightUrl: assetUrlSchema,
  logoDarkUrl: assetUrlSchema,
  faviconUrl: assetUrlSchema,
  supportEmail: z.string().trim().email().nullable().optional().or(z.literal('')),
  phone: z.string().trim().nullable().optional(),
  website: z.string().trim().nullable().optional(),
  address: z.string().trim().nullable().optional(),
  country: z.string().trim().min(2).max(5).default('CO'),
  timezone: z.string().trim().default('America/Bogota'),
  currency: z.string().trim().min(3).max(5).default('USD'),
  locale: z.string().trim().min(2).max(10).default('es'),
});

type TenantBrandingOverride = Partial<z.infer<typeof companySchema>>;

function normalizeCompanyPayload(parsed: z.infer<typeof companySchema>) {
  return {
    ...parsed,
    supportEmail: parsed.supportEmail || null,
    logoLightUrl: parsed.logoLightUrl || null,
    logoDarkUrl: parsed.logoDarkUrl || null,
    faviconUrl: parsed.faviconUrl || null,
  };
}

settingsRouter.get('/company', requirePermission('settings.read'), async (req, res) => {
  const globalCompany = await prisma.companySettings.findUnique({ where: { id: 'default' } });
  const tenantId = req.auth?.tenantId ?? null;

  if (!tenantId) {
    return sendOk(res, {
      ...(globalCompany ?? {}),
      tenantId: null,
      tenantName: null,
      tenantSlug: null,
      isTenantScoped: false,
    });
  }

  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { id: true, name: true, slug: true, brandingOverride: true },
  });

  if (!tenant) {
    return sendOk(res, {
      ...(globalCompany ?? {}),
      tenantId: null,
      tenantName: null,
      tenantSlug: null,
      isTenantScoped: false,
    });
  }

  const { appearance: _ignoredAppearance, ...companyOverride } = (tenant.brandingOverride ??
    {}) as TenantBrandingOverride & { appearance?: unknown };
  const logos = resolveBrandingLogos(tenant.brandingOverride, globalCompany);
  return sendOk(res, {
    ...(globalCompany ?? {}),
    ...companyOverride,
    logoLightUrl: logos.logoLightUrl,
    logoDarkUrl: logos.logoDarkUrl,
    faviconUrl: logos.faviconUrl,
    legalName: companyOverride.legalName || globalCompany?.legalName || tenant.name,
    tradeName: companyOverride.tradeName || globalCompany?.tradeName || tenant.name,
    tenantId: tenant.id,
    tenantName: tenant.name,
    tenantSlug: tenant.slug,
    isTenantScoped: true,
    hasTenantOverride: Object.keys(companyOverride).length > 0,
  });
});

settingsRouter.put('/company', requirePermission('settings.write'), async (req, res) => {
  const parsed = companySchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(
      res,
      400,
      'VALIDATION_ERROR',
      'Datos de empresa inválidos.',
      parsed.error.flatten().fieldErrors,
    );
  }
  const data = normalizeCompanyPayload(parsed.data);
  const tenantId = req.auth?.tenantId ?? null;

  if (tenantId) {
    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { id: true, slug: true, name: true, brandingOverride: true },
    });

    if (tenant) {
      const existing = (tenant.brandingOverride ?? {}) as Record<string, unknown>;
      const mergedOverride = { ...existing, ...data };

      const updatedTenant = await prisma.tenant.update({
        where: { id: tenantId },
        data: {
          name: data.tradeName,
          brandingOverride: mergedOverride,
        },
        select: { id: true, slug: true, name: true, brandingOverride: true },
      });

      await recordAudit({
        userId: req.auth!.sub,
        tenantId,
        action: 'settings.company.update',
        entity: 'Tenant',
        metadata: { tenantId, tradeName: data.tradeName },
        ipAddress: req.ip,
      });

      return sendOk(res, {
        ...data,
        tenantId: updatedTenant.id,
        tenantName: updatedTenant.name,
        tenantSlug: updatedTenant.slug,
        isTenantScoped: true,
        hasTenantOverride: true,
      });
    }
  }

  const updated = await prisma.companySettings.upsert({
    where: { id: 'default' },
    update: data,
    create: { id: 'default', ...data },
  });
  await recordAudit({
    userId: req.auth!.sub,
    tenantId: req.auth!.tenantId,
    action: 'settings.company.update',
    entity: 'CompanySettings',
    ipAddress: req.ip,
  });
  return sendOk(res, { ...updated, isTenantScoped: false });
});

settingsRouter.get('/appearance', requirePermission('settings.read'), async (req, res) => {
  const globalAppearance = await prisma.systemAppearance.findUnique({ where: { id: 'default' } });
  const base = globalAppearance ?? DEFAULT_APPEARANCE_VERCEL;
  const tenantId = req.auth?.tenantId ?? null;

  if (!tenantId) {
    return sendOk(res, base);
  }

  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { brandingOverride: true },
  });
  const override = (tenant?.brandingOverride ?? {}) as Record<string, unknown>;
  const tenantAppearance =
    override.appearance && typeof override.appearance === 'object'
      ? (override.appearance as Record<string, unknown>)
      : null;

  if (!tenantAppearance) {
    return sendOk(res, base);
  }

  return sendOk(res, {
    ...base,
    ...tenantAppearance,
  });
});

settingsRouter.put('/appearance', requirePermission('settings.write'), async (req, res) => {
  const parsed = appearanceSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(
      res,
      400,
      'VALIDATION_ERROR',
      'Configuración visual inválida.',
      parsed.error.flatten().fieldErrors,
    );
  }

  const d = parsed.data;
  // Server-side WCAG auto-computation
  const payload = {
    ...d,
    lightPrimaryForeground: getAccessibleForeground(d.lightPrimaryColor),
    darkPrimaryForeground: getAccessibleForeground(d.darkPrimaryColor),
  };

  const tenantId = req.auth?.tenantId ?? null;
  if (tenantId) {
    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { id: true, brandingOverride: true },
    });

    if (tenant) {
      const existing = (tenant.brandingOverride ?? {}) as Record<string, unknown>;
      await prisma.tenant.update({
        where: { id: tenantId },
        data: {
          brandingOverride: {
            ...existing,
            appearance: payload,
          },
        },
      });

      await recordAudit({
        userId: req.auth!.sub,
        tenantId,
        action: 'settings.appearance.update',
        entity: 'Tenant',
        metadata: {
          tenantId,
          presetName: d.presetName,
          toastStyle: d.toastStyle,
          tableStyle: d.tableStyle,
        },
        ipAddress: req.ip,
      });

      return sendOk(res, payload);
    }
  }

  const updated = await prisma.systemAppearance.upsert({
    where: { id: 'default' },
    update: payload,
    create: { id: 'default', ...payload },
  });

  await recordAudit({
    userId: req.auth!.sub,
    tenantId: req.auth!.tenantId,
    action: 'settings.appearance.update',
    entity: 'SystemAppearance',
    metadata: { presetName: d.presetName, toastStyle: d.toastStyle, tableStyle: d.tableStyle },
    ipAddress: req.ip,
  });

  return sendOk(res, updated);
});

settingsRouter.post(
  '/appearance/reset',
  requirePermission('settings.write'),
  async (req, res) => {
    const tenantId = req.auth?.tenantId ?? null;
    if (tenantId) {
      const tenant = await prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { id: true, brandingOverride: true },
      });

      if (tenant) {
        const existing = (tenant.brandingOverride ?? {}) as Record<string, unknown>;
        await prisma.tenant.update({
          where: { id: tenantId },
          data: {
            brandingOverride: {
              ...existing,
              appearance: DEFAULT_APPEARANCE_VERCEL,
            },
          },
        });

        await recordAudit({
          userId: req.auth!.sub,
          tenantId,
          action: 'settings.appearance.reset',
          entity: 'Tenant',
          metadata: { tenantId },
          ipAddress: req.ip,
        });

        return sendOk(res, DEFAULT_APPEARANCE_VERCEL);
      }
    }

    const updated = await prisma.systemAppearance.upsert({
      where: { id: 'default' },
      update: DEFAULT_APPEARANCE_VERCEL,
      create: { id: 'default', ...DEFAULT_APPEARANCE_VERCEL },
    });
    await recordAudit({
      userId: req.auth!.sub,
      tenantId: req.auth!.tenantId,
      action: 'settings.appearance.reset',
      entity: 'SystemAppearance',
      ipAddress: req.ip,
    });
    return sendOk(res, updated);
  },
);

const apiConnectionSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(2)
    .regex(/^[a-z0-9-]+$/, 'Solo minúsculas, números y guiones'),
  name: z.string().trim().min(2),
  type: z.enum(API_CONNECTION_TYPES).default('CUSTOM'),
  baseUrl: z.string().trim().default(''),
  authType: z
    .enum(['bearer', 'api_key', 'basic', 'custom_header', 'none'])
    .default('bearer'),
  authHeaderName: z.string().trim().nullable().optional(),
  apiKey: z.string().optional(),
  apiSecret: z.string().optional(),
  extraConfig: z.record(z.unknown()).nullable().optional(),
  isEnabled: z.boolean().default(true),
});

function sanitizeConnection(c: {
  id: string;
  slug: string;
  name: string;
  type: string;
  baseUrl: string;
  authType: string;
  authHeaderName: string | null;
  apiKeyEnc: string | null;
  apiSecretEnc: string | null;
  extraConfig: unknown;
  isEnabled: boolean;
  lastTestedAt: Date | null;
  lastTestStatus: string | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: c.id,
    slug: c.slug,
    name: c.name,
    type: c.type,
    baseUrl: c.baseUrl,
    authType: c.authType,
    authHeaderName: c.authHeaderName,
    hasApiKey: Boolean(c.apiKeyEnc),
    hasApiSecret: Boolean(c.apiSecretEnc),
    extraConfig: c.extraConfig,
    isEnabled: c.isEnabled,
    lastTestedAt: c.lastTestedAt,
    lastTestStatus: c.lastTestStatus,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

settingsRouter.get(
  '/api-connections',
  requirePermission('settings.read'),
  async (_req, res) => {
    const items = await prisma.apiConnection.findMany({ orderBy: { createdAt: 'desc' } });
    return sendOk(res, items.map(sanitizeConnection));
  },
);

settingsRouter.post(
  '/api-connections',
  requirePermission('settings.write'),
  async (req, res) => {
    const parsed = apiConnectionSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'Datos de conexión API inválidos.',
        parsed.error.flatten().fieldErrors,
      );
    }
    const d = parsed.data;
    const created = await prisma.apiConnection.create({
      data: {
        slug: d.slug,
        name: d.name,
        type: d.type,
        baseUrl: d.baseUrl,
        authType: d.authType,
        authHeaderName: d.authHeaderName ?? null,
        apiKeyEnc: d.apiKey ? encryptSecret(d.apiKey) : null,
        apiSecretEnc: d.apiSecret ? encryptSecret(d.apiSecret) : null,
        extraConfig: d.extraConfig ? (d.extraConfig as object) : undefined,
        isEnabled: d.isEnabled,
      },
    });
    return sendOk(res, sanitizeConnection(created), undefined, 201);
  },
);

settingsRouter.put(
  '/api-connections/:id',
  requirePermission('settings.write'),
  async (req, res) => {
    const parsed = apiConnectionSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Datos inválidos.');
    }
    const d = parsed.data;
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const updated = await prisma.apiConnection.update({
      where: { id },
      data: {
        ...(d.slug !== undefined && { slug: d.slug }),
        ...(d.name !== undefined && { name: d.name }),
        ...(d.type !== undefined && { type: d.type }),
        ...(d.baseUrl !== undefined && { baseUrl: d.baseUrl }),
        ...(d.authType !== undefined && { authType: d.authType }),
        ...(d.authHeaderName !== undefined && { authHeaderName: d.authHeaderName }),
        ...(d.apiKey ? { apiKeyEnc: encryptSecret(d.apiKey) } : {}),
        ...(d.apiSecret ? { apiSecretEnc: encryptSecret(d.apiSecret) } : {}),
        ...(d.extraConfig !== undefined && {
          extraConfig: d.extraConfig ? (d.extraConfig as object) : undefined,
        }),
        ...(d.isEnabled !== undefined && { isEnabled: d.isEnabled }),
      },
    });
    return sendOk(res, sanitizeConnection(updated));
  },
);

settingsRouter.delete(
  '/api-connections/:id',
  requirePermission('settings.write'),
  async (req, res) => {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const conn = await prisma.apiConnection.findUnique({ where: { id } });
    if (!conn) {
      return sendError(res, 404, 'NOT_FOUND', 'Conexión API no encontrada.');
    }
    const deletedSyncedCustomers = await deleteSmartOltSyncedCustomers(
      conn,
      req.auth?.tenantId ?? null,
    );
    await prisma.apiConnection.delete({ where: { id } });

    await recordAudit({
      userId: req.auth!.sub,
      tenantId: req.auth?.tenantId ?? null,
      action: 'settings.api_connection.delete',
      entity: 'ApiConnection',
      metadata: {
        connectionId: conn.id,
        name: conn.name,
        slug: conn.slug,
        deletedSyncedCustomers,
      },
      ipAddress: req.ip,
    });

    return sendOk(res, { deleted: true, deletedSyncedCustomers });
  },
);

const octuviaConfigSchema = z.object({
  baseUrl: z.string().trim().min(1).default('https://api.octuvia.com/v1'),
  authType: z.enum(['bearer', 'api_key', 'custom_header']).default('bearer'),
  authHeaderName: z.string().trim().nullable().optional(),
  apiKey: z.string().trim().optional(),
  webhookSecret: z.string().trim().optional(),
  isEnabled: z.boolean().default(true),
  autoConnect: z.boolean().optional().default(true),
});

function sanitizeOctuviaExtra(raw: unknown): {
  hasWebhookSecret: boolean;
  whatsappAccount: OctuviaWhatsAppAccount | null;
} {
  const extra =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  const wa =
    extra.whatsappAccount && typeof extra.whatsappAccount === 'object' && !Array.isArray(extra.whatsappAccount)
      ? (extra.whatsappAccount as OctuviaWhatsAppAccount)
      : null;
  return {
    hasWebhookSecret: Boolean(extra.webhookSecretEnc),
    whatsappAccount: wa,
  };
}

settingsRouter.get(
  '/octuvia/config',
  requirePermission('settings.read'),
  async (_req, res) => {
    const conn = await findOctuviaConnection();
    const extra = sanitizeOctuviaExtra(conn?.extraConfig);
    return sendOk(res, {
      id: conn?.id ?? null,
      baseUrl: conn?.baseUrl || 'https://api.octuvia.com/v1',
      authType: (conn?.authType as 'bearer' | 'api_key' | 'custom_header') || 'bearer',
      authHeaderName: conn?.authHeaderName || 'X-API-Key',
      hasApiKey: Boolean(conn?.apiKeyEnc),
      hasWebhookSecret: extra.hasWebhookSecret,
      isEnabled: conn?.isEnabled ?? true,
      lastTestedAt: conn?.lastTestedAt ?? null,
      lastTestStatus: conn?.lastTestStatus ?? null,
      whatsappAccount: extra.whatsappAccount,
    });
  },
);

settingsRouter.put(
  '/octuvia/config',
  requirePermission('settings.write'),
  async (req, res) => {
    const parsed = octuviaConfigSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Datos de configuración de Octuvia inválidos.');
    }

    const d = parsed.data;
    const existing = await findOctuviaConnection();
    const currentExtra =
      existing?.extraConfig && typeof existing.extraConfig === 'object' && !Array.isArray(existing.extraConfig)
        ? ({ ...(existing.extraConfig as Record<string, unknown>) } as Record<string, unknown>)
        : {};

    const apiKeyEnc = d.apiKey ? encryptSecret(d.apiKey) : existing?.apiKeyEnc ?? null;
    if (!apiKeyEnc) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Ingresa el API Key / Token de Octuvia.');
    }

    if (d.webhookSecret) {
      currentExtra.webhookSecretEnc = encryptSecret(d.webhookSecret);
    }

    let syncDetail: string | null = null;
    let lastTestStatus = existing?.lastTestStatus ?? null;
    let lastTestedAt = existing?.lastTestedAt ?? null;

    if (d.autoConnect) {
      const tokenPlain = d.apiKey || decryptSecret(apiKeyEnc);
      const discovery = await discoverOctuviaAccount({
        baseUrl: d.baseUrl,
        authType: d.authType,
        authHeaderName: d.authHeaderName ?? null,
        token: tokenPlain,
      });
      currentExtra.whatsappAccount = discovery.account;
      syncDetail = discovery.detail;
      lastTestStatus = discovery.reachable ? 'ok' : 'error';
      lastTestedAt = new Date();
    }

    const saved = existing
      ? await prisma.apiConnection.update({
          where: { id: existing.id },
          data: {
            baseUrl: d.baseUrl,
            authType: d.authType,
            authHeaderName: d.authType === 'bearer' ? null : d.authHeaderName ?? 'X-API-Key',
            apiKeyEnc,
            isEnabled: d.isEnabled,
            extraConfig: currentExtra as object,
            lastTestStatus,
            lastTestedAt,
          },
        })
      : await prisma.apiConnection.create({
          data: {
            name: 'Octuvia — Mensajes y WhatsApp',
            slug: 'octuvia',
            type: 'WEBHOOK',
            baseUrl: d.baseUrl,
            authType: d.authType,
            authHeaderName: d.authType === 'bearer' ? null : d.authHeaderName ?? 'X-API-Key',
            apiKeyEnc,
            isEnabled: d.isEnabled,
            extraConfig: currentExtra as object,
            lastTestStatus,
            lastTestedAt,
          },
        });

    const extraOut = sanitizeOctuviaExtra(saved.extraConfig);
    return sendOk(res, {
      id: saved.id,
      baseUrl: saved.baseUrl,
      authType: saved.authType,
      authHeaderName: saved.authHeaderName || 'X-API-Key',
      hasApiKey: Boolean(saved.apiKeyEnc),
      hasWebhookSecret: extraOut.hasWebhookSecret,
      isEnabled: saved.isEnabled,
      lastTestedAt: saved.lastTestedAt,
      lastTestStatus: saved.lastTestStatus,
      whatsappAccount: extraOut.whatsappAccount,
      syncDetail,
    });
  },
);

settingsRouter.post(
  '/octuvia/sync',
  requirePermission('settings.write'),
  async (_req, res) => {
    const existing = await findOctuviaConnection();
    if (!existing || !existing.apiKeyEnc) {
      return sendError(res, 400, 'NOT_CONFIGURED', 'Primero guarda tu API Key de Octuvia.');
    }

    const tokenPlain = decryptSecret(existing.apiKeyEnc);
    const discovery = await discoverOctuviaAccount({
      baseUrl: existing.baseUrl || 'https://api.octuvia.com/v1',
      authType: existing.authType || 'bearer',
      authHeaderName: existing.authHeaderName,
      token: tokenPlain,
    });

    const currentExtra =
      existing.extraConfig && typeof existing.extraConfig === 'object' && !Array.isArray(existing.extraConfig)
        ? ({ ...(existing.extraConfig as Record<string, unknown>) } as Record<string, unknown>)
        : {};
    currentExtra.whatsappAccount = discovery.account;

    const updated = await prisma.apiConnection.update({
      where: { id: existing.id },
      data: {
        extraConfig: currentExtra as object,
        lastTestStatus: discovery.reachable ? 'ok' : 'error',
        lastTestedAt: new Date(),
      },
    });

    return sendOk(res, {
      reachable: discovery.reachable,
      detail: discovery.detail,
      whatsappAccount: discovery.account,
      lastTestedAt: updated.lastTestedAt,
      lastTestStatus: updated.lastTestStatus,
    });
  },
);

settingsRouter.post(
  '/api-connections/:id/test',
  requirePermission('settings.write'),
  async (req, res) => {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const conn = await prisma.apiConnection.findUnique({ where: { id } });
    if (!conn) {
      return sendError(res, 404, 'NOT_FOUND', 'Conexión no encontrada.');
    }

    let status: 'ok' | 'error' = 'ok';
    let detail = 'Conexión verificada correctamente.';

    try {
      if (conn.baseUrl && /^https?:\/\//i.test(conn.baseUrl)) {
        const headers: Record<string, string> = {};
        if (conn.apiKeyEnc) {
          const apiKey = decryptSecret(conn.apiKeyEnc);
          if (conn.authType === 'bearer') {
            headers.Authorization = `Bearer ${apiKey}`;
          } else if (conn.authType === 'custom_header' && conn.authHeaderName) {
            headers[conn.authHeaderName] = apiKey;
          } else if (conn.authType === 'api_key') {
            headers['x-api-key'] = apiKey;
          }
        }
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 5000);
        const resp = await fetch(conn.baseUrl, {
          method: 'HEAD',
          headers,
          signal: controller.signal,
        }).finally(() => clearTimeout(timeout));
        detail = `HTTP ${resp.status} recibido de ${conn.baseUrl}`;
        status = resp.status < 500 ? 'ok' : 'error';
      } else {
        status = conn.slug === 'facturalo-pe' ? 'error' : 'ok';
        detail =
          conn.slug === 'facturalo-pe'
            ? 'La URL base no es válida. Usa https://api.facturalo.pe/api/v3'
            : 'Sin URL base válida para ping; clave cifrada verificada.';
        if (conn.apiKeyEnc) decryptSecret(conn.apiKeyEnc);
      }
    } catch (err) {
      status = 'error';
      detail = err instanceof Error ? err.message : 'Error al probar la conexión.';
    }

    const updated = await prisma.apiConnection.update({
      where: { id: conn.id },
      data: { lastTestedAt: new Date(), lastTestStatus: status },
    });

    return sendOk(res, { status, detail, connection: sanitizeConnection(updated) });
  },
);

const workspaceConfigSchema = z.object({
  contractTemplate: z.unknown().optional(),
  messageBadges: z.unknown().optional(),
  quickReplies: z.unknown().optional(),
  chatStyle: z.unknown().optional(),
  automationConfig: z.unknown().optional(),
});

settingsRouter.get('/workspace-config', requirePermission('settings.read'), async (req, res) => {
  const scopeKey = req.auth?.tenantId ?? 'global';
  const row = await prisma.tenantWorkspaceConfig.findUnique({ where: { scopeKey } });
  return sendOk(res, {
    scopeKey,
    contractTemplate: row?.contractTemplate ?? null,
    messageBadges: row?.messageBadges ?? null,
    quickReplies: row?.quickReplies ?? null,
    chatStyle: row?.chatStyle ?? null,
    automationConfig: row?.automationConfig ?? null,
  });
});

settingsRouter.put('/workspace-config', requirePermission('settings.write'), async (req, res) => {
  const parsed = workspaceConfigSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Configuración de workspace inválida.');
  }
  const scopeKey = req.auth?.tenantId ?? 'global';
  const d = parsed.data;

  const updated = await prisma.tenantWorkspaceConfig.upsert({
    where: { scopeKey },
    create: {
      scopeKey,
      ...(d.contractTemplate !== undefined
        ? { contractTemplate: d.contractTemplate as object }
        : {}),
      ...(d.messageBadges !== undefined ? { messageBadges: d.messageBadges as object } : {}),
      ...(d.quickReplies !== undefined ? { quickReplies: d.quickReplies as object } : {}),
      ...(d.chatStyle !== undefined ? { chatStyle: d.chatStyle as object } : {}),
      ...(d.automationConfig !== undefined
        ? { automationConfig: d.automationConfig as object }
        : {}),
    },
    update: {
      ...(d.contractTemplate !== undefined
        ? { contractTemplate: d.contractTemplate as object }
        : {}),
      ...(d.messageBadges !== undefined ? { messageBadges: d.messageBadges as object } : {}),
      ...(d.quickReplies !== undefined ? { quickReplies: d.quickReplies as object } : {}),
      ...(d.chatStyle !== undefined ? { chatStyle: d.chatStyle as object } : {}),
      ...(d.automationConfig !== undefined
        ? { automationConfig: d.automationConfig as object }
        : {}),
    },
  });

  return sendOk(res, {
    scopeKey: updated.scopeKey,
    contractTemplate: updated.contractTemplate,
    messageBadges: updated.messageBadges,
    quickReplies: updated.quickReplies,
    chatStyle: updated.chatStyle,
    automationConfig: updated.automationConfig,
  });
});

const seoSettingsSchema = z.object({
  metaTitle: z.string().trim().max(120).optional().default(''),
  metaDescription: z.string().trim().max(320).optional().default(''),
  keywords: z.string().trim().max(400).optional().default(''),
  canonicalUrl: z.string().trim().max(300).optional().default(''),
  robots: z.enum(['index, follow', 'noindex, follow', 'index, nofollow', 'noindex, nofollow']).optional().default('index, follow'),
  ogTitle: z.string().trim().max(120).optional().default(''),
  ogDescription: z.string().trim().max(320).optional().default(''),
  ogImageUrl: z.string().trim().max(2_000_000).optional().default(''),
  ogType: z.enum(['website', 'article', 'business.business']).optional().default('website'),
  ogSiteName: z.string().trim().max(100).optional().default(''),
  ogLocale: z.string().trim().max(20).optional().default('es_PE'),
  twitterCard: z.enum(['summary_large_image', 'summary']).optional().default('summary_large_image'),
  twitterHandle: z.string().trim().max(60).optional().default(''),
  themeColor: z.string().trim().max(20).optional().default('#094F98'),
  googleSiteVerification: z.string().trim().max(200).optional().default(''),
  googleAnalyticsId: z.string().trim().max(60).optional().default(''),
  schemaOrgType: z.enum(['InternetServiceProvider', 'LocalBusiness', 'Organization']).optional().default('InternetServiceProvider'),
  schemaOrgAreaServed: z.string().trim().max(200).optional().default(''),
  schemaOrgPriceRange: z.string().trim().max(30).optional().default('$$'),
  sitemapEnabled: z.boolean().optional().default(true),
  robotsTxt: z.string().max(4000).optional().default(''),
  promoEnabled: z.boolean().optional().default(false),
  promoBadge: z.string().trim().max(40).optional().default(''),
  promoText: z.string().trim().max(180).optional().default(''),
  promoCtaLabel: z.string().trim().max(40).optional().default(''),
  promoCtaHref: z.string().trim().max(240).optional().default(''),
});

settingsRouter.get('/seo', requirePermission('settings.read'), async (req, res) => {
  const tenantId = req.auth?.tenantId ?? null;
  if (tenantId) {
    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { brandingOverride: true },
    });
    const ov = (tenant?.brandingOverride ?? {}) as Record<string, unknown>;
    const seo = ov.seo && typeof ov.seo === 'object' ? (ov.seo as Record<string, unknown>) : {};
    return sendOk(res, seo);
  }
  const fallback = await prisma.tenantWorkspaceConfig.findUnique({ where: { scopeKey: 'global' } });
  const auto = (fallback?.automationConfig ?? {}) as Record<string, unknown>;
  const seo = auto.seo && typeof auto.seo === 'object' ? (auto.seo as Record<string, unknown>) : {};
  return sendOk(res, seo);
});

settingsRouter.put('/seo', requirePermission('settings.write'), async (req, res) => {
  const parsed = seoSettingsSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(
      res,
      400,
      'VALIDATION_ERROR',
      'Revisa los campos de configuración SEO.',
      parsed.error.flatten().fieldErrors,
    );
  }

  const tenantId = req.auth?.tenantId ?? null;
  if (tenantId) {
    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { brandingOverride: true },
    });
    const prev = (tenant?.brandingOverride && typeof tenant.brandingOverride === 'object'
      ? (tenant.brandingOverride as Record<string, unknown>)
      : {}) as Record<string, unknown>;
    const next = { ...prev, seo: parsed.data };
    await prisma.tenant.update({
      where: { id: tenantId },
      data: { brandingOverride: next as object },
    });
    return sendOk(res, parsed.data);
  }

  const existing = await prisma.tenantWorkspaceConfig.findUnique({ where: { scopeKey: 'global' } });
  const prevAuto = (existing?.automationConfig && typeof existing.automationConfig === 'object'
    ? (existing.automationConfig as Record<string, unknown>)
    : {}) as Record<string, unknown>;
  await prisma.tenantWorkspaceConfig.upsert({
    where: { scopeKey: 'global' },
    create: { scopeKey: 'global', automationConfig: { ...prevAuto, seo: parsed.data } as object },
    update: { automationConfig: { ...prevAuto, seo: parsed.data } as object },
  });
  return sendOk(res, parsed.data);
});

// ============================================================
// Google Maps Platform API (Key storage + Reverse Geocoding Proxy)
// ============================================================
async function resolveGoogleMapsApiKey(): Promise<string | null> {
  const envKey = process.env.GOOGLE_MAPS_API_KEY?.trim();
  if (envKey) return envKey;
  const conn = await prisma.apiConnection.findFirst({
    where: { slug: 'google-maps', isEnabled: true },
    select: { apiKeyEnc: true },
  });
  if (!conn?.apiKeyEnc) return null;
  try {
    return decryptSecret(conn.apiKeyEnc).trim() || null;
  } catch {
    return null;
  }
}

settingsRouter.get('/google-maps/config', async (_req, res) => {
  const apiKey = await resolveGoogleMapsApiKey();
  return sendOk(res, {
    configured: Boolean(apiKey),
    apiKey: apiKey ?? null,
    source: process.env.GOOGLE_MAPS_API_KEY?.trim() ? 'env' : apiKey ? 'db' : null,
  });
});

settingsRouter.put('/google-maps/config', requirePermission('settings.write'), async (req, res) => {
  const schema = z.object({ apiKey: z.string().trim().min(10, 'API Key de Google Maps inválida').max(200) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'API Key inválida.');
  }

  const existing = await prisma.apiConnection.findFirst({
    where: { slug: 'google-maps' },
    select: { id: true },
  });
  const enc = encryptSecret(parsed.data.apiKey);

  if (existing) {
    await prisma.apiConnection.update({
      where: { id: existing.id },
      data: { apiKeyEnc: enc, isEnabled: true },
    });
  } else {
    await prisma.apiConnection.create({
      data: {
        slug: 'google-maps',
        name: 'Google Maps Platform',
        type: 'CUSTOM',
        baseUrl: 'https://maps.googleapis.com',
        apiKeyEnc: enc,
        isEnabled: true,
      },
    });
  }

  return sendOk(res, { configured: true });
});

// Server-side Geocoding REST API proxy (avoids browser CORS & deprecated JS Geocoder class)
settingsRouter.get('/google-maps/reverse', async (req, res) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return sendError(res, 400, 'INVALID_COORDS', 'Coordenadas inválidas.');
  }
  const apiKey = await resolveGoogleMapsApiKey();
  if (!apiKey) {
    return sendError(res, 400, 'GOOGLE_MAPS_NOT_CONFIGURED', 'Google Maps API Key no configurada.');
  }
  try {
    const url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${encodeURIComponent(`${lat},${lng}`)}&language=es&key=${encodeURIComponent(apiKey)}`;
    const response = await fetch(url);
    const data = (await response.json()) as {
      status?: string;
      results?: Array<{
        formatted_address?: string;
        address_components?: Array<{ long_name: string; types: string[] }>;
      }>;
    };
    const top = data.results?.[0];
    if (!top) {
      return sendOk(res, { address: '', city: '', zone: '', formattedAddress: '' });
    }
    const comps = top.address_components ?? [];
    const pick = (types: string[]) =>
      comps.find((c) => types.some((t) => c.types.includes(t)))?.long_name ?? '';
    const route = pick(['route']);
    const streetNum = pick(['street_number']);
    const street = [route, streetNum].filter(Boolean).join(' ').trim();
    const zone = pick(['sublocality_level_1', 'sublocality', 'neighborhood', 'administrative_area_level_3']);
    const city = pick(['locality', 'administrative_area_level_2', 'administrative_area_level_1']);
    return sendOk(res, {
      address: street || top.formatted_address?.split(',').slice(0, 2).join(', ').trim() || '',
      city,
      zone,
      formattedAddress: top.formatted_address ?? '',
    });
  } catch {
    return sendError(res, 502, 'GEOCODE_ERROR', 'No se pudo consultar Google Geocoding API.');
  }
});
