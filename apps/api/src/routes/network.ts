import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import {
  decryptCustomerSecret,
  extractOnuSerialFromNotes,
  getCustomerNetworkFields,
  saveCustomerNetworkFields,
} from '../lib/customerNetwork.js';
import { deleteSmartOltSyncedCustomers } from '../lib/smartoltCleanup.js';
import { recordAudit } from '../lib/audit.js';
import { decryptSecret } from '../lib/crypto.js';
import { verifyAccessToken } from '../lib/jwt.js';
import { requireAuth, requireAnyPermission } from '../middlewares/auth.js';
import { sendError, sendOk } from '../lib/response.js';
import { buildMikroTikRateLimit, formatSpeedLimitKbps } from '../lib/ipam.js';
import {
  parseMikroTikConnection,
  queryMikroTikRows,
  reactivatePppoeUser,
  suspendPppoeUser,
  testMikroTikConnection,
  upsertMikroTikArpEntry,
  upsertMikroTikPppoeSecret,
  upsertMikroTikSimpleQueue,
} from '../lib/mikrotik.js';
import {
  authorizeSmartOltOnu,
  getSmartOltOlts,
  getSmartOltOnuDetails,
  getSmartOltOnusOverview,
  getSmartOltSpeedProfiles,
  getSmartOltUnconfigured,
  getSmartOltZones,
  parseSmartOltNameAndDni,
  performSmartOltOnuAction,
  testSmartOltConnection,
  type SmartOltOnuAction,
} from '../lib/smartolt.js';
import {
  emitNetworkEvent,
  getRecentNetworkEvents,
  subscribeNetworkStream,
} from '../lib/networkEvents.js';

export const networkRouter = Router();

const ALLOWED_MIKROTIK_COMMANDS = new Set([
  '/system/resource/print',
  '/system/identity/print',
  '/ppp/active/print',
  '/ppp/secret/print',
  '/interface/print',
  '/ip/address/print',
  '/ip/hotspot/active/print',
  '/ip/arp/print',
  '/queue/simple/print',
]);

function isMikroTikConn(c: { slug?: string; name?: string; baseUrl?: string; extraConfig?: any }) {
  const s = (c.slug || '').toLowerCase();
  const n = (c.name || '').toLowerCase();
  const kind = String(c.extraConfig?.networkKind || '').toLowerCase();
  return kind === 'mikrotik' || s.includes('mikrotik') || n.includes('mikrotik') || n.includes('routeros');
}

function isSmartOltConn(c: { slug?: string; name?: string; baseUrl?: string; extraConfig?: any }) {
  const s = (c.slug || '').toLowerCase();
  const n = (c.name || '').toLowerCase();
  const b = (c.baseUrl || '').toLowerCase();
  const kind = String(c.extraConfig?.networkKind || '').toLowerCase();
  return kind === 'smartolt' || s.includes('smartolt') || n.includes('smartolt') || b.includes('smartolt.com');
}

function connMatchesTenant(
  c: { extraConfig?: unknown },
  tenantId: string | null | undefined,
): boolean {
  if (!tenantId) return true;
  const extra = (c.extraConfig ?? null) as Record<string, unknown> | null;
  const connTenantId = typeof extra?.tenantId === 'string' && extra.tenantId.trim()
    ? extra.tenantId.trim()
    : null;
  // Connections explicitly bound to a tenant are strictly isolated to that tenant
  if (connTenantId) return connTenantId === tenantId;
  // Legacy unbound connections stay accessible only when no tenant-specific restriction exists
  return true;
}

function decryptOptional(enc?: string | null): string {
  if (!enc) return '';
  try {
    return decryptSecret(enc);
  } catch {
    return '';
  }
}

// SSE stream (accepts ?token=... or Authorization Bearer)
networkRouter.get('/network/stream', (req, res) => {
  const rawToken =
    (typeof req.query.token === 'string' ? req.query.token : '') ||
    (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : '');
  if (!rawToken) {
    return sendError(res, 401, 'UNAUTHORIZED', 'Sesión requerida.');
  }
  try {
    const auth = verifyAccessToken(rawToken);
    if (
      auth.accountType === 'customer' ||
      (auth.roleSlug !== 'superadmin' &&
        !auth.permissions.includes('network.read') &&
        !auth.permissions.includes('network.manage') &&
        !auth.permissions.includes('settings.read'))
    ) {
      return sendError(res, 403, 'FORBIDDEN', 'Sin permiso para eventos de red.');
    }
    subscribeNetworkStream(auth.tenantId, req, res);
    return;
  } catch {
    return sendError(res, 401, 'TOKEN_EXPIRED', 'Token inválido o expirado.');
  }
});

