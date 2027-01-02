import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { z } from 'zod';
import { DEFAULT_BOOTSTRAP_CONFIG } from '@fastline/shared';
import { prisma } from '../lib/prisma.js';
import {
  findOctuviaConnection,
  parseOctuviaWebhook,
  verifyOctuviaWebhookSignature,
} from '../lib/octuvia.js';
import { processInboundBotMessage } from '../lib/botEngine.js';
import { decryptSecret } from '../lib/crypto.js';
import { broadcastRealtimeEvent } from '../lib/realtime.js';
import { saveMessageMetadata } from '../lib/messageMeta.js';
import { resolveUploadPath, saveMediaDataUrl } from '../lib/storage.js';
import { hashPassword } from '../lib/password.js';
import { recordAudit } from '../lib/audit.js';
import { extractTenantCompanyOverride, resolveBrandingLogos } from '../lib/branding.js';
import { sendError, sendOk } from '../lib/response.js';

export const publicRouter = Router();

async function resolvePublicTenant(requestedTenantSlug: string) {
  if (requestedTenantSlug) {
    return prisma.tenant.findFirst({
      where: { slug: requestedTenantSlug, isActive: true },
      select: { id: true, slug: true, name: true, brandingOverride: true },
    });
  }
  const activeTenants = await prisma.tenant.findMany({
    where: { isActive: true },
    orderBy: { createdAt: 'asc' },
    select: { id: true, slug: true, name: true, brandingOverride: true },
  });
  const markedPrimary = activeTenants.find((t) => {
    const ov = (t.brandingOverride ?? {}) as Record<string, unknown>;
    return ov.isPrimary === true;
  });
  return markedPrimary ?? activeTenants[0] ?? null;
}

const setupCompleteSchema = z.object({
  fullName: z.string().trim().min(2, 'Nombre completo requerido'),
  email: z.string().trim().email('Correo electrónico inválido'),
  password: z.string().min(8, 'La contraseña debe tener al menos 8 caracteres'),
  companyTradeName: z.string().trim().min(2, 'Nombre comercial requerido'),
  companyLegalName: z.string().trim().min(2, 'Razón social requerida').optional(),
  tenantSlug: z
    .string()
    .trim()
    .min(2)
    .max(40)
    .regex(/^[a-z0-9-]+$/, 'Usa solo minúsculas, números y guiones'),
});

publicRouter.get('/setup/status', async (_req, res) => {
  try {
    const count = await prisma.user.count();
    return sendOk(res, { needsSetup: count === 0, dbConnected: true });
  } catch {
    return sendOk(res, { needsSetup: false, dbConnected: false });
  }
});

publicRouter.post('/setup/complete', async (req, res) => {
  const parsed = setupCompleteSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(
      res,
      400,
      'VALIDATION_ERROR',
      'Revisa los datos del asistente inicial.',
      parsed.error.flatten().fieldErrors,
    );
  }

  try {
    const existingUsers = await prisma.user.count();
    if (existingUsers > 0) {
      return sendError(
        res,
        403,
        'SETUP_ALREADY_COMPLETED',
        'El asistente de instalación ya fue completado y está bloqueado.',
      );
    }

    const { fullName, email, password, companyTradeName, companyLegalName, tenantSlug } =
      parsed.data;
    const passwordHash = await hashPassword(password);

    const superRole = await prisma.role.upsert({
      where: { slug: 'superadmin' },
      update: {},
      create: {
        slug: 'superadmin',
        name: 'Super Administrador',
        description: 'Acceso total a la plataforma',
        permissions: [
          'dashboard.read',
          'settings.read',
          'settings.write',
          'users.read',
          'users.create',
          'users.update',
          'users.delete',
          'users.manage',
          'roles.read',
          'roles.manage',
          'tenants.read',
          'tenants.manage',
          'audit.read',
          'system.update',
        ],
        isSystem: true,
      },
    });

    const starterPlan = await prisma.plan.findUnique({ where: { code: 'enterprise' } });

    const result = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          fullName,
          email: email.toLowerCase(),
          passwordHash,
          roleId: superRole.id,
          isActive: true,
        },
      });

      const tenant = await tx.tenant.create({
        data: {
          slug: tenantSlug,
          name: companyTradeName,
          isActive: true,
          planId: starterPlan?.id ?? null,
        },
      });

      await tx.tenantMember.create({
        data: {
          tenantId: tenant.id,
          userId: user.id,
          roleId: superRole.id,
        },
      });

      await tx.companySettings.upsert({
        where: { id: 'default' },
        update: {
          tradeName: companyTradeName,
          legalName: companyLegalName || companyTradeName,
        },
        create: {
          id: 'default',
          tradeName: companyTradeName,
          legalName: companyLegalName || companyTradeName,
          supportEmail: email.toLowerCase(),
        },
      });

      await tx.systemAppearance.upsert({
        where: { id: 'default' },
        update: {},
        create: { id: 'default' },
      });

      return { userId: user.id, tenantId: tenant.id };
    });

    await recordAudit({
      userId: result.userId,
      tenantId: result.tenantId,
      action: 'setup.complete',
      entity: 'System',
      ipAddress: req.ip,
    });

    return sendOk(res, { completed: true, ...result }, undefined, 201);
  } catch (err) {
    return sendError(
      res,
      500,
      'SETUP_ERROR',
      err instanceof Error ? err.message : 'Error completando el asistente inicial.',
    );
  }
});

