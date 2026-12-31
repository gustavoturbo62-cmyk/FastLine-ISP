import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { decryptSecret } from '../lib/crypto.js';
import { requireAuth, requireAnyPermission } from '../middlewares/auth.js';
import { sendError, sendOk } from '../lib/response.js';
import { formatSpeedLimitKbps } from '../lib/ipam.js';
import { parseMikroTikConnection, upsertMikroTikPppProfile } from '../lib/mikrotik.js';

export const ispConfigRouter = Router();

function tenantWhere(tenantId: string | null | undefined) {
  return tenantId ? { tenantId } : {};
}

function decryptOptional(enc?: string | null): string {
  if (!enc) return '';
  try {
    return decryptSecret(enc);
  } catch {
    return '';
  }
}

export function sanitizeSuspensionHtml(input: string): string {
  return input
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<(iframe|object|embed|form|input|button|link|meta)[^>]*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]*)/gi, '')
    .replace(/javascript\s*:/gi, '');
}

// =========================================================
// SUSPENSION & QOS POLICY
// =========================================================

const suspensionPolicySchema = z.object({
  uploadLimitKbps: z.number().int().min(1).max(100_000).default(64),
  downloadLimitKbps: z.number().int().min(1).max(100_000).default(64),
  redirectUrl: z.string().trim().max(300).nullable().optional(),
  pageTitleHtml: z.string().trim().min(1).max(240).default('Servicio Suspendido'),
  pageMessageHtml: z.string().trim().max(4000).default(''),
  autoSuspendEnabled: z.boolean().default(false),
  graceDays: z.number().int().min(0).max(90).default(3),
  qosControlEnabled: z.boolean().default(false),
  speedtestSpeedtest: z.boolean().default(false),
  speedtestNperf: z.boolean().default(false),
  speedtestFast: z.boolean().default(false),
});

ispConfigRouter.get(
  '/network/suspension-policy',
  requireAuth,
  requireAnyPermission('network.read', 'network.manage', 'settings.read'),
  async (req, res) => {
    const tenantId = req.auth?.tenantId ?? null;
    const policy = tenantId
      ? await prisma.networkSuspensionPolicy.findUnique({ where: { tenantId } })
      : await prisma.networkSuspensionPolicy.findFirst({ where: { tenantId: null } });

    return sendOk(res, {
      policy: policy ?? {
        uploadLimitKbps: 64,
        downloadLimitKbps: 64,
        redirectUrl: null,
        pageTitleHtml: 'Servicio Suspendido',
        pageMessageHtml:
          'Tu servicio se encuentra temporalmente suspendido por saldo pendiente. Realiza tu pago y envía tu comprobante para reconectar de inmediato.',
        autoSuspendEnabled: false,
        graceDays: 3,
        qosControlEnabled: false,
        speedtestSpeedtest: false,
        speedtestNperf: false,
        speedtestFast: false,
      },
    });
  },
);

ispConfigRouter.put(
  '/network/suspension-policy',
  requireAuth,
  requireAnyPermission('network.manage', 'settings.write'),
  async (req, res) => {
    const parsed = suspensionPolicySchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Datos inválidos.');
    }
    const tenantId = req.auth?.tenantId ?? null;
    const d = parsed.data;
    const safeTitle = sanitizeSuspensionHtml(d.pageTitleHtml);
    const safeMsg = sanitizeSuspensionHtml(d.pageMessageHtml);

    let saved;
    if (tenantId) {
      saved = await prisma.networkSuspensionPolicy.upsert({
        where: { tenantId },
        create: {
          tenantId,
          ...d,
          pageTitleHtml: safeTitle,
          pageMessageHtml: safeMsg,
        },
        update: {
          ...d,
          pageTitleHtml: safeTitle,
          pageMessageHtml: safeMsg,
        },
      });
    } else {
      const existing = await prisma.networkSuspensionPolicy.findFirst({ where: { tenantId: null } });
      saved = existing
        ? await prisma.networkSuspensionPolicy.update({
            where: { id: existing.id },
            data: { ...d, pageTitleHtml: safeTitle, pageMessageHtml: safeMsg },
          })
        : await prisma.networkSuspensionPolicy.create({
            data: { tenantId: null, ...d, pageTitleHtml: safeTitle, pageMessageHtml: safeMsg },
          });
    }

    return sendOk(res, { policy: saved });
  },
);