// Public SmartOLT webhook (real-time ONU / PON events)
networkRouter.post('/network/smartolt/webhook/:tenantSlug', async (req, res) => {
  const slug = String(req.params.tenantSlug || '').trim();
  const tenant = await prisma.tenant.findFirst({ where: { slug }, select: { id: true, name: true } });
  if (!tenant) {
    return sendError(res, 404, 'NOT_FOUND', 'Tenant no encontrado.');
  }

  // Require configured webhook secret header (via SmartOLT ApiConnection extraConfig.webhookSecretEnc or env SMARTOLT_WEBHOOK_SECRET)
  const expectedSecret = process.env.SMARTOLT_WEBHOOK_SECRET?.trim() || '';
  const providedSecret =
    (typeof req.headers['x-smartolt-secret'] === 'string' && req.headers['x-smartolt-secret'].trim()) ||
    (typeof req.headers['x-webhook-secret'] === 'string' && req.headers['x-webhook-secret'].trim()) ||
    '';
  if (!expectedSecret) {
    return sendError(
      res,
      403,
      'WEBHOOK_SECRET_NOT_CONFIGURED',
      'El webhook de SmartOLT requiere configurar SMARTOLT_WEBHOOK_SECRET en el servidor.',
    );
  }
  if (!providedSecret || providedSecret.length !== expectedSecret.length) {
    return sendError(res, 401, 'INVALID_WEBHOOK_SECRET', 'Secreto de webhook inválido.');
  }
  const cryptoMod = await import('node:crypto');
  if (!cryptoMod.timingSafeEqual(Buffer.from(providedSecret), Buffer.from(expectedSecret))) {
    return sendError(res, 401, 'INVALID_WEBHOOK_SECRET', 'Secreto de webhook inválido.');
  }

  const body = (req.body || {}) as Record<string, any>;
  const rawType = String(body.event || body.type || body.action || 'smartolt.event');
  const low = rawType.toLowerCase();
  const severity: 'info' | 'warning' | 'danger' | 'success' =
    low.includes('outage') || low.includes('los') || low.includes('offline') || low.includes('down')
      ? 'danger'
      : low.includes('signal') || low.includes('power') || low.includes('warning')
      ? 'warning'
      : low.includes('online') || low.includes('authorized') || low.includes('ended')
      ? 'success'
      : 'info';

  const title =
    body.title ||
    (low.includes('outage')
      ? 'Corte / Evento PON en SmartOLT'
      : low.includes('onu')
      ? `Evento ONU: ${rawType}`
      : `SmartOLT: ${rawType}`);

  const details = [
    body.onu_name || body.name || body.sn || body.unique_external_id,
    body.status || body.new_status,
    body.olt_name || body.olt,
    body.board && body.port ? `PON ${body.board}/${body.port}` : '',
    body.signal_1310 || body.rx_power,
  ]
    .filter(Boolean)
    .join(' · ');

  const saved = emitNetworkEvent({
    tenantId: tenant.id,
    source: 'smartolt',
    type: rawType,
    title: String(title),
    details: details || JSON.stringify(body).slice(0, 160),
    severity,
    payload: body,
  });

  return sendOk(res, { id: saved.id });
});

networkRouter.get(
  '/network/events',
  requireAuth,
  requireAnyPermission('network.read', 'network.manage', 'settings.read'),
  (req, res) => {
    return sendOk(res, { events: getRecentNetworkEvents(req.auth!.tenantId) });
  },
);

networkRouter.get(
  '/network/devices',
  requireAuth,
  requireAnyPermission('network.read', 'network.manage', 'settings.read'),
  async (req, res) => {
    const activeTenantId = req.auth?.tenantId ?? null;
    const all = await prisma.apiConnection.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        slug: true,
        name: true,
        type: true,
        baseUrl: true,
        isEnabled: true,
        lastTestedAt: true,
        lastTestStatus: true,
        extraConfig: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    const tenantScoped = all.filter((c) => connMatchesTenant(c, activeTenantId));

    const mapConn = (c: (typeof all)[number]) => ({
      id: c.id,
      slug: c.slug,
      name: c.name,
      provider: c.slug,
      baseUrl: c.baseUrl,
      isActive: c.isEnabled,
      lastCheckAt: c.lastTestedAt,
      lastStatus: c.lastTestStatus || 'Sin probar',
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    });

    const mikrotik = tenantScoped.filter(isMikroTikConn).map(mapConn);
    const smartolt = tenantScoped.filter(isSmartOltConn).map(mapConn);

    return sendOk(res, { mikrotik, smartolt });
  },
);

networkRouter.post(
  '/network/mikrotik/:id/test',
  requireAuth,
  requireAnyPermission('network.read', 'network.manage', 'settings.write'),
  async (req, res) => {
    const id = String(req.params.id);
    const conn = await prisma.apiConnection.findUnique({ where: { id } });
    if (!conn || !connMatchesTenant(conn, req.auth?.tenantId)) {
      return sendError(res, 404, 'NOT_FOUND', 'Equipo MikroTik no encontrado.');
    }

    const cfg = parseMikroTikConnection({
      name: conn.name,
      baseUrl: conn.baseUrl,
      apiKey: decryptOptional(conn.apiKeyEnc),
      apiSecret: decryptOptional(conn.apiSecretEnc),
    });
    const result = await testMikroTikConnection(cfg);

    await prisma.apiConnection.update({
      where: { id: conn.id },
      data: { lastTestedAt: new Date(), lastTestStatus: result.message },
    });

    return sendOk(res, result);
  },
);

const querySchema = z.object({ command: z.string().min(1) });

networkRouter.post(
  '/network/mikrotik/:id/query',
  requireAuth,
  requireAnyPermission('network.read', 'network.manage', 'settings.write'),
  async (req, res) => {
    const id = String(req.params.id);
    const parsed = querySchema.safeParse(req.body);
    if (!parsed.success || !ALLOWED_MIKROTIK_COMMANDS.has(parsed.data.command)) {
      return sendError(res, 400, 'INVALID_COMMAND', 'Comando de consulta RouterOS no permitido.');
    }

    const conn = await prisma.apiConnection.findUnique({ where: { id } });
    if (!conn || !connMatchesTenant(conn, req.auth?.tenantId)) {
      return sendError(res, 404, 'NOT_FOUND', 'Equipo MikroTik no encontrado.');
    }

    const cfg = parseMikroTikConnection({
      name: conn.name,
      baseUrl: conn.baseUrl,
      apiKey: decryptOptional(conn.apiKeyEnc),
      apiSecret: decryptOptional(conn.apiSecretEnc),
    });
    const result = await queryMikroTikRows(cfg, [parsed.data.command], 9000);
    if (!result.success) {
      return sendError(res, 502, 'MIKROTIK_ERROR', result.error || 'Error consultando MikroTik.');
    }

    return sendOk(res, { command: parsed.data.command, count: result.rows.length, rows: result.rows });
  },
);