publicRouter.get('/bootstrap-config', async (req, res) => {
  try {
    const requestedTenantSlug =
      typeof req.query.tenant === 'string' ? req.query.tenant.trim() : '';

    const [company, appearance, userCount, primaryTenant] = await Promise.all([
      prisma.companySettings.findUnique({ where: { id: 'default' } }),
      prisma.systemAppearance.findUnique({ where: { id: 'default' } }),
      prisma.user.count(),
      resolvePublicTenant(requestedTenantSlug),
    ]);

    const override = (primaryTenant?.brandingOverride ?? {}) as Record<string, unknown>;
    const appearanceOverride =
      override.appearance && typeof override.appearance === 'object'
        ? (override.appearance as Record<string, unknown>)
        : null;
    const nestedCompany =
      override.company && typeof override.company === 'object'
        ? (override.company as Record<string, unknown>)
        : {};
    const companyOverride = { ...nestedCompany, ...override };

    const baseCompany = company
      ? {
          legalName: company.legalName,
          tradeName: company.tradeName,
          logoLightUrl: company.logoLightUrl,
          logoDarkUrl: company.logoDarkUrl,
          faviconUrl: company.faviconUrl,
          supportEmail: company.supportEmail,
          phone: company.phone,
          website: company.website,
          address: company.address,
          currency: company.currency,
          locale: company.locale,
        }
      : {
          ...DEFAULT_BOOTSTRAP_CONFIG.company,
          phone: null,
          website: null,
          address: null,
          currency: 'PEN',
        };

    const baseAppearance = appearance ?? DEFAULT_BOOTSTRAP_CONFIG.appearance;

    return sendOk(res, {
      company: primaryTenant
        ? {
            ...baseCompany,
            legalName:
              typeof companyOverride.legalName === 'string' && companyOverride.legalName
                ? companyOverride.legalName
                : primaryTenant?.name || baseCompany.legalName,
            tradeName:
              typeof companyOverride.tradeName === 'string' && companyOverride.tradeName
                ? companyOverride.tradeName
                : primaryTenant?.name || baseCompany.tradeName,
            logoLightUrl:
              (typeof companyOverride.logoLightUrl === 'string' && companyOverride.logoLightUrl) ||
              baseCompany.logoLightUrl,
            logoDarkUrl:
              (typeof companyOverride.logoDarkUrl === 'string' && companyOverride.logoDarkUrl) ||
              baseCompany.logoDarkUrl,
            faviconUrl:
              (typeof companyOverride.faviconUrl === 'string' && companyOverride.faviconUrl) ||
              baseCompany.faviconUrl,
            supportEmail:
              (typeof companyOverride.supportEmail === 'string' && companyOverride.supportEmail) ||
              baseCompany.supportEmail,
            phone:
              (typeof companyOverride.phone === 'string' && companyOverride.phone) ||
              baseCompany.phone,
            website:
              (typeof companyOverride.website === 'string' && companyOverride.website) ||
              baseCompany.website,
            address:
              (typeof companyOverride.address === 'string' && companyOverride.address) ||
              baseCompany.address,
            currency:
              (typeof companyOverride.currency === 'string' && companyOverride.currency) ||
              baseCompany.currency,
            locale:
              typeof companyOverride.locale === 'string' && companyOverride.locale
                ? companyOverride.locale
                : baseCompany.locale,
          }
        : baseCompany,
      appearance: appearanceOverride
        ? { ...baseAppearance, ...appearanceOverride }
        : baseAppearance,
      seo:
        override.seo && typeof override.seo === 'object'
          ? (override.seo as Record<string, unknown>)
          : null,
      needsSetup: userCount === 0,
      version: DEFAULT_BOOTSTRAP_CONFIG.version,
    });
  } catch {
    return sendOk(res, {
      ...DEFAULT_BOOTSTRAP_CONFIG,
      needsSetup: false,
    });
  }
});

publicRouter.get('/catalog', async (req, res) => {
  try {
    const requestedTenantSlug =
      typeof req.query.tenant === 'string' ? req.query.tenant.trim() : '';

    const tenant = await resolvePublicTenant(requestedTenantSlug);

    const serviceWhere = tenant
      ? { status: 'ACTIVE' as const, OR: [{ tenantId: tenant.id }, { tenantId: null }] }
      : { status: 'ACTIVE' as const };

    const zoneWhere = tenant ? { project: { tenantId: tenant.id } } : {};

    const [services, zones] = await Promise.all([
      prisma.service.findMany({
        where: serviceWhere,
        orderBy: [{ isFeatured: 'desc' }, { priceCents: 'asc' }],
        select: {
          id: true,
          code: true,
          name: true,
          description: true,
          category: true,
          categories: true,
          priceCents: true,
          currency: true,
          billingCycle: true,
          downloadMbps: true,
          uploadMbps: true,
          features: true,
          isFeatured: true,
        },
      }),
      prisma.ftthZone.findMany({
        where: zoneWhere,
        select: { id: true, name: true },
        take: 24,
        orderBy: { name: 'asc' },
      }),
    ]);

    return sendOk(res, {
      tenant: tenant ? { slug: tenant.slug, name: tenant.name } : null,
      services,
      zones: zones.map((z) => z.name),
      stats: {
        activePlans: services.length,
        coverageZones: zones.length,
      },
    });
  } catch {
    return sendOk(res, {
      tenant: null,
      services: [],
      zones: [],
      stats: { activePlans: 0, coverageZones: 0 },
    });
  }
});

publicRouter.get('/robots.txt', async (req, res) => {
  const requestedTenantSlug =
    typeof req.query.tenant === 'string' ? req.query.tenant.trim() : '';
  const tenant = await resolvePublicTenant(requestedTenantSlug);
  const ov = (tenant?.brandingOverride ?? {}) as Record<string, unknown>;
  const seo = ov.seo && typeof ov.seo === 'object' ? (ov.seo as Record<string, unknown>) : {};
  const custom = typeof seo.robotsTxt === 'string' && seo.robotsTxt.trim() ? seo.robotsTxt.trim() : '';
  const canonical =
    typeof seo.canonicalUrl === 'string' && seo.canonicalUrl.trim()
      ? seo.canonicalUrl.trim().replace(/\/$/, '')
      : `${req.protocol}://${req.get('host')}`;
  const content =
    custom ||
    `User-agent: *\nAllow: /\nDisallow: /admin/\n\nSitemap: ${canonical}/admin/api/v1/public/sitemap.xml\n`;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  return res.send(content);
});