ispConfigRouter.post(
  '/network/suspension-policy/apply-router/:routerId',
  requireAuth,
  requireAnyPermission('network.manage', 'settings.write'),
  async (req, res) => {
    const routerId = String(req.params.routerId);
    const mode = req.body?.mode === 'apply' ? 'apply' : 'script';
    const tenantId = req.auth?.tenantId ?? null;

    const conn = await prisma.apiConnection.findUnique({ where: { id: routerId } });
    if (!conn) return sendError(res, 404, 'NOT_FOUND', 'Router MikroTik no encontrado.');

    const policy = tenantId
      ? await prisma.networkSuspensionPolicy.findUnique({ where: { tenantId } })
      : await prisma.networkSuspensionPolicy.findFirst({ where: { tenantId: null } });
    const up = formatSpeedLimitKbps(policy?.uploadLimitKbps ?? 64) || '64k';
    const down = formatSpeedLimitKbps(policy?.downloadLimitKbps ?? 64) || '64k';
    const rateLimit = `${up}/${down}`;

    const scriptLines = [
      '# FASTLINE - Perfil y reglas de suspension (corte con portal cautivo)',
      `/ppp profile add name=FASTLINE_CORTE rate-limit=${rateLimit} comment="Perfil suspendidos FASTLINE"`,
      '/ip firewall address-list add list=FASTLINE_SUSPENDIDOS address=192.0.2.1 comment="Ejemplo - gestionado por FASTLINE" disabled=yes',
      '/ip firewall nat add chain=dstnat src-address-list=FASTLINE_SUSPENDIDOS protocol=tcp dst-port=80 action=redirect to-ports=8080 comment="Portal corte FASTLINE HTTP"',
      '# Proxy opcional o redireccion hacia tu portal publico:',
      `# ${policy?.redirectUrl || 'https://tu-dominio.com/admin/corte/tu-slug'}`,
    ];

    if (policy?.qosControlEnabled) {
      scriptLines.push('', '# FASTLINE - Marcado QoS de pruebas de velocidad');
      if (policy.speedtestSpeedtest) {
        scriptLines.push(
          '/ip firewall mangle add chain=prerouting content=speedtest.net action=mark-connection new-connection-mark=FASTLINE_SPEEDTEST passthrough=yes',
        );
      }
      if (policy.speedtestNperf) {
        scriptLines.push(
          '/ip firewall mangle add chain=prerouting content=nperf.com action=mark-connection new-connection-mark=FASTLINE_SPEEDTEST passthrough=yes',
        );
      }
      if (policy.speedtestFast) {
        scriptLines.push(
          '/ip firewall mangle add chain=prerouting content=fast.com action=mark-connection new-connection-mark=FASTLINE_SPEEDTEST passthrough=yes',
        );
      }
    }

    if (mode === 'script') {
      return sendOk(res, { rateLimit, script: scriptLines.join('\n'), applied: false });
    }

    const mkRes = await upsertMikroTikPppProfile(
      parseMikroTikConnection({
        name: conn.name,
        baseUrl: conn.baseUrl,
        apiKey: decryptOptional(conn.apiKeyEnc),
        apiSecret: decryptOptional(conn.apiSecretEnc),
      }),
      {
        name: 'FASTLINE_CORTE',
        rateLimit,
        comment: 'Perfil suspendidos FASTLINE',
      },
    );
    if (!mkRes.success) {
      return sendError(res, 502, 'MIKROTIK_ERROR', mkRes.message);
    }
    return sendOk(res, {
      rateLimit,
      applied: true,
      message: mkRes.message,
      script: scriptLines.join('\n'),
    });
  },
);

// =========================================================
// BANK ACCOUNTS & DIGITAL WALLETS (YAPE / PLIN)
// =========================================================

const bankAccountSchema = z.object({
  bankName: z.string().trim().min(1, 'Nombre del banco o billetera requerido.').max(120),
  shortName: z.string().trim().max(24).nullable().optional(),
  accountType: z.string().trim().max(60).default('Cuenta Corriente'),
  currency: z.string().trim().max(12).default('PEN'),
  accountNumber: z.string().trim().min(1, 'Número de cuenta o teléfono requerido.').max(64),
  cci: z.string().trim().max(64).nullable().optional(),
  holderName: z.string().trim().min(1, 'Nombre del titular requerido.').max(160),
  isWallet: z.boolean().optional().default(false),
  logoUrl: z.string().max(1_500_000).nullable().optional(),
  qrImageUrl: z.string().max(2_000_000).nullable().optional(),
  isActive: z.boolean().optional().default(true),
  sortOrder: z.number().int().min(0).max(999).optional().default(0),
});

ispConfigRouter.get(
  '/settings/bank-accounts',
  requireAuth,
  requireAnyPermission('settings.read', 'settings.write', 'receipts.read'),
  async (req, res) => {
    const accounts = await prisma.bankAccount.findMany({
      where: tenantWhere(req.auth?.tenantId),
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
    return sendOk(res, { accounts });
  },
);

ispConfigRouter.post(
  '/settings/bank-accounts',
  requireAuth,
  requireAnyPermission('settings.write'),
  async (req, res) => {
    const parsed = bankAccountSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Datos inválidos.');
    }
    const created = await prisma.bankAccount.create({
      data: {
        tenantId: req.auth?.tenantId ?? null,
        ...parsed.data,
        shortName: parsed.data.shortName ?? null,
        cci: parsed.data.cci ?? null,
        logoUrl: parsed.data.logoUrl ?? null,
        qrImageUrl: parsed.data.qrImageUrl ?? null,
      },
    });
    return sendOk(res, created, undefined, 201);
  },
);

ispConfigRouter.put(
  '/settings/bank-accounts/:id',
  requireAuth,
  requireAnyPermission('settings.write'),
  async (req, res) => {
    const id = String(req.params.id);
    const parsed = bankAccountSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Datos inválidos.');
    }
    const existing = await prisma.bankAccount.findFirst({
      where: { id, ...tenantWhere(req.auth?.tenantId) },
    });
    if (!existing) return sendError(res, 404, 'NOT_FOUND', 'Cuenta bancaria no encontrada.');

    const updated = await prisma.bankAccount.update({
      where: { id: existing.id },
      data: parsed.data,
    });
    return sendOk(res, updated);
  },
);

ispConfigRouter.delete(
  '/settings/bank-accounts/:id',
  requireAuth,
  requireAnyPermission('settings.write'),
  async (req, res) => {
    const id = String(req.params.id);
    const existing = await prisma.bankAccount.findFirst({
      where: { id, ...tenantWhere(req.auth?.tenantId) },
    });
    if (!existing) return sendError(res, 404, 'NOT_FOUND', 'Cuenta bancaria no encontrada.');

    await prisma.bankAccount.delete({ where: { id: existing.id } });
    return sendOk(res, { deleted: true });
  },
);