const pppoeActionSchema = z.object({ username: z.string().min(1, 'Usuario PPPoE requerido') });

networkRouter.post(
  '/network/mikrotik/:id/pppoe/suspend',
  requireAuth,
  requireAnyPermission('network.manage', 'settings.write'),
  async (req, res) => {
    const id = String(req.params.id);
    const parsed = pppoeActionSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Datos inválidos');
    }

    const conn = await prisma.apiConnection.findUnique({ where: { id } });
    if (!conn || !connMatchesTenant(conn, req.auth?.tenantId)) {
      return sendError(res, 404, 'NOT_FOUND', 'Equipo MikroTik no encontrado.');
    }

    const result = await suspendPppoeUser(
      parseMikroTikConnection({
        name: conn.name,
        baseUrl: conn.baseUrl,
        apiKey: decryptOptional(conn.apiKeyEnc),
        apiSecret: decryptOptional(conn.apiSecretEnc),
      }),
      parsed.data.username,
    );
    if (!result.success) {
      return sendError(res, 502, 'MIKROTIK_ERROR', result.message);
    }
    return sendOk(res, { message: result.message });
  },
);

networkRouter.post(
  '/network/mikrotik/:id/pppoe/reactivate',
  requireAuth,
  requireAnyPermission('network.manage', 'settings.write'),
  async (req, res) => {
    const id = String(req.params.id);
    const parsed = pppoeActionSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Datos inválidos');
    }

    const conn = await prisma.apiConnection.findUnique({ where: { id } });
    if (!conn || !connMatchesTenant(conn, req.auth?.tenantId)) {
      return sendError(res, 404, 'NOT_FOUND', 'Equipo MikroTik no encontrado.');
    }

    const result = await reactivatePppoeUser(
      parseMikroTikConnection({
        name: conn.name,
        baseUrl: conn.baseUrl,
        apiKey: decryptOptional(conn.apiKeyEnc),
        apiSecret: decryptOptional(conn.apiSecretEnc),
      }),
      parsed.data.username,
    );
    if (!result.success) {
      return sendError(res, 502, 'MIKROTIK_ERROR', result.message);
    }
    return sendOk(res, { message: result.message });
  },
);