publicRouter.get('/sitemap.xml', async (req, res) => {
  const requestedTenantSlug =
    typeof req.query.tenant === 'string' ? req.query.tenant.trim() : '';
  const tenant = await resolvePublicTenant(requestedTenantSlug);
  const ov = (tenant?.brandingOverride ?? {}) as Record<string, unknown>;
  const seo = ov.seo && typeof ov.seo === 'object' ? (ov.seo as Record<string, unknown>) : {};
  const rawCanonical =
    typeof seo.canonicalUrl === 'string' && seo.canonicalUrl.trim()
      ? seo.canonicalUrl.trim().replace(/\/$/, '')
      : `${req.protocol}://${String(req.get('host') ?? 'localhost').replace(/[^a-zA-Z0-9.:-]/g, '')}`;
  const escapeXml = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  const canonical = escapeXml(rawCanonical);
  const lastmod = new Date().toISOString().slice(0, 10);
  const urls = ['', '#planes', '#cobertura', '#pagos', '#faq'];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map(
      (u) =>
        `  <url>\n    <loc>${canonical}/${escapeXml(u)}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>${u === '' ? '1.0' : '0.8'}</priority>\n  </url>`,
    )
    .join('\n')}\n</urlset>`;
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  return res.send(xml);
});

const publicLeadSchema = z.object({
  fullName: z.string().trim().min(2, 'Ingresa tu nombre completo.').max(120),
  phone: z.string().trim().min(7, 'Ingresa un número de teléfono válido.').max(30),
  address: z.string().trim().min(5, 'Ingresa tu dirección o referencia.').max(250),
  coordinates: z.string().trim().max(60).optional(),
  zone: z.string().trim().max(120).optional(),
  planName: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(500).optional(),
  tenantSlug: z.string().trim().max(60).optional(),
});

async function resolvePublicGoogleMapsApiKey(): Promise<string | null> {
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

publicRouter.get('/google-maps/config', async (_req, res) => {
  const apiKey = await resolvePublicGoogleMapsApiKey();
  return sendOk(res, {
    configured: Boolean(apiKey),
    apiKey: apiKey ?? null,
  });
});

publicRouter.get('/google-maps/reverse', async (req, res) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return sendError(res, 400, 'INVALID_COORDS', 'Coordenadas inválidas.');
  }
  const apiKey = await resolvePublicGoogleMapsApiKey();
  if (!apiKey) {
    return sendError(res, 400, 'GOOGLE_MAPS_NOT_CONFIGURED', 'Google Maps API Key no configurada.');
  }
  try {
    const url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${encodeURIComponent(`${lat},${lng}`)}&language=es&key=${encodeURIComponent(apiKey)}`;
    const response = await fetch(url);
    const data = (await response.json()) as {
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
    const zone = pick([
      'sublocality_level_1',
      'sublocality',
      'neighborhood',
      'administrative_area_level_3',
    ]);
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

publicRouter.post('/leads', async (req, res) => {
  const parsed = publicLeadSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(
      res,
      400,
      'VALIDATION_ERROR',
      'Revisa los datos de tu solicitud.',
      parsed.error.flatten().fieldErrors,
    );
  }

  try {
    const d = parsed.data;
    const tenant = await resolvePublicTenant(d.tenantSlug || '');
    const mapLink = d.coordinates
      ? `https://www.google.com/maps?q=${encodeURIComponent(d.coordinates.replace(/\s+/g, ''))}`
      : null;
    const summaryLines = [
      '📋 NUEVA SOLICITUD DE INSTALACIÓN (WEB)',
      `• Nombre: ${d.fullName}`,
      `• Teléfono: ${d.phone}`,
      `• Dirección: ${d.address}`,
      ...(d.coordinates ? [`• Coordenadas: ${d.coordinates}`] : []),
      ...(mapLink ? [`• Mapa: ${mapLink}`] : []),
      ...(d.zone ? [`• Zona: ${d.zone}`] : []),
      ...(d.planName ? [`• Plan deseado: ${d.planName}`] : []),
      ...(d.notes ? [`• Comentarios: ${d.notes}`] : []),
    ];
    const body = summaryLines.join('\n');

    const created = await prisma.conversation.create({
      data: {
        tenantId: tenant?.id ?? null,
        contactName: d.fullName,
        contactPhone: d.phone,
        channel: 'WEB',
        status: 'OPEN',
        unreadCount: 1,
        lastMessage: body.slice(0, 220),
        lastMessageAt: new Date(),
        messages: {
          create: {
            senderType: 'CUSTOMER',
            senderName: d.fullName,
            body,
            messageType: 'TEXT',
            isRead: false,
          },
        },
      },
      include: {
        customer: { select: { id: true, code: true, fullName: true, phone: true, email: true } },
      },
    });

    broadcastRealtimeEvent({
      type: 'conversation.created',
      tenantId: created.tenantId,
      payload: created,
    });

    return sendOk(
      res,
      {
        id: created.id,
        received: true,
        message: 'Solicitud enviada correctamente. Un asesor se pondrá en contacto contigo pronto.',
      },
      undefined,
      201,
    );
  } catch (err) {
    return sendError(
      res,
      500,
      'LEAD_ERROR',
      err instanceof Error ? err.message : 'No se pudo registrar la solicitud.',
    );
  }
});

const publicClaimSchema = z.object({
  fullName: z.string().trim().min(2, 'Nombre requerido.').max(120),
  documentNumber: z.string().trim().min(6, 'DNI/CE inválido.').max(20),
  email: z.string().trim().email('Correo inválido.').max(120),
  phone: z.string().trim().min(7, 'Teléfono inválido.').max(30),
  address: z.string().trim().min(5, 'Dirección requerida.').max(250),
  type: z.enum(['RECLAMO', 'QUEJA']),
  serviceName: z.string().trim().max(120).optional(),
  detail: z.string().trim().min(10, 'Describe el detalle (mín. 10 caracteres).').max(2000),
  request: z.string().trim().min(5, 'Indica tu pedido concreto.').max(1000),
  tenantSlug: z.string().trim().max(60).optional(),
});

publicRouter.post('/claims', async (req, res) => {
  const parsed = publicClaimSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(
      res,
      400,
      'VALIDATION_ERROR',
      'Revisa los campos del Libro de Reclamaciones.',
      parsed.error.flatten().fieldErrors,
    );
  }

  try {
    const d = parsed.data;
    const tenant = await resolvePublicTenant(d.tenantSlug || '');
    const code = `REC-${new Date().getFullYear()}-${String(Date.now()).slice(-6)}`;
    const body = [
      `📕 LIBRO DE RECLAMACIONES · ${code} (${d.type})`,
      `• Titular: ${d.fullName}`,
      `• Documento: ${d.documentNumber}`,
      `• Correo: ${d.email}`,
      `• Teléfono: ${d.phone}`,
      `• Dirección: ${d.address}`,
      ...(d.serviceName ? [`• Servicio: ${d.serviceName}`] : []),
      `• Detalle: ${d.detail}`,
      `• Pedido del consumidor: ${d.request}`,
    ].join('\n');

    const created = await prisma.conversation.create({
      data: {
        tenantId: tenant?.id ?? null,
        contactName: `${d.fullName} (${code})`,
        contactPhone: d.phone,
        channel: 'WEB',
        status: 'OPEN',
        unreadCount: 1,
        lastMessage: `${d.type} ${code}: ${d.detail}`.slice(0, 220),
        lastMessageAt: new Date(),
        messages: {
          create: {
            senderType: 'CUSTOMER',
            senderName: d.fullName,
            body,
            messageType: 'TEXT',
            isRead: false,
          },
        },
      },
      include: {
        customer: { select: { id: true, code: true, fullName: true, phone: true, email: true } },
      },
    });

    broadcastRealtimeEvent({
      type: 'conversation.created',
      tenantId: created.tenantId,
      payload: created,
    });

    return sendOk(res, { id: created.id, code, type: d.type }, undefined, 201);
  } catch (err) {
    return sendError(
      res,
      500,
      'CLAIM_ERROR',
      err instanceof Error ? err.message : 'No se pudo registrar el reclamo.',
    );
  }
});

const paymentProofSchema = z.object({
  receiptNumber: z.string().trim().min(1).max(60),
  customerName: z.string().trim().min(2).max(120),
  customerPhone: z.string().trim().max(30).optional(),
  dni: z.string().trim().max(20).optional(),
  amountLabel: z.string().trim().max(40).optional(),
  method: z.string().trim().max(40).optional(),
  note: z.string().trim().max(400).optional(),
  fileDataUrl: z.string().min(30).max(8_000_000),
  fileName: z.string().trim().max(120).optional(),
  tenantSlug: z.string().trim().max(60).optional(),
});