networkRouter.post(
  '/network/smartolt/:id/test',
  requireAuth,
  requireAnyPermission('network.read', 'network.manage', 'settings.write'),
  async (req, res) => {
    const id = String(req.params.id);
    const conn = await prisma.apiConnection.findUnique({ where: { id } });
    if (!conn || !connMatchesTenant(conn, req.auth?.tenantId)) {
      return sendError(res, 404, 'NOT_FOUND', 'Conexión SmartOLT no encontrada.');
    }

    try {
      const result = await testSmartOltConnection(conn.baseUrl, decryptOptional(conn.apiKeyEnc));
      await prisma.apiConnection.update({
        where: { id: conn.id },
        data: { lastTestedAt: new Date(), lastTestStatus: result.message },
      });
      return sendOk(res, result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error conectando con SmartOLT.';
      await prisma.apiConnection.update({
        where: { id: conn.id },
        data: { lastTestedAt: new Date(), lastTestStatus: msg },
      });
      return sendError(res, 502, 'SMARTOLT_ERROR', msg);
    }
  },
);

networkRouter.get(
  '/network/smartolt/:id/olts',
  requireAuth,
  requireAnyPermission('network.read', 'network.manage', 'settings.write'),
  async (req, res) => {
    const id = String(req.params.id);
    const conn = await prisma.apiConnection.findUnique({ where: { id } });
    if (!conn || !connMatchesTenant(conn, req.auth?.tenantId)) {
      return sendError(res, 404, 'NOT_FOUND', 'Conexión SmartOLT no encontrada.');
    }

    try {
      const olts = await getSmartOltOlts(conn.baseUrl, decryptOptional(conn.apiKeyEnc));
      return sendOk(res, { count: olts.length, olts });
    } catch (err) {
      return sendError(res, 502, 'SMARTOLT_ERROR', err instanceof Error ? err.message : 'Error obteniendo OLTs.');
    }
  },
);

networkRouter.get(
  '/network/smartolt/:id/onus',
  requireAuth,
  requireAnyPermission('network.read', 'network.manage', 'settings.write'),
  async (req, res) => {
    const id = String(req.params.id);
    const conn = await prisma.apiConnection.findUnique({ where: { id } });
    if (!conn || !connMatchesTenant(conn, req.auth?.tenantId)) {
      return sendError(res, 404, 'NOT_FOUND', 'Conexión SmartOLT no encontrada.');
    }

    try {
      const data = await getSmartOltOnusOverview(conn.baseUrl, decryptOptional(conn.apiKeyEnc));
      return sendOk(res, data);
    } catch (err) {
      return sendError(res, 502, 'SMARTOLT_ERROR', err instanceof Error ? err.message : 'Error obteniendo ONUs.');
    }
  },
);

networkRouter.get(
  '/network/smartolt/:id/unconfigured',
  requireAuth,
  requireAnyPermission('network.read', 'network.manage', 'settings.write'),
  async (req, res) => {
    const id = String(req.params.id);
    const conn = await prisma.apiConnection.findUnique({ where: { id } });
    if (!conn || !connMatchesTenant(conn, req.auth?.tenantId)) {
      return sendError(res, 404, 'NOT_FOUND', 'Conexión SmartOLT no encontrada.');
    }

    try {
      const onus = await getSmartOltUnconfigured(conn.baseUrl, decryptOptional(conn.apiKeyEnc));
      return sendOk(res, { count: onus.length, onus });
    } catch (err) {
      return sendError(
        res,
        502,
        'SMARTOLT_ERROR',
        err instanceof Error ? err.message : 'Error obteniendo ONUs sin autorizar.',
      );
    }
  },
);

networkRouter.get(
  '/network/smartolt/:id/meta',
  requireAuth,
  requireAnyPermission('network.read', 'network.manage', 'settings.write'),
  async (req, res) => {
    const id = String(req.params.id);
    const conn = await prisma.apiConnection.findUnique({ where: { id } });
    if (!conn || !connMatchesTenant(conn, req.auth?.tenantId)) {
      return sendError(res, 404, 'NOT_FOUND', 'Conexión SmartOLT no encontrada.');
    }
    const key = decryptOptional(conn.apiKeyEnc);
    const [olts, zones, speedProfiles] = await Promise.all([
      getSmartOltOlts(conn.baseUrl, key).catch(() => []),
      getSmartOltZones(conn.baseUrl, key),
      getSmartOltSpeedProfiles(conn.baseUrl, key),
    ]);
    return sendOk(res, { olts, zones, speedProfiles });
  },
);

networkRouter.get(
  '/network/smartolt/:id/onu/:externalId',
  requireAuth,
  requireAnyPermission('network.read', 'network.manage', 'settings.write'),
  async (req, res) => {
    const id = String(req.params.id);
    const externalId = String(req.params.externalId);
    const conn = await prisma.apiConnection.findUnique({ where: { id } });
    if (!conn || !connMatchesTenant(conn, req.auth?.tenantId)) {
      return sendError(res, 404, 'NOT_FOUND', 'Conexión SmartOLT no encontrada.');
    }
    try {
      const data = await getSmartOltOnuDetails(conn.baseUrl, decryptOptional(conn.apiKeyEnc), externalId);
      return sendOk(res, data);
    } catch (err) {
      return sendError(res, 502, 'SMARTOLT_ERROR', err instanceof Error ? err.message : 'Error consultando ONU.');
    }
  },
);

const onuActionSchema = z.object({
  action: z.enum(['reboot', 'resync', 'disable', 'enable', 'delete']),
  label: z.string().optional(),
});

networkRouter.post(
  '/network/smartolt/:id/onu/:externalId/action',
  requireAuth,
  requireAnyPermission('network.manage', 'settings.write'),
  async (req, res) => {
    const id = String(req.params.id);
    const externalId = String(req.params.externalId);
    const parsed = onuActionSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Acción de ONU inválida.');
    }
    const conn = await prisma.apiConnection.findUnique({ where: { id } });
    if (!conn || !connMatchesTenant(conn, req.auth?.tenantId)) {
      return sendError(res, 404, 'NOT_FOUND', 'Conexión SmartOLT no encontrada.');
    }
    try {
      const result = await performSmartOltOnuAction(
        conn.baseUrl,
        decryptOptional(conn.apiKeyEnc),
        externalId,
        parsed.data.action as SmartOltOnuAction,
      );
      emitNetworkEvent({
        tenantId: req.auth?.tenantId ?? null,
        source: 'smartolt',
        type: `onu.${parsed.data.action}`,
        severity: parsed.data.action === 'delete' || parsed.data.action === 'disable' ? 'warning' : 'info',
        title: `Acción ONU: ${parsed.data.action.toUpperCase()}`,
        details: `${parsed.data.label || externalId} ejecutado en ${conn.name}.`,
      });
      return sendOk(res, { ok: true, action: parsed.data.action, result });
    } catch (err) {
      return sendError(res, 502, 'SMARTOLT_ERROR', err instanceof Error ? err.message : 'Error ejecutando acción en ONU.');
    }
  },
);

const authorizeSchema = z.object({
  oltId: z.string().min(1),
  ponType: z.string().default('gpon'),
  board: z.string().min(1),
  port: z.string().min(1),
  sn: z.string().min(4),
  onuType: z.string().min(1),
  onuMode: z.enum(['Bridging', 'Routing']).default('Routing'),
  vlan: z.string().min(1),
  zone: z.string().min(1),
  name: z.string().min(2),
  downloadSpeedProfileName: z.string().optional(),
  uploadSpeedProfileName: z.string().optional(),
  addressOrComment: z.string().optional(),
});

networkRouter.post(
  '/network/smartolt/:id/onu/authorize',
  requireAuth,
  requireAnyPermission('network.manage', 'settings.write'),
  async (req, res) => {
    const id = String(req.params.id);
    const parsed = authorizeSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Completa todos los campos requeridos para autorizar la ONU.');
    }
    const conn = await prisma.apiConnection.findUnique({ where: { id } });
    if (!conn || !connMatchesTenant(conn, req.auth?.tenantId)) {
      return sendError(res, 404, 'NOT_FOUND', 'Conexión SmartOLT no encontrada.');
    }
    try {
      const result = await authorizeSmartOltOnu(conn.baseUrl, decryptOptional(conn.apiKeyEnc), parsed.data);
      emitNetworkEvent({
        tenantId: req.auth?.tenantId ?? null,
        source: 'smartolt',
        type: 'onu.authorized',
        severity: 'success',
        title: 'ONU autorizada',
        details: `${parsed.data.sn} (${parsed.data.name}) autorizada en ${conn.name}.`,
      });
      return sendOk(res, { ok: true, result });
    } catch (err) {
      return sendError(res, 502, 'SMARTOLT_ERROR', err instanceof Error ? err.message : 'Error autorizando ONU.');
    }
  },
);

networkRouter.post(
  '/network/smartolt/:id/sync-customers',
  requireAuth,
  requireAnyPermission('network.manage', 'customers.write'),
  async (req, res) => {
    const id = String(req.params.id);
    const tenantId = req.auth?.tenantId ?? null;
    const conn = await prisma.apiConnection.findUnique({ where: { id } });
    if (!conn || !connMatchesTenant(conn, tenantId)) {
      return sendError(res, 404, 'NOT_FOUND', 'Conexión SmartOLT no encontrada.');
    }
    try {
      const overview = await getSmartOltOnusOverview(conn.baseUrl, decryptOptional(conn.apiKeyEnc));
      const existingCustomers = await prisma.customer.findMany({
        where: tenantId ? { tenantId } : {},
        select: { id: true, documentNumber: true, fullName: true },
      });
      const byDni = new Map<string, string>();
      for (const c of existingCustomers) {
        if (c.documentNumber) byDni.set(c.documentNumber.trim(), c.id);
      }

      let created = 0;
      let existing = 0;
      let skipped = 0;

      for (const onu of overview.onus) {
        const parsed = parseSmartOltNameAndDni(onu.name);
        if (!parsed.dni) {
          skipped += 1;
          continue;
        }
        if (byDni.has(parsed.dni)) {
          existing += 1;
          continue;
        }
        const docType = parsed.dni.length === 11 ? 'RUC' : 'DNI';
        const code = `CLI-${parsed.dni}`;
        const customer = await prisma.customer.create({
          data: {
            tenantId,
            code,
            type: docType === 'RUC' ? 'BUSINESS' : 'RESIDENTIAL',
            fullName: parsed.fullName,
            documentType: docType,
            documentNumber: parsed.dni,
            zone: onu.zone || null,
            status: 'ACTIVE',
            notes: `Importado desde SmartOLT (${onu.sn} · PON ${onu.board}/${onu.port})`,
          },
          select: { id: true },
        });
        await saveCustomerNetworkFields(customer.id, {
          smartoltConnectionId: conn.id,
          onuSerial: onu.sn || null,
        });
        byDni.set(parsed.dni, customer.id);
        created += 1;
      }

      return sendOk(res, { total: overview.onus.length, created, existing, skipped });
    } catch (err) {
      return sendError(res, 502, 'SMARTOLT_ERROR', err instanceof Error ? err.message : 'Error sincronizando clientes.');
    }
  },
);

networkRouter.delete(
  '/network/smartolt/:id',
  requireAuth,
  requireAnyPermission('network.manage', 'settings.write'),
  async (req, res) => {
    const id = String(req.params.id);
    const tenantId = req.auth?.tenantId ?? null;
    const conn = await prisma.apiConnection.findUnique({ where: { id } });
    if (!conn || !connMatchesTenant(conn, tenantId)) {
      return sendError(res, 404, 'NOT_FOUND', 'Conexión SmartOLT no encontrada.');
    }
    const deletedSyncedCustomers = await deleteSmartOltSyncedCustomers(conn, tenantId);
    await prisma.apiConnection.delete({ where: { id: conn.id } });

    await recordAudit({
      userId: req.auth!.sub,
      tenantId,
      action: 'network.smartolt.disconnect',
      entity: 'ApiConnection',
      metadata: {
        connectionId: conn.id,
        name: conn.name,
        deletedSyncedCustomers,
      },
      ipAddress: req.ip,
    });

    return sendOk(res, { deleted: true, deletedSyncedCustomers });
  },
);

networkRouter.post(
  '/network/smartolt/:id/assign-tenant',
  requireAuth,
  requireAnyPermission('network.manage', 'settings.write'),
  async (req, res) => {
    const id = String(req.params.id);
    const tenantId = req.auth?.tenantId ?? null;
    if (!tenantId) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'No hay tenant activo seleccionado.');
    }
    const conn = await prisma.apiConnection.findUnique({ where: { id } });
    if (!conn || !connMatchesTenant(conn, tenantId)) {
      return sendError(res, 404, 'NOT_FOUND', 'Conexión SmartOLT no encontrada.');
    }
    const prevExtra = ((conn.extraConfig ?? {}) as Record<string, unknown>);
    await prisma.apiConnection.update({
      where: { id: conn.id },
      data: {
        extraConfig: { ...prevExtra, networkKind: 'smartolt', tenantId } as object,
      },
    });
    return sendOk(res, { ok: true, tenantId });
  },
);