publicRouter.post('/receipts/payment-proof', async (req, res) => {
  const parsed = paymentProofSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Adjunta una imagen válida del comprobante.');
  }

  const d = parsed.data;
  if (!/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(d.fileDataUrl)) {
    return sendError(res, 400, 'INVALID_FILE', 'Solo se permiten imágenes PNG, JPG o WEBP.');
  }

  try {
    const tenant = await resolvePublicTenant(d.tenantSlug || '');
    const saved = saveMediaDataUrl({
      dataUrl: d.fileDataUrl,
      tenantId: tenant?.id ?? null,
      nameHint: d.fileName || `comprobante-${d.receiptNumber}.png`,
    });
    if (!saved) {
      return sendError(res, 400, 'UPLOAD_FAILED', 'No se pudo guardar el archivo del comprobante.');
    }

    const body = [
      `💸 COMPROBANTE DE PAGO (WEB) · Recibo ${d.receiptNumber}`,
      `• Cliente: ${d.customerName}`,
      ...(d.dni ? [`• DNI: ${d.dni}`] : []),
      ...(d.amountLabel ? [`• Monto: ${d.amountLabel}`] : []),
      ...(d.method ? [`• Método: ${d.method}`] : []),
      ...(d.note ? [`• Nota: ${d.note}`] : []),
    ].join('\n');

    const created = await prisma.conversation.create({
      data: {
        tenantId: tenant?.id ?? null,
        contactName: d.customerName,
        contactPhone: d.customerPhone || null,
        channel: 'WEB',
        status: 'OPEN',
        unreadCount: 1,
        lastMessage: `Comprobante de pago · Recibo ${d.receiptNumber}`,
        lastMessageAt: new Date(),
        messages: {
          create: {
            senderType: 'CUSTOMER',
            senderName: d.customerName,
            body,
            messageType: 'IMAGE',
            mediaUrl: saved.url,
            mediaName: d.fileName || `comprobante-${d.receiptNumber}`,
            isRead: false,
          },
        },
      },
      include: {
        customer: { select: { id: true, code: true, fullName: true, phone: true, email: true } },
      },
    });

    broadcastRealtimeEvent({
      type: 'conversation.created',
      tenantId: created.tenantId,
      payload: created,
    });

    return sendOk(res, { id: created.id, mediaUrl: saved.url, received: true }, undefined, 201);
  } catch (err) {
    return sendError(
      res,
      500,
      'PROOF_ERROR',
      err instanceof Error ? err.message : 'No se pudo enviar el comprobante.',
    );
  }
});

const faultReportSchema = z.object({
  fullName: z.string().trim().min(2, 'Ingresa tu nombre.').max(120),
  phone: z.string().trim().min(7, 'Ingresa tu teléfono o WhatsApp.').max(30),
  dni: z.string().trim().max(20).optional(),
  zone: z.string().trim().max(120).optional(),
  issueType: z.string().trim().max(80).optional(),
  description: z.string().trim().min(8, 'Describe brevemente el inconveniente.').max(1000),
  tenantSlug: z.string().trim().max(60).optional(),
});

publicRouter.post('/faults', async (req, res) => {
  const parsed = faultReportSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(
      res,
      400,
      'VALIDATION_ERROR',
      'Revisa los datos del reporte de avería.',
      parsed.error.flatten().fieldErrors,
    );
  }

  try {
    const d = parsed.data;
    const tenant = await resolvePublicTenant(d.tenantSlug || '');
    const ticket = `AVR-${String(Date.now()).slice(-6)}`;
    const body = [
      `🛠️ REPORTE DE AVERÍA (WEB) · ${ticket}`,
      `• Cliente: ${d.fullName}`,
      `• Teléfono: ${d.phone}`,
      ...(d.dni ? [`• DNI: ${d.dni}`] : []),
      ...(d.zone ? [`• Zona: ${d.zone}`] : []),
      ...(d.issueType ? [`• Tipo: ${d.issueType}`] : []),
      `• Descripción: ${d.description}`,
    ].join('\n');

    const created = await prisma.conversation.create({
      data: {
        tenantId: tenant?.id ?? null,
        contactName: `${d.fullName} (${ticket})`,
        contactPhone: d.phone,
        channel: 'WEB',
        status: 'OPEN',
        unreadCount: 1,
        lastMessage: `Avería ${ticket}: ${d.description}`.slice(0, 220),
        lastMessageAt: new Date(),
        messages: {
          create: {
            senderType: 'CUSTOMER',
            senderName: d.fullName,
            body,
            messageType: 'TEXT',
            isRead: false,
          },
        },
      },
      include: {
        customer: { select: { id: true, code: true, fullName: true, phone: true, email: true } },
      },
    });

    broadcastRealtimeEvent({
      type: 'conversation.created',
      tenantId: created.tenantId,
      payload: created,
    });

    return sendOk(res, { id: created.id, ticket, received: true }, undefined, 201);
  } catch (err) {
    return sendError(
      res,
      500,
      'FAULT_ERROR',
      err instanceof Error ? err.message : 'No se pudo registrar el reporte.',
    );
  }
});

function pointInPolygon(lat: number, lng: number, coords: unknown): boolean {
  if (!Array.isArray(coords) || coords.length < 3) return false;
  let inside = false;
  for (let i = 0, j = coords.length - 1; i < coords.length; j = i++) {
    const pi = coords[i];
    const pj = coords[j];
    if (!Array.isArray(pi) || !Array.isArray(pj) || pi.length < 2 || pj.length < 2) continue;
    const xi = Number(pi[0]); // lng
    const yi = Number(pi[1]); // lat
    const xj = Number(pj[0]);
    const yj = Number(pj[1]);
    if ([xi, yi, xj, yj].some((n) => Number.isNaN(n))) continue;
    const intersect = yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi || 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (v: number) => (v * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

publicRouter.get('/coverage', async (req, res) => {
  try {
    const requestedTenantSlug =
      typeof req.query.tenant === 'string' ? req.query.tenant.trim() : '';
    const tenant = await resolvePublicTenant(requestedTenantSlug);

    const projectWhere = tenant ? { tenantId: tenant.id } : {};
    const project = await prisma.ftthProject.findFirst({
      where: projectWhere,
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
      select: { id: true, name: true, centerLat: true, centerLng: true, defaultZoom: true },
    });

    const [zones, activeNodes] = await Promise.all([
      prisma.ftthZone.findMany({
        where: tenant ? { project: { tenantId: tenant.id } } : {},
        select: { id: true, name: true, color: true, coordinates: true, notes: true },
        orderBy: { name: 'asc' },
      }),
      prisma.ftthNode.findMany({
        where: tenant
          ? { project: { tenantId: tenant.id }, status: 'ACTIVE' as const }
          : { status: 'ACTIVE' as const },
        select: { id: true, name: true, type: true, lat: true, lng: true, zone: true, address: true },
      }),
    ]);

    return sendOk(res, {
      center: project
        ? { lat: project.centerLat, lng: project.centerLng, zoom: project.defaultZoom }
        : null,
      projectName: project?.name ?? null,
      zones,
      stats: {
        zonesCount: zones.length,
        nodesCount: activeNodes.length,
        napCount: activeNodes.filter((n) => n.type === 'NAP').length,
      },
    });
  } catch {
    return sendOk(res, {
      center: null,
      projectName: null,
      zones: [],
      stats: { zonesCount: 0, nodesCount: 0, napCount: 0 },
    });
  }
});

const coverageCheckSchema = z.object({
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  query: z.string().trim().max(160).optional(),
  tenantSlug: z.string().trim().max(60).optional(),
});

publicRouter.post('/coverage/check', async (req, res) => {
  const parsed = coverageCheckSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Parámetros de cobertura inválidos.');
  }

  try {
    const { lat, lng, query, tenantSlug } = parsed.data;
    const tenant = await resolvePublicTenant(tenantSlug || '');

    const [zones, activeNodes] = await Promise.all([
      prisma.ftthZone.findMany({
        where: tenant ? { project: { tenantId: tenant.id } } : {},
        select: { id: true, name: true, color: true, coordinates: true, notes: true },
      }),
      prisma.ftthNode.findMany({
        where: tenant
          ? { project: { tenantId: tenant.id }, status: 'ACTIVE' as const }
          : { status: 'ACTIVE' as const },
        select: { id: true, name: true, type: true, lat: true, lng: true, zone: true, address: true },
      }),
    ]);

    if (typeof lat === 'number' && typeof lng === 'number') {
      const matchedZone = zones.find((z) => pointInPolygon(lat, lng, z.coordinates)) ?? null;

      let nearestNodeName: string | null = null;
      let nearestNodeZone: string | null = null;
      let nearestDistanceMeters: number | null = null;
      for (const node of activeNodes) {
        const d = haversineMeters(lat, lng, node.lat, node.lng);
        if (nearestDistanceMeters === null || d < nearestDistanceMeters) {
          nearestDistanceMeters = d;
          nearestNodeName = node.name;
          nearestNodeZone = node.zone ?? null;
        }
      }

      const covered = Boolean(matchedZone) || (nearestDistanceMeters !== null && nearestDistanceMeters <= 350);
      return sendOk(res, {
        covered,
        mode: 'coords',
        zoneName: matchedZone?.name ?? nearestNodeZone ?? null,
        nearestDistanceMeters,
        nearestNodeName,
        checkedCoords: { lat, lng },
        message: covered
          ? `¡Excelente! Tu ubicación cuenta con cobertura FTTH${matchedZone ? ` en ${matchedZone.name}` : ''}.`
          : 'Aún no registramos cobertura exacta en este punto. Envíanos tu solicitud para evaluar factibilidad.',
      });
    }

    const q = (query || '').toLowerCase();
    if (!q) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Ingresa una zona/dirección o usa tu ubicación.');
    }

    const matchedZone =
      zones.find(
        (z) =>
          z.name.toLowerCase().includes(q) ||
          (z.notes && z.notes.toLowerCase().includes(q)),
      ) ?? null;

    const matchedNode =
      activeNodes.find(
        (n) =>
          (n.zone && n.zone.toLowerCase().includes(q)) ||
          (n.address && n.address.toLowerCase().includes(q)) ||
          n.name.toLowerCase().includes(q),
      ) ?? null;

    const covered = Boolean(matchedZone || matchedNode);
    return sendOk(res, {
      covered,
      mode: 'query',
      zoneName: matchedZone?.name ?? matchedNode?.zone ?? null,
      nearestDistanceMeters: null,
      nearestNodeName: matchedNode?.name ?? null,
      message: covered
        ? `Sí tenemos cobertura registrada para "${matchedZone?.name ?? matchedNode?.zone ?? query}".`
        : `No encontramos una zona exacta para "${query}". Solicita validación técnica y confirmamos por WhatsApp.`,
    });
  } catch (err) {
    return sendError(
      res,
      500,
      'COVERAGE_ERROR',
      err instanceof Error ? err.message : 'Error validando cobertura.',
    );
  }
});

publicRouter.get('/consulta', async (req, res) => {
  const rawDni = typeof req.query.dni === 'string' ? req.query.dni.trim() : '';
  if (!rawDni || rawDni.length < 6 || rawDni.length > 20 || !/^[a-zA-Z0-9-]+$/.test(rawDni)) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Ingresa un número de DNI válido.');
  }

  try {
    const customer = await prisma.customer.findFirst({
      where: {
        documentNumber: { equals: rawDni, mode: 'insensitive' },
        status: { not: 'INACTIVE' },
      },
      orderBy: [{ status: 'asc' }, { updatedAt: 'desc' }],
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
          },
        },
        receipts: {
          orderBy: { issuedAt: 'desc' },
          take: 25,
        },
      },
    });

    if (!customer) {
      return sendError(
        res,
        404,
        'CUSTOMER_NOT_FOUND',
        'No encontramos un cliente activo registrado con ese DNI.',
      );
    }

    const [globalCompany, globalAppearance, tenant] = await Promise.all([
      prisma.companySettings.findUnique({ where: { id: 'default' } }),
      prisma.systemAppearance.findUnique({ where: { id: 'default' } }),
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
    const appearanceOverride =
      override.appearance && typeof override.appearance === 'object'
        ? (override.appearance as Record<string, unknown>)
        : {};

    const maskText = (val: string | null | undefined, visibleStart = 2, visibleEnd = 2): string | null => {
      if (!val) return null;
      const trimmed = val.trim();
      if (trimmed.length <= visibleStart + visibleEnd) return '***';
      return `${trimmed.slice(0, visibleStart)}${'*'.repeat(Math.min(6, trimmed.length - visibleStart - visibleEnd))}${trimmed.slice(-visibleEnd)}`;
    };
    const maskEmail = (val: string | null | undefined): string | null => {
      if (!val || !val.includes('@')) return null;
      const [local, domain] = val.split('@');
      return `${maskText(local, 2, 1)}@${domain}`;
    };
    const maskName = (val: string): string =>
      val
        .split(/\s+/)
        .map((part, idx) => (idx === 0 ? part : `${part.slice(0, 1)}${'*'.repeat(Math.max(2, Math.min(5, part.length - 1)))}`))
        .join(' ');

    return sendOk(res, {
      customer: {
        id: customer.id,
        code: customer.code,
        fullName: maskName(customer.fullName),
        documentType: customer.documentType ?? 'DNI',
        documentNumber: maskText(customer.documentNumber, 2, 2) ?? customer.documentNumber,
        email: maskEmail(customer.email),
        phone: maskText(customer.phone, 2, 2),
        address: maskText(customer.address, 6, 0),
        city: customer.city,
        zone: customer.zone,
        status: customer.status,
      },
      service: customer.service,
      installations: customer.installations.map((inst) => ({
        ...inst,
        address: maskText(inst.address, 6, 0),
      })),
      receipts: customer.receipts,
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
        ...resolveBrandingLogos(tenant?.brandingOverride, globalCompany),
        accentColor:
          (typeof appearanceOverride.lightPrimaryColor === 'string' &&
            appearanceOverride.lightPrimaryColor) ||
          globalAppearance?.lightPrimaryColor ||
          '#094F98',
      },
    });
  } catch {
    return sendError(res, 500, 'INTERNAL_ERROR', 'Error al consultar la información del cliente.');
  }
});