networkRouter.get(
  '/network/customers/:customerId/diagnostics',
  requireAuth,
  requireAnyPermission('messages.read', 'customers.read', 'network.read', 'network.manage', 'settings.read'),
  async (req, res) => {
    const customerId = String(req.params.customerId || '').trim();
    const activeTenantId = req.auth?.tenantId ?? null;

    const customer = await prisma.customer.findFirst({
      where: {
        id: customerId,
        ...(activeTenantId ? { tenantId: activeTenantId } : {}),
      },
      select: {
        id: true,
        fullName: true,
        documentNumber: true,
        status: true,
        notes: true,
        installations: {
          orderBy: { installedAt: 'desc' },
          take: 1,
          select: { routerSerial: true, vlanOrPppoe: true, opticalPowerDbm: true },
        },
      },
    });

    if (!customer) {
      return sendError(res, 404, 'NOT_FOUND', 'Cliente no encontrado.');
    }

    const net = await getCustomerNetworkFields(customer.id);
    const latestInst = customer.installations[0] ?? null;
    const pppoeUsername = net.pppoeUsername || latestInst?.vlanOrPppoe?.trim() || null;
    const onuSerial =
      net.onuSerial ||
      latestInst?.routerSerial?.trim() ||
      extractOnuSerialFromNotes(customer.notes) ||
      null;
    const source: 'customer' | 'installation' | 'none' =
      net.pppoeUsername || net.onuSerial
        ? 'customer'
        : pppoeUsername || onuSerial
          ? 'installation'
          : 'none';

    const allConns = await prisma.apiConnection.findMany({
      where: { isEnabled: true },
      orderBy: { createdAt: 'desc' },
    });
    const tenantConns = allConns.filter((c) => connMatchesTenant(c, activeTenantId));
    const mkConns = tenantConns.filter(isMikroTikConn);
    const oltConns = tenantConns.filter(isSmartOltConn);

    const mkConn =
      (net.mikrotikConnectionId ? mkConns.find((c) => c.id === net.mikrotikConnectionId) : null) ??
      mkConns[0] ??
      null;
    const oltConn =
      (net.smartoltConnectionId ? oltConns.find((c) => c.id === net.smartoltConnectionId) : null) ??
      oltConns[0] ??
      null;

    const [mkResult, oltResult] = await Promise.all([
      (async () => {
        if (!mkConn || !pppoeUsername) {
          return {
            configured: Boolean(mkConn && pppoeUsername),
            deviceName: mkConn?.name ?? null,
            pppoeUsername,
            online: null as boolean | null,
            disabled: null as boolean | null,
            ipAddress: null as string | null,
            uptime: null as string | null,
            profile: null as string | null,
            callerId: null as string | null,
            error: !mkConn
              ? 'No hay equipo MikroTik habilitado en Red.'
              : 'Cliente sin usuario PPPoE registrado.',
          };
        }
        try {
          const cfg = parseMikroTikConnection({
            name: mkConn.name,
            baseUrl: mkConn.baseUrl,
            apiKey: decryptOptional(mkConn.apiKeyEnc),
            apiSecret: decryptOptional(mkConn.apiSecretEnc),
          });
          const [activeRes, secretRes] = await Promise.all([
            queryMikroTikRows(cfg, ['/ppp/active/print'], 8000),
            queryMikroTikRows(cfg, ['/ppp/secret/print'], 8000),
          ]);
          if (!activeRes.success && !secretRes.success) {
            return {
              configured: true,
              deviceName: mkConn.name,
              pppoeUsername,
              online: null,
              disabled: null,
              ipAddress: null,
              uptime: null,
              profile: null,
              callerId: null,
              error: activeRes.error || secretRes.error || 'No se pudo consultar MikroTik.',
            };
          }
          const target = pppoeUsername.trim().toLowerCase();
          const activeRow = activeRes.rows.find((r) => (r.name || '').trim().toLowerCase() === target);
          const secretRow = secretRes.rows.find((r) => (r.name || '').trim().toLowerCase() === target);
          const disabled = secretRow ? secretRow.disabled === 'true' : null;
          return {
            configured: true,
            deviceName: mkConn.name,
            pppoeUsername,
            online: Boolean(activeRow),
            disabled,
            ipAddress: activeRow?.address || secretRow?.['remote-address'] || null,
            uptime: activeRow?.uptime || null,
            profile: secretRow?.profile || null,
            callerId: activeRow?.['caller-id'] || secretRow?.['caller-id'] || null,
            error: !activeRow && !secretRow ? `Usuario PPPoE "${pppoeUsername}" no encontrado en ${mkConn.name}.` : null,
          };
        } catch (err) {
          return {
            configured: true,
            deviceName: mkConn.name,
            pppoeUsername,
            online: null,
            disabled: null,
            ipAddress: null,
            uptime: null,
            profile: null,
            callerId: null,
            error: err instanceof Error ? err.message : 'Error consultando MikroTik.',
          };
        }
      })(),
      (async () => {
        if (!oltConn || (!onuSerial && !customer.documentNumber)) {
          return {
            configured: Boolean(oltConn && onuSerial),
            deviceName: oltConn?.name ?? null,
            onuSerial,
            status: null as string | null,
            rxDbm: latestInst?.opticalPowerDbm ?? null,
            txDbm: null as string | null,
            signalQuality: 'unknown' as 'optimal' | 'warning' | 'critical' | 'unknown',
            signalLabel: null as string | null,
            oltName: null as string | null,
            ponPort: null as string | null,
            error: !oltConn
              ? 'No hay SmartOLT habilitado en Red.'
              : 'Cliente sin Serial de ONU registrado.',
          };
        }
        try {
          const apiKey = decryptOptional(oltConn.apiKeyEnc);
          const overview = await getSmartOltOnusOverview(oltConn.baseUrl, apiKey);
          const cleanSn = (onuSerial || '').trim().toLowerCase();
          const cleanDni = (customer.documentNumber || '').trim();
          const matched = overview.onus.find((o: any) => {
            if (cleanSn) {
              const sn = String(o.sn || '').trim().toLowerCase();
              const ext = String(o.externalId || o.unique_external_id || '').trim().toLowerCase();
              if (sn === cleanSn || ext === cleanSn || (cleanSn.length >= 6 && sn.includes(cleanSn))) {
                return true;
              }
            }
            if (cleanDni && String(o.name || '').includes(cleanDni)) {
              return true;
            }
            return false;
          });

          if (!matched) {
            return {
              configured: true,
              deviceName: oltConn.name,
              onuSerial,
              status: null,
              rxDbm: null,
              txDbm: null,
              signalQuality: 'unknown' as const,
              signalLabel: null,
              oltName: null,
              ponPort: null,
              error: onuSerial
                ? `ONU "${onuSerial}" no encontrada en ${oltConn.name}.`
                : `No se encontró una ONU asociada al cliente en ${oltConn.name}.`,
            };
          }

          return {
            configured: true,
            deviceName: oltConn.name,
            onuSerial: matched.sn || onuSerial,
            status: matched.status || null,
            rxDbm: matched.rxPower || null,
            txDbm: null,
            signalQuality: (matched.signalQuality || 'unknown') as
              | 'optimal'
              | 'warning'
              | 'critical'
              | 'unknown',
            signalLabel: matched.signalLabel || null,
            oltName: matched.oltName || null,
            ponPort: matched.board && matched.port ? `${matched.board}/${matched.port}` : null,
            error: null,
          };
        } catch (err) {
          return {
            configured: true,
            deviceName: oltConn.name,
            onuSerial,
            status: null,
            rxDbm: null,
            txDbm: null,
            signalQuality: 'unknown' as const,
            signalLabel: null,
            oltName: null,
            ponPort: null,
            error: err instanceof Error ? err.message : 'Error consultando SmartOLT.',
          };
        }
      })(),
    ]);

    const oltStatusLow = String(oltResult.status || '').toLowerCase();
    let verdict: {
      code:
        | 'HEALTHY'
        | 'POWER_FAIL'
        | 'FIBER_LOS'
        | 'LOW_SIGNAL'
        | 'SUSPENDED'
        | 'PPPOE_OFFLINE'
        | 'NOT_CONFIGURED'
        | 'UNREACHABLE';
      severity: 'success' | 'warning' | 'danger' | 'neutral';
      title: string;
      detail: string;
    };

    if (!mkResult.configured && !oltResult.configured) {
      verdict = {
        code: 'NOT_CONFIGURED',
        severity: 'neutral',
        title: 'Sin datos de red vinculados',
        detail:
          'Registra el Usuario PPPoE o Serial ONU del cliente en el módulo Clientes (o en su Acta) para diagnosticarlo en vivo.',
      };
    } else if (oltStatusLow.includes('power') || oltStatusLow.includes('dying')) {
      verdict = {
        code: 'POWER_FAIL',
        severity: 'warning',
        title: 'Router del cliente sin energía (Power Fail)',
        detail: 'La ONU reporta pérdida de corriente eléctrica. Pide al cliente verificar el enchufe o adaptador.',
      };
    } else if (oltStatusLow.includes('los') || oltStatusLow.includes('offline')) {
      verdict = {
        code: 'FIBER_LOS',
        severity: 'danger',
        title: 'Posible corte de fibra óptica (LOS)',
        detail: 'La ONU no tiene señal óptica en la OLT. Revisa patchcord o deriva visita técnica.',
      };
    } else if (mkResult.disabled === true || customer.status === 'SUSPENDED') {
      verdict = {
        code: 'SUSPENDED',
        severity: 'warning',
        title: 'Servicio suspendido en MikroTik',
        detail: 'El usuario PPPoE está deshabilitado (corte administrativo o falta de pago).',
      };
    } else if (mkResult.online === false) {
      verdict = {
        code: 'PPPOE_OFFLINE',
        severity: 'danger',
        title: 'Sesión PPPoE desconectada',
        detail: 'El cliente no tiene sesión PPPoE activa en el MikroTik. Verifica credenciales o reinicia el router.',
      };
    } else if (oltResult.signalQuality === 'critical') {
      verdict = {
        code: 'LOW_SIGNAL',
        severity: 'warning',
        title: `Señal óptica atenuada (${oltResult.rxDbm ?? 'crítica'})`,
        detail: 'La ONU está en línea pero con atenuación alta; puede presentar lentitud o microcortes.',
      };
    } else if (oltStatusLow.includes('online') || mkResult.online === true) {
      verdict = {
        code: 'HEALTHY',
        severity: 'success',
        title: 'Conexión en línea y estable',
        detail: 'No se detectan cortes en OLT/MikroTik. Si reporta lentitud, revisa Wi-Fi interno o consumo.',
      };
    } else {
      verdict = {
        code: 'UNREACHABLE',
        severity: 'warning',
        title: 'No se pudo completar el diagnóstico',
        detail: oltResult.error || mkResult.error || 'Verifica la conexión con SmartOLT y MikroTik en Red.',
      };
    }

    return sendOk(res, {
      customerId: customer.id,
      checkedAt: new Date().toISOString(),
      source,
      verdict,
      olt: oltResult,
      mikrotik: mkResult,
    });
  },
);