publicRouter.get('/receipts/:token', async (req, res) => {
  const token = String(req.params.token ?? '').trim();
  if (!token || token.length < 8) {
    return sendError(res, 400, 'INVALID_TOKEN', 'Enlace de recibo inválido.');
  }

  try {
    const receipt = await prisma.receipt.findUnique({
      where: { shareToken: token },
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
            code: true,
            name: true,
            priceCents: true,
            currency: true,
            downloadMbps: true,
            uploadMbps: true,
          },
        },
      },
    });

    if (!receipt) {
      return sendError(res, 404, 'NOT_FOUND', 'Este recibo no existe o el enlace ya no está disponible.');
    }

    const [globalCompany, globalAppearance, tenant] = await Promise.all([
      prisma.companySettings.findUnique({ where: { id: 'default' } }),
      prisma.systemAppearance.findUnique({ where: { id: 'default' } }),
      receipt.tenantId
        ? prisma.tenant.findUnique({
            where: { id: receipt.tenantId },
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
    const appearanceOverride =
      override.appearance && typeof override.appearance === 'object'
        ? (override.appearance as Record<string, unknown>)
        : {};

    return sendOk(res, {
      receipt,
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
        ...resolveBrandingLogos(tenant?.brandingOverride, globalCompany),
        accentColor:
          (typeof appearanceOverride.lightPrimaryColor === 'string' &&
            appearanceOverride.lightPrimaryColor) ||
          globalAppearance?.lightPrimaryColor ||
          '#094F98',
      },
    });
  } catch {
    return sendError(res, 500, 'INTERNAL_ERROR', 'Error al cargar el recibo.');
  }
});

publicRouter.get('/installations/:token', async (req, res) => {
  const token = String(req.params.token ?? '').trim();
  if (!token || token.length < 8) {
    return sendError(res, 400, 'INVALID_TOKEN', 'Enlace de acta inválido.');
  }

  try {
    const record = await prisma.installationRecord.findUnique({
      where: { shareToken: token },
      include: {
        customer: {
          select: {
            id: true,
            code: true,
            fullName: true,
            documentType: true,
            documentNumber: true,
            phone: true,
            email: true,
            address: true,
            city: true,
            zone: true,
          },
        },
        service: {
          select: {
            id: true,
            code: true,
            name: true,
            category: true,
            priceCents: true,
            currency: true,
            downloadMbps: true,
            uploadMbps: true,
          },
        },
        technician: {
          select: {
            id: true,
            fullName: true,
            email: true,
          },
        },
        tenant: {
          select: {
            id: true,
            name: true,
            brandingOverride: true,
          },
        },
      },
    });

    if (!record) {
      return sendError(res, 404, 'NOT_FOUND', 'Esta acta no existe o el enlace ya no está disponible.');
    }

    const [globalCompany, globalAppearance] = await Promise.all([
      prisma.companySettings.findUnique({ where: { id: 'default' } }),
      prisma.systemAppearance.findUnique({ where: { id: 'default' } }),
    ]);

    const override = (record.tenant?.brandingOverride ?? {}) as Record<string, unknown>;
    const appearanceOverride =
      override.appearance && typeof override.appearance === 'object'
        ? (override.appearance as Record<string, unknown>)
        : {};

    const companyOv = extractTenantCompanyOverride(record.tenant?.brandingOverride);
    const logos = resolveBrandingLogos(record.tenant?.brandingOverride, globalCompany);
    const tradeName =
      (typeof companyOv.tradeName === 'string' && companyOv.tradeName) ||
      record.tenant?.name ||
      globalCompany?.tradeName ||
      'FASTLINE';
    const legalName =
      (typeof companyOv.legalName === 'string' && companyOv.legalName) ||
      record.tenant?.name ||
      globalCompany?.legalName ||
      tradeName;
    const supportEmail =
      typeof companyOv.supportEmail === 'string' && companyOv.supportEmail
        ? companyOv.supportEmail
        : (globalCompany?.supportEmail ?? null);
    const phone =
      typeof companyOv.phone === 'string' && companyOv.phone
        ? companyOv.phone
        : (globalCompany?.phone ?? null);
    const address =
      typeof companyOv.address === 'string' && companyOv.address
        ? companyOv.address
        : (globalCompany?.address ?? null);
    const accentColor =
      typeof appearanceOverride.lightAccentColor === 'string' && appearanceOverride.lightAccentColor
        ? appearanceOverride.lightAccentColor
        : (globalAppearance?.lightAccentColor ?? '#0070F3');

    const { tenant: _ignoredTenant, ...cleanRecord } = record;
    const rawChecklist =
      cleanRecord.checklist &&
      typeof cleanRecord.checklist === 'object' &&
      !Array.isArray(cleanRecord.checklist)
        ? (cleanRecord.checklist as Record<string, unknown>)
        : {};

    return sendOk(res, {
      record: {
        ...cleanRecord,
        materials: Array.isArray(cleanRecord.materials) ? cleanRecord.materials : [],
        evidencePhotos: Array.isArray(cleanRecord.evidencePhotos) ? cleanRecord.evidencePhotos : [],
        checklist: {
          signalTested: Boolean(rawChecklist.signalTested),
          speedTested: Boolean(rawChecklist.speedTested),
          wifiConfigured: Boolean(rawChecklist.wifiConfigured),
          cablesLabeled: Boolean(rawChecklist.cablesLabeled),
          customerTrained: Boolean(rawChecklist.customerTrained),
        },
      },
      branding: {
        tradeName,
        legalName,
        logoLightUrl: logos.logoLightUrl,
        logoDarkUrl: logos.logoDarkUrl,
        faviconUrl: logos.faviconUrl,
        supportEmail,
        phone,
        address,
        accentColor,
      },
    });
  } catch (err) {
    return sendError(
      res,
      500,
      'INTERNAL_ERROR',
      err instanceof Error ? err.message : 'Error cargando el acta pública.',
    );
  }
});

// Save generated document PDF (Contract, Receipt, Acta) so mobile/APK can download or share via real URL
publicRouter.post('/export-pdf', async (req, res) => {
  const body = (req.body ?? {}) as { dataUrl?: unknown; filename?: unknown };
  const dataUrl = typeof body.dataUrl === 'string' ? body.dataUrl.trim() : '';
  if (!dataUrl.startsWith('data:application/pdf')) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Se requiere un archivo PDF válido.');
  }
  const saved = saveMediaDataUrl({
    dataUrl,
    tenantId: 'pdf-exports',
    mimeHint: 'application/pdf',
    nameHint: typeof body.filename === 'string' ? body.filename : 'documento.pdf',
  });
  if (!saved) {
    return sendError(res, 400, 'UPLOAD_TOO_LARGE', 'El PDF supera el tamaño máximo permitido.');
  }
  return sendOk(res, { url: saved.url, size: saved.size });
});