// One-click provisioning (preview or apply) to MikroTik
networkRouter.post(
  '/network/customers/:id/provision',
  requireAuth,
  requireAnyPermission('network.manage', 'settings.write'),
  async (req, res) => {
    const customerId = String(req.params.id);
    const mode = req.body?.mode === 'apply' ? 'apply' : 'preview';
    const tenantId = req.auth?.tenantId ?? null;

    const customer = await prisma.customer.findFirst({
      where: { id: customerId, ...(tenantId ? { tenantId } : {}) },
      include: { service: true },
    });
    if (!customer) return sendError(res, 404, 'NOT_FOUND', 'Cliente no encontrado.');

    const net = await getCustomerNetworkFields(customer.id, true);
    if (!net.mikrotikConnectionId) {
      return sendError(res, 400, 'NO_ROUTER', 'Asigna primero un router MikroTik al cliente.');
    }

    const conn = await prisma.apiConnection.findUnique({ where: { id: net.mikrotikConnectionId } });
    if (!conn || !connMatchesTenant(conn, tenantId)) {
      return sendError(res, 404, 'NOT_FOUND', 'Router MikroTik no encontrado.');
    }

    const subnet = net.subnetId
      ? await prisma.networkSubnet.findUnique({
          where: { id: net.subnetId },
          include: { interface: true, vlan: true },
        })
      : null;

    const accessType = net.networkAccessType || subnet?.accessType || 'PPPOE';
    const svc = customer.service;
    const profileName =
      svc?.mikrotikProfileName?.trim() ||
      (svc ? svc.name.replace(/[^a-zA-Z0-9_-]/g, '_').toUpperCase().slice(0, 48) : null);

    const upKbps = svc?.uploadKbps ?? (svc?.uploadMbps ? svc.uploadMbps * 1000 : null);
    const downKbps = svc?.downloadKbps ?? (svc?.downloadMbps ? svc.downloadMbps * 1000 : null);
    const rateLimit = buildMikroTikRateLimit({
      uploadKbps: upKbps,
      downloadKbps: downKbps,
      burstLimitUpKbps: svc?.burstLimitUpKbps,
      burstLimitDownKbps: svc?.burstLimitDownKbps,
      burstThresholdUpKbps: svc?.burstThresholdUpKbps,
      burstThresholdDownKbps: svc?.burstThresholdDownKbps,
      burstTimeUpSec: svc?.burstTimeUpSec,
      burstTimeDownSec: svc?.burstTimeDownSec,
    });
    const maxLimit = `${formatSpeedLimitKbps(upKbps) || '0'}/${formatSpeedLimitKbps(downKbps) || '0'}`;
    const pppPass = decryptCustomerSecret(net.pppoePasswordEnc);
    const comment = `FASTLINE ${customer.code || ''} · ${customer.fullName}`.trim();

    const commandsPreview: string[] = [];
    if (accessType === 'PPPOE') {
      if (!net.pppoeUsername) {
        return sendError(res, 400, 'NO_PPPOE_USER', 'Falta el usuario PPPoE del cliente.');
      }
      commandsPreview.push(
        `/ppp/secret add/set name="${net.pppoeUsername}" service=pppoe` +
          (pppPass ? ' password="***"' : '') +
          (net.ipAddress ? ` remote-address=${net.ipAddress}` : '') +
          (profileName ? ` profile="${profileName}"` : '') +
          ` disabled=${customer.status === 'SUSPENDED' ? 'yes' : 'no'} comment="${comment}"`,
      );
    } else {
      if (net.ipAddress && net.macAddress && (subnet?.vlan?.name || subnet?.interface?.name)) {
        commandsPreview.push(
          `/ip/arp add/set address=${net.ipAddress} mac-address=${net.macAddress} interface="${subnet?.vlan?.name || subnet?.interface?.name}" comment="${comment}"`,
        );
      }
      if (net.ipAddress && (upKbps || downKbps)) {
        commandsPreview.push(
          `/queue/simple add/set name="${customer.code || customer.id}" target=${net.ipAddress}/32 max-limit=${maxLimit} comment="${comment}"`,
        );
      }
    }

    if (mode === 'preview') {
      return sendOk(res, {
        mode: 'preview',
        routerName: conn.name,
        accessType,
        ipAddress: net.ipAddress,
        commands: commandsPreview,
        rateLimit,
      });
    }

    const cfg = parseMikroTikConnection({
      name: conn.name,
      baseUrl: conn.baseUrl,
      apiKey: decryptOptional(conn.apiKeyEnc),
      apiSecret: decryptOptional(conn.apiSecretEnc),
    });

    const results: Array<{ step: string; success: boolean; message: string }> = [];
    if (accessType === 'PPPOE') {
      const r = await upsertMikroTikPppoeSecret(cfg, {
        username: net.pppoeUsername!,
        password: pppPass,
        remoteAddress: net.ipAddress,
        profile: profileName,
        comment,
        disabled: customer.status === 'SUSPENDED',
      });
      results.push({ step: 'ppp_secret', success: r.success, message: r.message });
    } else {
      const ifaceName = subnet?.vlan?.name || subnet?.interface?.name || null;
      if (net.ipAddress && net.macAddress && ifaceName) {
        const rArp = await upsertMikroTikArpEntry(cfg, {
          address: net.ipAddress,
          macAddress: net.macAddress,
          interfaceName: ifaceName,
          comment,
        });
        results.push({ step: 'ip_arp', success: rArp.success, message: rArp.message });
      }
      if (net.ipAddress && (upKbps || downKbps)) {
        const rQ = await upsertMikroTikSimpleQueue(cfg, {
          name: `${customer.code || customer.id}_${customer.fullName}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48),
          target: net.ipAddress,
          maxLimit,
          burstLimit:
            svc?.burstLimitUpKbps || svc?.burstLimitDownKbps
              ? `${formatSpeedLimitKbps(svc?.burstLimitUpKbps ?? upKbps) || '0'}/${formatSpeedLimitKbps(svc?.burstLimitDownKbps ?? downKbps) || '0'}`
              : null,
          burstThreshold:
            svc?.burstThresholdUpKbps || svc?.burstThresholdDownKbps
              ? `${formatSpeedLimitKbps(svc?.burstThresholdUpKbps ?? upKbps) || '0'}/${formatSpeedLimitKbps(svc?.burstThresholdDownKbps ?? downKbps) || '0'}`
              : null,
          burstTime:
            svc?.burstTimeUpSec || svc?.burstTimeDownSec
              ? `${svc?.burstTimeUpSec || 8}s/${svc?.burstTimeDownSec || 8}s`
              : null,
          comment,
        });
        results.push({ step: 'simple_queue', success: rQ.success, message: rQ.message });
      }
    }

    const allOk = results.length > 0 && results.every((r) => r.success);
    if (allOk && net.subnetId && net.ipAddress) {
      await prisma.networkHost.updateMany({
        where: { subnetId: net.subnetId, ipAddress: net.ipAddress, customerId: customer.id },
        data: { syncedWithRouter: true },
      });
    }

    if (!allOk) {
      return sendError(
        res,
        502,
        'PROVISION_ERROR',
        results.find((r) => !r.success)?.message || 'No se pudo aprovisionar el cliente en MikroTik.',
        { results },
      );
    }

    return sendOk(res, {
      mode: 'apply',
      routerName: conn.name,
      accessType,
      results,
      commands: commandsPreview,
    });
  },
);