// Serve uploaded chat media files from disk (safe path traversal guard)
publicRouter.get('/uploads/:tenant/:filename', (req, res) => {
  const filePath = resolveUploadPath(String(req.params.tenant ?? ''), String(req.params.filename ?? ''));
  if (!filePath || !fs.existsSync(filePath)) {
    return sendError(res, 404, 'FILE_NOT_FOUND', 'Archivo no encontrado.');
  }
  const ext = path.extname(filePath).toLowerCase();
  const safeInlineExts = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.mp4', '.webm', '.mov', '.ogg', '.mp3', '.m4a', '.wav', '.pdf']);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'");
  const forceDownload = req.query.download === '1' || req.query.download === 'true';
  if (forceDownload || !safeInlineExts.has(ext)) {
    const rawName = typeof req.query.name === 'string' ? req.query.name : path.basename(filePath);
    const safeName = rawName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || path.basename(filePath);
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
  }
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  return res.sendFile(filePath);
});

// Inbound webhook receiver for Octuvia (WhatsApp / external chat gateway)
publicRouter.post('/webhooks/octuvia', async (req, res) => {
  try {
    const conn = await findOctuviaConnection();
    const extra =
      conn?.extraConfig && typeof conn.extraConfig === 'object' && !Array.isArray(conn.extraConfig)
        ? (conn.extraConfig as Record<string, unknown>)
        : {};
    if (typeof extra.webhookSecretEnc === 'string' && extra.webhookSecretEnc) {
      const sigHeader =
        (typeof req.headers['x-octuvia-signature'] === 'string' &&
          req.headers['x-octuvia-signature']) ||
        (typeof req.headers['x-webhook-signature'] === 'string' &&
          req.headers['x-webhook-signature']) ||
        (typeof req.headers['x-hub-signature-256'] === 'string' &&
          req.headers['x-hub-signature-256']) ||
        undefined;
      const tsHeader =
        typeof req.headers['x-octuvia-timestamp'] === 'string'
          ? req.headers['x-octuvia-timestamp']
          : undefined;
      if (!sigHeader) {
        return sendError(res, 401, 'MISSING_SIGNATURE', 'Firma de webhook requerida.');
      }
      if (tsHeader) {
        const tsNum = Number(tsHeader);
        if (Number.isFinite(tsNum)) {
          const tsMs = tsNum < 1e12 ? tsNum * 1000 : tsNum;
          if (Math.abs(Date.now() - tsMs) > 5 * 60 * 1000) {
            return sendError(res, 401, 'STALE_TIMESTAMP', 'Timestamp de webhook expirado.');
          }
        }
      }
      const secret = decryptSecret(extra.webhookSecretEnc);
      const rawBody =
        (req as typeof req & { rawBody?: string }).rawBody ?? JSON.stringify(req.body ?? {});
      const valid = verifyOctuviaWebhookSignature(rawBody, sigHeader, secret, tsHeader);
      if (!valid) {
        return sendError(res, 401, 'INVALID_SIGNATURE', 'Firma de webhook inválida.');
      }
    }

    const rawEvent = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const eventType = typeof rawEvent.type === 'string' ? rawEvent.type.trim() : '';

    if (
      eventType === 'webhook.test' ||
      String(req.headers['x-octuvia-test'] ?? '').toLowerCase() === 'true'
    ) {
      return sendOk(res, { received: true, test: true, eventId: rawEvent.id ?? null });
    }

    // Surface WhatsApp/Meta delivery failures inside the conversation so agents see WHY
    if (rawEvent.object === 'event' && eventType === 'message.failed') {
      try {
        const dataObj = (rawEvent.data && typeof rawEvent.data === 'object'
          ? ((rawEvent.data as Record<string, unknown>).object as Record<string, unknown> | undefined)
          : undefined) ?? {};
        const errObj = (dataObj.error && typeof dataObj.error === 'object'
          ? (dataObj.error as Record<string, unknown>)
          : {}) as Record<string, unknown>;
        const platformErr = (errObj.platform_error && typeof errObj.platform_error === 'object'
          ? (errObj.platform_error as Record<string, unknown>)
          : {}) as Record<string, unknown>;
        const toPhone = typeof dataObj.to === 'string' ? dataObj.to : '';
        const msgType = typeof dataObj.type === 'string' ? dataObj.type : 'mensaje';
        const reason = [
          typeof platformErr.message === 'string' ? platformErr.message : '',
          typeof errObj.message === 'string' ? errObj.message : '',
        ]
          .filter(Boolean)
          .join(' · ');
        const code = platformErr.code ?? errObj.code ?? '';
        const digits = toPhone.replace(/\D/g, '');
        const candidates = [...new Set([toPhone, digits, `+${digits}`, digits.startsWith('51') ? digits.slice(2) : ''].filter(Boolean))];
        const failedConv = candidates.length
          ? await prisma.conversation.findFirst({
              where: { contactPhone: { in: candidates }, channel: 'WHATSAPP' },
              orderBy: { lastMessageAt: 'desc' },
            })
          : null;
        if (failedConv) {
          const sysMsg = await prisma.message.create({
            data: {
              conversationId: failedConv.id,
              senderType: 'SYSTEM',
              senderName: 'Octuvia',
              body: `⚠️ WhatsApp no entregó el ${msgType}${code ? ` (código ${String(code)})` : ''}: ${reason || 'rechazado por la plataforma.'}`,
              isRead: true,
            },
          });
          broadcastRealtimeEvent({
            type: 'message.created',
            tenantId: failedConv.tenantId,
            payload: { ...sysMsg, reactions: {}, metadata: null },
          });
        }
        console.error('[octuvia] message.failed', { to: toPhone, type: msgType, code, reason });
      } catch (err) {
        console.error('[octuvia] could not record message.failed', err);
      }
      return sendOk(res, { received: true, recorded: true, type: eventType });
    }

    // Acknowledge non-inbound Octuvia v1 events (status updates, outbound echoes, etc.) with 200 OK
    // so Octuvia doesn't mark the webhook delivery as failed and retry.
    if (
      rawEvent.object === 'event' &&
      eventType &&
      eventType !== 'message.received' &&
      eventType !== 'message.inbound'
    ) {
      return sendOk(res, { received: true, ignored: true, type: eventType });
    }

    const parsed = parseOctuviaWebhook(req.body);
    if (!parsed) {
      if (rawEvent.object === 'event') {
        return sendOk(res, { received: true, ignored: true, type: eventType || 'unknown' });
      }
      return sendError(res, 400, 'EMPTY_MESSAGE', 'El webhook no contiene texto ni archivo.');
    }

    const {
      contactPhone,
      contactName,
      body,
      messageType,
      mediaUrl,
      mediaName,
      mediaMime,
      mediaSize,
      octuviaConversationId,
      interactiveReplyId,
      metadata,
    } = parsed;

    const phoneCandidates: string[] = [];
    if (contactPhone) {
      phoneCandidates.push(contactPhone);
      const digitsOnly = contactPhone.replace(/\D/g, '');
      if (digitsOnly) {
        phoneCandidates.push(digitsOnly);
        phoneCandidates.push(`+${digitsOnly}`);
        if (digitsOnly.startsWith('51') && digitsOnly.length === 11) {
          phoneCandidates.push(digitsOnly.slice(2));
        }
      }
    }
    const uniquePhones = [...new Set(phoneCandidates)];

    const existingConv =
      uniquePhones.length > 0
        ? await prisma.conversation.findFirst({
            where: { contactPhone: { in: uniquePhones }, channel: 'WHATSAPP' },
            orderBy: { lastMessageAt: 'desc' },
            include: {
              customer: { select: { id: true, code: true, fullName: true, phone: true, email: true } },
            },
          })
        : null;

    if (existingConv) {
      const { createdMsg, updatedConv } = await prisma.$transaction(async (tx) => {
        const msg = await tx.message.create({
          data: {
            conversationId: existingConv.id,
            senderType: 'CUSTOMER',
            senderName: contactName,
            body,
            messageType,
            mediaUrl,
            mediaName,
            mediaMime: mediaMime ?? null,
            mediaSize: mediaSize ?? null,
            isRead: false,
          },
        });
        const conv = await tx.conversation.update({
          where: { id: existingConv.id },
          data: {
            lastMessage: messageType === 'LOCATION' ? `📍 ${body}` : body,
            lastMessageAt: msg.createdAt,
            unreadCount: { increment: 1 },
            status: 'OPEN',
            isArchived: false,
          },
          include: {
            customer: { select: { id: true, code: true, fullName: true, phone: true, email: true } },
          },
        });
        return { createdMsg: msg, updatedConv: conv };
      });

      if (metadata) {
        await saveMessageMetadata(createdMsg.id, metadata);
      }

      broadcastRealtimeEvent({
        type: 'message.created',
        tenantId: existingConv.tenantId,
        payload: { ...createdMsg, reactions: {}, metadata: metadata ?? null },
      });
      broadcastRealtimeEvent({
        type: 'conversation.updated',
        tenantId: existingConv.tenantId,
        payload: updatedConv,
      });

      void processInboundBotMessage({
        conversationId: existingConv.id,
        tenantId: existingConv.tenantId,
        contactPhone,
        contactName,
        customerId: existingConv.customerId,
        text: body,
        messageType,
        octuviaConversationId,
        interactiveReplyId,
      });

      return sendOk(res, { conversationId: existingConv.id, messageId: createdMsg.id }, undefined, 201);
    }

    const firstTenant = await prisma.tenant.findFirst({
      where: { isActive: true },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
    });

    const created = await prisma.conversation.create({
      data: {
        tenantId: firstTenant?.id ?? null,
        contactName,
        contactPhone,
        channel: 'WHATSAPP',
        status: 'OPEN',
        unreadCount: 1,
        lastMessage: messageType === 'LOCATION' ? `📍 ${body}` : body,
        lastMessageAt: new Date(),
        messages: {
          create: {
            senderType: 'CUSTOMER',
            senderName: contactName,
            body,
            messageType,
            mediaUrl,
            mediaName,
            mediaMime: mediaMime ?? null,
            mediaSize: mediaSize ?? null,
            isRead: false,
          },
        },
      },
      include: {
        customer: { select: { id: true, code: true, fullName: true, phone: true, email: true } },
        messages: { select: { id: true }, take: 1 },
      },
    });

    if (metadata && created.messages[0]?.id) {
      await saveMessageMetadata(created.messages[0].id, metadata);
    }

    broadcastRealtimeEvent({
      type: 'conversation.created',
      tenantId: created.tenantId,
      payload: created,
    });

    void processInboundBotMessage({
      conversationId: created.id,
      tenantId: created.tenantId,
      contactPhone,
      contactName,
      customerId: created.customerId,
      text: body,
      messageType,
      octuviaConversationId,
      interactiveReplyId,
    });

    return sendOk(res, { conversationId: created.id }, undefined, 201);
  } catch (err) {
    return sendError(
      res,
      500,
      'WEBHOOK_ERROR',
      err instanceof Error ? err.message : 'Error procesando webhook de Octuvia.',
    );
  }
});

// Public suspension / captive portal endpoint
publicRouter.get('/suspension/:tenantSlug', async (req, res) => {
  const slug = String(req.params.tenantSlug || '').trim();
  const dni = typeof req.query.dni === 'string' ? req.query.dni.trim() : '';

  const tenant = await resolvePublicTenant(slug === 'default' ? '' : slug);
  if (!tenant) {
    return sendError(res, 404, 'NOT_FOUND', 'Empresa no encontrada.');
  }

  const [company, appearance, policy, bankAccounts] = await Promise.all([
    prisma.companySettings.findUnique({ where: { id: 'default' } }),
    prisma.systemAppearance.findUnique({ where: { id: 'default' } }),
    prisma.networkSuspensionPolicy.findUnique({ where: { tenantId: tenant.id } }),
    prisma.bankAccount.findMany({
      where: { tenantId: tenant.id, isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    }),
  ]);

  let pendingDebt: { count: number; totalCents: number; currency: string; customerName: string } | null = null;
  if (dni && dni.length >= 6) {
    const customer = await prisma.customer.findFirst({
      where: { tenantId: tenant.id, documentNumber: dni },
      select: { id: true, fullName: true },
    });
    if (customer) {
      const receipts = await prisma.receipt.findMany({
        where: { customerId: customer.id, status: { in: ['PENDING', 'OVERDUE'] } },
        select: { totalCents: true, currency: true },
      });
      if (receipts.length > 0) {
        pendingDebt = {
          count: receipts.length,
          totalCents: receipts.reduce((sum, r) => sum + r.totalCents, 0),
          currency: receipts[0].currency || 'PEN',
          customerName: customer.fullName,
        };
      }
    }
  }

  const safe = (html: string) =>
    html
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<(iframe|object|embed|form|input|button|link|meta)[^>]*>/gi, '')
      .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]*)/gi, '')
      .replace(/javascript\s*:/gi, '');

  const ov = (tenant.brandingOverride ?? {}) as Record<string, unknown>;
  return sendOk(res, {
    tenant: {
      slug: tenant.slug,
      name: tenant.name,
      logoLightUrl: (ov.logoLightUrl as string) || company?.logoLightUrl || null,
      logoDarkUrl: (ov.logoDarkUrl as string) || company?.logoDarkUrl || null,
      phone: company?.phone || null,
      supportEmail: company?.supportEmail || null,
      accentColor: (ov.accentColor as string) || appearance?.lightAccentColor || '#0070F3',
    },
    policy: {
      pageTitleHtml: safe(policy?.pageTitleHtml || 'Servicio Temporalmente Suspendido'),
      pageMessageHtml: safe(
        policy?.pageMessageHtml ||
          'Estimado cliente, tu servicio se encuentra suspendido por saldo pendiente. Realiza tu pago mediante nuestros canales oficiales y envía tu comprobante para reconexión inmediata.',
      ),
      redirectUrl: policy?.redirectUrl || null,
    },
    bankAccounts,
    pendingDebt,
  });
});
