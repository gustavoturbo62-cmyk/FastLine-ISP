import { Router } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { NETWORK_ACCESS_TYPES, NETWORK_HOST_STATUSES } from '@fastline/shared';
import { prisma } from '../lib/prisma.js';
import { decryptSecret } from '../lib/crypto.js';
import { requireAuth, requireAnyPermission } from '../middlewares/auth.js';
import { sendError, sendOk } from '../lib/response.js';
import {
  calculateSubnetInfo,
  expandIpRange,
  generateSubnetHosts,
  intToIpv4,
  ipv4ToInt,
  isValidIpv4,
  subnetsOverlap,
} from '../lib/ipam.js';
import {
  createMikroTikVlan,
  parseMikroTikConnection,
  queryMikroTikRows,
  syncRouterSubnetsUsage,
  type RouterIpUsageEntry,
} from '../lib/mikrotik.js';

export const ipamRouter = Router();

function decryptOptional(enc?: string | null): string {
  if (!enc) return '';
  try {
    return decryptSecret(enc);
  } catch {
    return '';
  }
}

function connMatchesTenant(
  c: { extraConfig?: unknown },
  tenantId: string | null | undefined,
): boolean {
  if (!tenantId) return true;
  const extra = (c.extraConfig ?? null) as Record<string, unknown> | null;
  const connTenantId =
    typeof extra?.tenantId === 'string' && extra.tenantId.trim() ? extra.tenantId.trim() : null;
  if (connTenantId) return connTenantId === tenantId;
  return true;
}

function serializeHost(h: {
  id: string;
  subnetId: string;
  ipAddress: string;
  ipInt: bigint;
  status: string;
  customerId: string | null;
  customer?: { id: string; fullName: string; code: string | null; status: string } | null;
  macAddress: string | null;
  pppoeUsername: string | null;
  label: string | null;
  excludeReason: string | null;
  isNetworkOrBroadcast: boolean;
  syncedWithRouter: boolean;
}) {
  return {
    id: h.id,
    subnetId: h.subnetId,
    ipAddress: h.ipAddress,
    ipInt: Number(h.ipInt),
    status: h.status,
    customerId: h.customerId,
    customer: h.customer ?? null,
    macAddress: h.macAddress,
    pppoeUsername: h.pppoeUsername,
    label: h.label,
    excludeReason: h.excludeReason,
    isNetworkOrBroadcast: h.isNetworkOrBroadcast,
    syncedWithRouter: h.syncedWithRouter,
  };
}

async function getAuthorizedRouter(routerId: string, tenantId: string | null | undefined) {
  const conn = await prisma.apiConnection.findUnique({ where: { id: routerId } });
  if (!conn || !connMatchesTenant(conn, tenantId)) return null;
  return conn;
}

function toMikroTikCfg(conn: {
  name: string;
  baseUrl: string;
  apiKeyEnc: string | null;
  apiSecretEnc: string | null;
}) {
  return parseMikroTikConnection({
    name: conn.name,
    baseUrl: conn.baseUrl,
    apiKey: decryptOptional(conn.apiKeyEnc),
    apiSecret: decryptOptional(conn.apiSecretEnc),
  });
}

function tenantWhere(tenantId: string | null | undefined) {
  return tenantId ? { tenantId } : {};
}

// =========================================================
// INTERFACES & VLANS
// =========================================================

ipamRouter.get(
  '/network/routers/:routerId/interfaces',
  requireAuth,
  requireAnyPermission('network.read', 'network.manage', 'settings.read'),
  async (req, res) => {
    const routerId = String(req.params.routerId);
    const conn = await getAuthorizedRouter(routerId, req.auth?.tenantId);
    if (!conn) return sendError(res, 404, 'NOT_FOUND', 'Router MikroTik no encontrado.');

    const items = await prisma.networkInterface.findMany({
      where: { routerConnectionId: routerId, ...tenantWhere(req.auth?.tenantId) },
      include: {
        vlans: { orderBy: { vlanId: 'asc' } },
        _count: { select: { subnets: true } },
      },
      orderBy: [{ isWan: 'desc' }, { name: 'asc' }],
    });
    return sendOk(res, { interfaces: items });
  },
);

const createInterfaceSchema = z.object({
  name: z.string().trim().min(1, 'El nombre de la interfaz es obligatorio.').max(80),
  type: z.string().trim().min(1).max(32).default('ether'),
  isWan: z.boolean().optional().default(false),
  comment: z.string().trim().max(240).nullable().optional(),
});

ipamRouter.post(
  '/network/routers/:routerId/interfaces',
  requireAuth,
  requireAnyPermission('network.manage', 'settings.write'),
  async (req, res) => {
    const routerId = String(req.params.routerId);
    const conn = await getAuthorizedRouter(routerId, req.auth?.tenantId);
    if (!conn) return sendError(res, 404, 'NOT_FOUND', 'Router MikroTik no encontrado.');

    const parsed = createInterfaceSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Datos inválidos.');
    }

    try {
      const created = await prisma.networkInterface.create({
        data: {
          tenantId: req.auth?.tenantId ?? null,
          routerConnectionId: routerId,
          name: parsed.data.name,
          type: parsed.data.type,
          isWan: parsed.data.isWan,
          comment: parsed.data.comment ?? null,
        },
        include: { vlans: true, _count: { select: { subnets: true } } },
      });
      return sendOk(res, created, undefined, 201);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        return sendError(res, 409, 'DUPLICATE', `La interfaz "${parsed.data.name}" ya está registrada.`);
      }
      throw err;
    }
  },
);

const updateInterfaceSchema = z.object({
  type: z.string().trim().min(1).max(32).optional(),
  isWan: z.boolean().optional(),
  comment: z.string().trim().max(240).nullable().optional(),
});

ipamRouter.patch(
  '/network/interfaces/:id',
  requireAuth,
  requireAnyPermission('network.manage', 'settings.write'),
  async (req, res) => {
    const id = String(req.params.id);
    const parsed = updateInterfaceSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Datos inválidos.');
    }
    const existing = await prisma.networkInterface.findFirst({
      where: { id, ...tenantWhere(req.auth?.tenantId) },
    });
    if (!existing) return sendError(res, 404, 'NOT_FOUND', 'Interfaz no encontrada.');

    const updated = await prisma.networkInterface.update({
      where: { id: existing.id },
      data: {
        ...(parsed.data.type !== undefined ? { type: parsed.data.type } : {}),
        ...(parsed.data.isWan !== undefined ? { isWan: parsed.data.isWan } : {}),
        ...(parsed.data.comment !== undefined ? { comment: parsed.data.comment } : {}),
      },
      include: { vlans: { orderBy: { vlanId: 'asc' } }, _count: { select: { subnets: true } } },
    });
    return sendOk(res, updated);
  },
);

ipamRouter.delete(
  '/network/interfaces/:id',
  requireAuth,
  requireAnyPermission('network.manage', 'settings.write'),
  async (req, res) => {
    const id = String(req.params.id);
    const existing = await prisma.networkInterface.findFirst({
      where: { id, ...tenantWhere(req.auth?.tenantId) },
    });
    if (!existing) return sendError(res, 404, 'NOT_FOUND', 'Interfaz no encontrada.');
    await prisma.networkInterface.delete({ where: { id: existing.id } });
    return sendOk(res, { deleted: true });
  },
);

ipamRouter.post(
  '/network/routers/:routerId/interfaces/import',
  requireAuth,
  requireAnyPermission('network.manage', 'settings.write'),
  async (req, res) => {
    const routerId = String(req.params.routerId);
    const conn = await getAuthorizedRouter(routerId, req.auth?.tenantId);
    if (!conn) return sendError(res, 404, 'NOT_FOUND', 'Router MikroTik no encontrado.');

    const cfg = toMikroTikCfg(conn);
    const [ifRes, vlanRes] = await Promise.all([
      queryMikroTikRows(cfg, ['/interface/print'], 9000),
      queryMikroTikRows(cfg, ['/interface/vlan/print'], 9000),
    ]);

    if (!ifRes.success) {
      return sendError(res, 502, 'MIKROTIK_ERROR', ifRes.error || 'No se pudieron leer las interfaces del MikroTik.');
    }

    const tenantId = req.auth?.tenantId ?? null;
    let importedIfaces = 0;
    let importedVlans = 0;
    const ifaceIdByName = new Map<string, string>();

    for (const row of ifRes.rows) {
      const name = (row.name || '').trim();
      if (!name) continue;
      const type = (row.type || 'other').trim().toLowerCase();
      if (type === 'pppoe-in' || type === 'pppoe-out') continue;

      const saved = await prisma.networkInterface.upsert({
        where: { routerConnectionId_name: { routerConnectionId: routerId, name } },
        create: {
          tenantId,
          routerConnectionId: routerId,
          name,
          type,
          comment: row.comment || null,
          syncedFromRouter: true,
        },
        update: {
          type,
          ...(row.comment ? { comment: row.comment } : {}),
          syncedFromRouter: true,
        },
      });
      ifaceIdByName.set(name, saved.id);
      importedIfaces++;
    }

    if (vlanRes.success) {
      for (const vr of vlanRes.rows) {
        const vName = (vr.name || '').trim();
        const parentName = (vr.interface || '').trim();
        const vlanId = Number(vr['vlan-id'] || 0);
        if (!vName || !parentName || !Number.isInteger(vlanId) || vlanId < 1 || vlanId > 4094) continue;
        const parentId = ifaceIdByName.get(parentName);
        if (!parentId) continue;

        await prisma.networkVlan.upsert({
          where: {
            routerConnectionId_interfaceId_vlanId: {
              routerConnectionId: routerId,
              interfaceId: parentId,
              vlanId,
            },
          },
          create: {
            tenantId,
            routerConnectionId: routerId,
            interfaceId: parentId,
            vlanId,
            name: vName,
            comment: vr.comment || null,
            syncedFromRouter: true,
          },
          update: {
            name: vName,
            ...(vr.comment ? { comment: vr.comment } : {}),
            syncedFromRouter: true,
          },
        });
        importedVlans++;
      }
    }

    return sendOk(res, { importedInterfaces: importedIfaces, importedVlans });
  },
);

const createVlanSchema = z.object({
  vlanId: z.number().int().min(1, 'VLAN ID debe ser entre 1 y 4094.').max(4094),
  name: z.string().trim().min(1, 'Nombre de VLAN requerido.').max(80),
  comment: z.string().trim().max(240).nullable().optional(),
  applyToRouter: z.boolean().optional().default(false),
});

ipamRouter.post(
  '/network/interfaces/:id/vlans',
  requireAuth,
  requireAnyPermission('network.manage', 'settings.write'),
  async (req, res) => {
    const interfaceId = String(req.params.id);
    const parsed = createVlanSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Datos inválidos.');
    }

    const iface = await prisma.networkInterface.findFirst({
      where: { id: interfaceId, ...tenantWhere(req.auth?.tenantId) },
    });
    if (!iface) return sendError(res, 404, 'NOT_FOUND', 'Interfaz padre no encontrada.');

    let syncedFromRouter = false;
    let routerMessage: string | null = null;
    if (parsed.data.applyToRouter) {
      const conn = await getAuthorizedRouter(iface.routerConnectionId, req.auth?.tenantId);
      if (!conn) return sendError(res, 404, 'NOT_FOUND', 'Router MikroTik no encontrado.');
      const mkRes = await createMikroTikVlan(toMikroTikCfg(conn), {
        name: parsed.data.name,
        vlanId: parsed.data.vlanId,
        interfaceName: iface.name,
        comment: parsed.data.comment ?? undefined,
      });
      if (!mkRes.success) {
        return sendError(res, 502, 'MIKROTIK_ERROR', mkRes.message);
      }
      syncedFromRouter = true;
      routerMessage = mkRes.message;
    }

    try {
      const created = await prisma.networkVlan.create({
        data: {
          tenantId: req.auth?.tenantId ?? null,
          routerConnectionId: iface.routerConnectionId,
          interfaceId: iface.id,
          vlanId: parsed.data.vlanId,
          name: parsed.data.name,
          comment: parsed.data.comment ?? null,
          syncedFromRouter,
        },
      });
      return sendOk(res, { vlan: created, routerMessage }, undefined, 201);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        return sendError(res, 409, 'DUPLICATE', `La VLAN ID ${parsed.data.vlanId} ya existe en ${iface.name}.`);
      }
      throw err;
    }
  },
);

ipamRouter.delete(
  '/network/vlans/:id',
  requireAuth,
  requireAnyPermission('network.manage', 'settings.write'),
  async (req, res) => {
    const id = String(req.params.id);
    const existing = await prisma.networkVlan.findFirst({
      where: { id, ...tenantWhere(req.auth?.tenantId) },
    });
    if (!existing) return sendError(res, 404, 'NOT_FOUND', 'VLAN no encontrada.');
    await prisma.networkVlan.delete({ where: { id: existing.id } });
    return sendOk(res, { deleted: true });
  },
);

// =========================================================
// SUBNETS (IPAM PPPOE / ARP / STATIC)
// =========================================================

const previewSubnetSchema = z.object({
  networkId: z.string().trim().min(7),
  prefix: z.number().int().min(1).max(32),
  includeNetworkAndBroadcast: z.boolean().optional().default(false),
  gatewayIp: z.string().trim().nullable().optional(),
});

ipamRouter.post(
  '/network/subnets/preview',
  requireAuth,
  requireAnyPermission('network.read', 'network.manage', 'settings.read'),
  (req, res) => {
    const parsed = previewSubnetSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Datos de subred inválidos.');
    }
    try {
      const info = calculateSubnetInfo(
        parsed.data.networkId,
        parsed.data.prefix,
        parsed.data.includeNetworkAndBroadcast,
      );
      const gwValid = parsed.data.gatewayIp
        ? isValidIpv4(parsed.data.gatewayIp) &&
          ipv4ToInt(parsed.data.gatewayIp) >= info.networkInt &&
          ipv4ToInt(parsed.data.gatewayIp) <= info.broadcastInt
        : true;
      return sendOk(res, { ...info, gatewayValid: gwValid });
    } catch (err) {
      return sendError(res, 400, 'INVALID_CIDR', err instanceof Error ? err.message : 'CIDR inválido.');
    }
  },
);

ipamRouter.get(
  '/network/subnets',
  requireAuth,
  requireAnyPermission('network.read', 'network.manage', 'settings.read'),
  async (req, res) => {
    const routerId = typeof req.query.routerId === 'string' ? req.query.routerId.trim() : '';
    const accessTypeRaw =
      typeof req.query.accessType === 'string' ? req.query.accessType.trim().toUpperCase() : '';

    const where: Prisma.NetworkSubnetWhereInput = {
      ...tenantWhere(req.auth?.tenantId),
      ...(routerId ? { routerConnectionId: routerId } : {}),
      ...(accessTypeRaw && (NETWORK_ACCESS_TYPES as readonly string[]).includes(accessTypeRaw)
        ? { accessType: accessTypeRaw as any }
        : {}),
    };

    const subnets = await prisma.networkSubnet.findMany({
      where,
      include: {
        interface: { select: { id: true, name: true, type: true } },
        vlan: { select: { id: true, name: true, vlanId: true } },
      },
      orderBy: [{ createdAt: 'desc' }],
    });

    const subnetIds = subnets.map((s) => s.id);
    const grouped =
      subnetIds.length > 0
        ? await prisma.networkHost.groupBy({
            by: ['subnetId', 'status'],
            where: { subnetId: { in: subnetIds } },
            _count: { _all: true },
          })
        : [];

    const statsMap = new Map<
      string,
      { total: number; available: number; assigned: number; excluded: number; reserved: number }
    >();
    for (const g of grouped) {
      const cur = statsMap.get(g.subnetId) ?? {
        total: 0,
        available: 0,
        assigned: 0,
        excluded: 0,
        reserved: 0,
      };
      const c = g._count._all;
      cur.total += c;
      if (g.status === 'AVAILABLE') cur.available += c;
      else if (g.status === 'ASSIGNED') cur.assigned += c;
      else if (g.status === 'EXCLUDED') cur.excluded += c;
      else if (g.status === 'RESERVED') cur.reserved += c;
      statsMap.set(g.subnetId, cur);
    }

    const items = subnets.map((s) => {
      const st = statsMap.get(s.id) ?? {
        total: 0,
        available: 0,
        assigned: 0,
        excluded: 0,
        reserved: 0,
      };
      const usagePct = st.total > 0 ? Math.round(((st.assigned + st.excluded + st.reserved) / st.total) * 100) : 0;
      return {
        ...s,
        stats: { ...st, usagePct },
      };
    });

    return sendOk(res, { subnets: items });
  },
);

const createSubnetSchema = z.object({
  routerConnectionId: z.string().trim().min(1, 'Debes seleccionar un router.'),
  accessType: z.enum(NETWORK_ACCESS_TYPES).default('PPPOE'),
  networkId: z.string().trim().min(7, 'Network ID inválido.'),
  prefix: z.number().int().min(20, 'El prefijo mínimo permitido es /20 (4096 IPs).').max(32),
  includeNetworkAndBroadcast: z.boolean().optional().default(false),
  gatewayIp: z.string().trim().nullable().optional(),
  interfaceId: z.string().trim().nullable().optional(),
  vlanId: z.string().trim().nullable().optional(),
  comment: z.string().trim().max(300).nullable().optional(),
  autoSyncRouter: z.boolean().optional().default(false),
});

ipamRouter.post(
  '/network/subnets',
  requireAuth,
  requireAnyPermission('network.manage', 'settings.write'),
  async (req, res) => {
    const parsed = createSubnetSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Datos inválidos.');
    }

    const d = parsed.data;
    const conn = await getAuthorizedRouter(d.routerConnectionId, req.auth?.tenantId);
    if (!conn) return sendError(res, 404, 'NOT_FOUND', 'Router MikroTik no encontrado.');

    if (d.accessType === 'ARP' && !d.interfaceId && !d.vlanId) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Para subredes ARP debes seleccionar una Interface o VLAN.');
    }

    let generated: ReturnType<typeof generateSubnetHosts>;
    try {
      generated = generateSubnetHosts(
        d.networkId,
        d.prefix,
        d.includeNetworkAndBroadcast,
        d.gatewayIp,
      );
    } catch (err) {
      return sendError(res, 400, 'INVALID_CIDR', err instanceof Error ? err.message : 'CIDR inválido.');
    }

    const existingSubnets = await prisma.networkSubnet.findMany({
      where: { routerConnectionId: d.routerConnectionId },
      select: { id: true, networkId: true, prefix: true },
    });

    for (const ex of existingSubnets) {
      if (subnetsOverlap(ex.networkId, ex.prefix, generated.info.networkAddress, d.prefix)) {
        return sendError(
          res,
          409,
          'SUBNET_OVERLAP',
          `La subred ${generated.info.networkAddress}/${d.prefix} se superpone con ${ex.networkId}/${ex.prefix} en este router.`,
        );
      }
    }

    const tenantId = req.auth?.tenantId ?? null;
    const created = await prisma.$transaction(async (tx) => {
      const subnet = await tx.networkSubnet.create({
        data: {
          tenantId,
          routerConnectionId: d.routerConnectionId,
          accessType: d.accessType,
          networkId: generated.info.networkAddress,
          prefix: d.prefix,
          includeNetworkAndBroadcast: d.includeNetworkAndBroadcast,
          gatewayIp: d.gatewayIp?.trim() || null,
          interfaceId: d.interfaceId || null,
          vlanId: d.vlanId || null,
          comment: d.comment?.trim() || null,
          autoSyncRouter: d.autoSyncRouter,
        },
        include: {
          interface: { select: { id: true, name: true, type: true } },
          vlan: { select: { id: true, name: true, vlanId: true } },
        },
      });

      await tx.networkHost.createMany({
        data: generated.hosts.map((h) => ({
          tenantId,
          subnetId: subnet.id,
          ipAddress: h.ipAddress,
          ipInt: h.ipInt,
          status: h.status,
          isNetworkOrBroadcast: h.isNetworkOrBroadcast,
          excludeReason: h.excludeReason,
        })),
      });

      return subnet;
    });

    const excludedCount = generated.hosts.filter((h) => h.status === 'EXCLUDED').length;
    const availableCount = generated.hosts.length - excludedCount;
    return sendOk(
      res,
      {
        ...created,
        stats: {
          total: generated.hosts.length,
          available: availableCount,
          assigned: 0,
          excluded: excludedCount,
          reserved: 0,
          usagePct: generated.hosts.length > 0 ? Math.round((excludedCount / generated.hosts.length) * 100) : 0,
        },
      },
      undefined,
      201,
    );
  },
);

const updateSubnetSchema = z.object({
  comment: z.string().trim().max(300).nullable().optional(),
  includeNetworkAndBroadcast: z.boolean().optional(),
  interfaceId: z.string().trim().nullable().optional(),
  vlanId: z.string().trim().nullable().optional(),
  autoSyncRouter: z.boolean().optional(),
});

ipamRouter.patch(
  '/network/subnets/:id',
  requireAuth,
  requireAnyPermission('network.manage', 'settings.write'),
  async (req, res) => {
    const id = String(req.params.id);
    const parsed = updateSubnetSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Datos inválidos.');
    }

    const existing = await prisma.networkSubnet.findFirst({
      where: { id, ...tenantWhere(req.auth?.tenantId) },
    });
    if (!existing) return sendError(res, 404, 'NOT_FOUND', 'Subred no encontrada.');

    const d = parsed.data;
    await prisma.$transaction(async (tx) => {
      if (
        d.includeNetworkAndBroadcast !== undefined &&
        d.includeNetworkAndBroadcast !== existing.includeNetworkAndBroadcast &&
        existing.prefix <= 30
      ) {
        const info = calculateSubnetInfo(existing.networkId, existing.prefix, true);
        const edgeIps = [info.networkAddress, info.broadcastAddress];
        if (d.includeNetworkAndBroadcast) {
          for (const edgeIp of edgeIps) {
            await tx.networkHost.upsert({
              where: { subnetId_ipAddress: { subnetId: existing.id, ipAddress: edgeIp } },
              create: {
                tenantId: existing.tenantId,
                subnetId: existing.id,
                ipAddress: edgeIp,
                ipInt: BigInt(ipv4ToInt(edgeIp)),
                status: 'AVAILABLE',
                isNetworkOrBroadcast: true,
              },
              update: {},
            });
          }
        } else {
          await tx.networkHost.deleteMany({
            where: {
              subnetId: existing.id,
              ipAddress: { in: edgeIps },
              status: { not: 'ASSIGNED' },
            },
          });
        }
      }

      await tx.networkSubnet.update({
        where: { id: existing.id },
        data: {
          ...(d.comment !== undefined ? { comment: d.comment } : {}),
          ...(d.includeNetworkAndBroadcast !== undefined
            ? { includeNetworkAndBroadcast: d.includeNetworkAndBroadcast }
            : {}),
          ...(d.interfaceId !== undefined ? { interfaceId: d.interfaceId } : {}),
          ...(d.vlanId !== undefined ? { vlanId: d.vlanId } : {}),
          ...(d.autoSyncRouter !== undefined ? { autoSyncRouter: d.autoSyncRouter } : {}),
        },
      });
    });

    return sendOk(res, { updated: true });
  },
);

ipamRouter.delete(
  '/network/subnets/:id',
  requireAuth,
  requireAnyPermission('network.manage', 'settings.write'),
  async (req, res) => {
    const id = String(req.params.id);
    const force = req.query.force === 'true';
    const existing = await prisma.networkSubnet.findFirst({
      where: { id, ...tenantWhere(req.auth?.tenantId) },
    });
    if (!existing) return sendError(res, 404, 'NOT_FOUND', 'Subred no encontrada.');

    const assignedCount = await prisma.networkHost.count({
      where: { subnetId: existing.id, status: 'ASSIGNED' },
    });
    if (assignedCount > 0 && !force) {
      return sendError(
        res,
        409,
        'SUBNET_HAS_ASSIGNED_HOSTS',
        `Esta subred tiene ${assignedCount} IP(s) asignadas a clientes. Libéralas antes de eliminar o confirma eliminación forzada.`,
      );
    }

    await prisma.networkSubnet.delete({ where: { id: existing.id } });
    return sendOk(res, { deleted: true });
  },
);

// =========================================================
// HOSTS & EXCLUSIONS
// =========================================================

ipamRouter.get(
  '/network/subnets/:id/hosts',
  requireAuth,
  requireAnyPermission('network.read', 'network.manage', 'settings.read'),
  async (req, res) => {
    const subnetId = String(req.params.id);
    const subnet = await prisma.networkSubnet.findFirst({
      where: { id: subnetId, ...tenantWhere(req.auth?.tenantId) },
      select: { id: true, networkId: true, prefix: true },
    });
    if (!subnet) return sendError(res, 404, 'NOT_FOUND', 'Subred no encontrada.');

    const statusRaw =
      typeof req.query.status === 'string' ? req.query.status.trim().toUpperCase() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const page = Math.max(1, Number(req.query.page || 1) || 1);
    const limit = Math.min(200, Math.max(10, Number(req.query.limit || 50) || 50));

    const where: Prisma.NetworkHostWhereInput = {
      subnetId,
      ...(statusRaw && (NETWORK_HOST_STATUSES as readonly string[]).includes(statusRaw)
        ? { status: statusRaw as any }
        : {}),
      ...(search
        ? {
            OR: [
              { ipAddress: { contains: search, mode: 'insensitive' } },
              { macAddress: { contains: search, mode: 'insensitive' } },
              { pppoeUsername: { contains: search, mode: 'insensitive' } },
              { label: { contains: search, mode: 'insensitive' } },
              { excludeReason: { contains: search, mode: 'insensitive' } },
              { customer: { fullName: { contains: search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const [total, rows] = await Promise.all([
      prisma.networkHost.count({ where }),
      prisma.networkHost.findMany({
        where,
        include: {
          customer: { select: { id: true, fullName: true, code: true, status: true } },
        },
        orderBy: { ipInt: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return sendOk(res, {
      hosts: rows.map(serializeHost),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  },
);

ipamRouter.get(
  '/network/subnets/:id/next-available-ip',
  requireAuth,
  requireAnyPermission('network.read', 'network.manage', 'customers.read', 'customers.create', 'customers.update'),
  async (req, res) => {
    const subnetId = String(req.params.id);
    const subnet = await prisma.networkSubnet.findFirst({
      where: { id: subnetId, ...tenantWhere(req.auth?.tenantId) },
      select: { id: true },
    });
    if (!subnet) return sendError(res, 404, 'NOT_FOUND', 'Subred no encontrada.');

    const next = await prisma.networkHost.findFirst({
      where: { subnetId, status: 'AVAILABLE' },
      orderBy: { ipInt: 'asc' },
    });
    if (!next) {
      return sendError(res, 404, 'NO_AVAILABLE_IPS', 'No hay direcciones IP disponibles en esta subred.');
    }
    return sendOk(res, { host: serializeHost(next) });
  },
);

const updateHostSchema = z.object({
  status: z.enum(NETWORK_HOST_STATUSES).optional(),
  macAddress: z.string().trim().max(32).nullable().optional(),
  pppoeUsername: z.string().trim().max(120).nullable().optional(),
  label: z.string().trim().max(160).nullable().optional(),
  excludeReason: z.string().trim().max(240).nullable().optional(),
  customerId: z.string().trim().nullable().optional(),
});

ipamRouter.patch(
  '/network/hosts/:id',
  requireAuth,
  requireAnyPermission('network.manage', 'settings.write'),
  async (req, res) => {
    const id = String(req.params.id);
    const parsed = updateHostSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Datos inválidos.');
    }

    const existing = await prisma.networkHost.findFirst({
      where: { id, ...tenantWhere(req.auth?.tenantId) },
    });
    if (!existing) return sendError(res, 404, 'NOT_FOUND', 'Host IP no encontrado.');

    const d = parsed.data;
    const nextStatus = d.status ?? existing.status;

    const updated = await prisma.networkHost.update({
      where: { id: existing.id },
      data: {
        status: nextStatus,
        ...(d.macAddress !== undefined ? { macAddress: d.macAddress } : {}),
        ...(d.pppoeUsername !== undefined ? { pppoeUsername: d.pppoeUsername } : {}),
        ...(d.label !== undefined ? { label: d.label } : {}),
        ...(d.excludeReason !== undefined
          ? { excludeReason: d.excludeReason }
          : nextStatus === 'AVAILABLE'
          ? { excludeReason: null }
          : {}),
        ...(d.customerId !== undefined
          ? { customerId: d.customerId }
          : nextStatus === 'AVAILABLE' || nextStatus === 'EXCLUDED'
          ? { customerId: null }
          : {}),
      },
      include: {
        customer: { select: { id: true, fullName: true, code: true, status: true } },
      },
    });

    return sendOk(res, serializeHost(updated));
  },
);

const bulkExcludeSchema = z.object({
  fromIp: z.string().trim().optional(),
  toIp: z.string().trim().optional(),
  ips: z.array(z.string().trim()).max(1024).optional(),
  status: z.enum(['EXCLUDED', 'RESERVED', 'AVAILABLE']).default('EXCLUDED'),
  reason: z.string().trim().max(240).default('Exclusión manual'),
});

ipamRouter.post(
  '/network/subnets/:id/hosts/bulk-exclude',
  requireAuth,
  requireAnyPermission('network.manage', 'settings.write'),
  async (req, res) => {
    const subnetId = String(req.params.id);
    const parsed = bulkExcludeSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Datos inválidos.');
    }

    const subnet = await prisma.networkSubnet.findFirst({
      where: { id: subnetId, ...tenantWhere(req.auth?.tenantId) },
    });
    if (!subnet) return sendError(res, 404, 'NOT_FOUND', 'Subred no encontrada.');

    let targetIps: string[] = [];
    try {
      if (parsed.data.fromIp && parsed.data.toIp) {
        targetIps = expandIpRange(parsed.data.fromIp, parsed.data.toIp, 1024);
      } else if (parsed.data.ips && parsed.data.ips.length > 0) {
        targetIps = parsed.data.ips.filter(isValidIpv4);
      } else {
        return sendError(res, 400, 'VALIDATION_ERROR', 'Indica un rango (IP inicial/final) o una lista de IPs.');
      }
    } catch (err) {
      return sendError(res, 400, 'INVALID_RANGE', err instanceof Error ? err.message : 'Rango inválido.');
    }

    const result = await prisma.networkHost.updateMany({
      where: {
        subnetId,
        ipAddress: { in: targetIps },
        status: { not: 'ASSIGNED' },
      },
      data: {
        status: parsed.data.status,
        excludeReason: parsed.data.status === 'AVAILABLE' ? null : parsed.data.reason,
      },
    });

    return sendOk(res, {
      updatedCount: result.count,
      requestedCount: targetIps.length,
      sample: targetIps.slice(0, 5),
      lastIp: targetIps[targetIps.length - 1] ?? null,
    });
  },
);

ipamRouter.post(
  '/network/subnets/:id/sync-mikrotik',
  requireAuth,
  requireAnyPermission('network.manage', 'settings.write'),
  async (req, res) => {
    const subnetId = String(req.params.id);
    const applyDetectedExclusions = Boolean(req.body?.applyDetectedExclusions);

    const subnet = await prisma.networkSubnet.findFirst({
      where: { id: subnetId, ...tenantWhere(req.auth?.tenantId) },
    });
    if (!subnet) return sendError(res, 404, 'NOT_FOUND', 'Subred no encontrada.');

    const conn = await getAuthorizedRouter(subnet.routerConnectionId, req.auth?.tenantId);
    if (!conn) return sendError(res, 404, 'NOT_FOUND', 'Router MikroTik no encontrado.');

    const scan = await syncRouterSubnetsUsage(toMikroTikCfg(conn));
    if (!scan.success) {
      return sendError(res, 502, 'MIKROTIK_ERROR', scan.error || 'No se pudo consultar el MikroTik.');
    }

    const info = calculateSubnetInfo(subnet.networkId, subnet.prefix, true);
    const inSubnetByIp = new Map<string, RouterIpUsageEntry[]>();
    for (const entry of scan.entries) {
      if (!isValidIpv4(entry.ipAddress)) continue;
      const n = ipv4ToInt(entry.ipAddress);
      if (n < info.networkInt || n > info.broadcastInt) continue;
      const list = inSubnetByIp.get(entry.ipAddress) ?? [];
      list.push(entry);
      inSubnetByIp.set(entry.ipAddress, list);
    }

    const ipsInRouter = Array.from(inSubnetByIp.keys());
    const dbHosts =
      ipsInRouter.length > 0
        ? await prisma.networkHost.findMany({
            where: { subnetId: subnet.id, ipAddress: { in: ipsInRouter } },
            include: { customer: { select: { id: true, fullName: true } } },
          })
        : [];

    const conflicts: Array<{
      hostId: string;
      ipAddress: string;
      dbStatus: string;
      sources: string[];
      suggestedReason: string;
      macAddress: string | null;
      username: string | null;
    }> = [];
    const matchedAssigned: Array<{ ipAddress: string; customerName: string }> = [];
    let autoExcludedCount = 0;

    for (const host of dbHosts) {
      const usage = inSubnetByIp.get(host.ipAddress) ?? [];
      const sources = Array.from(new Set(usage.map((u) => u.source)));
      const username = usage.find((u) => u.username)?.username || null;
      const mac = usage.find((u) => u.macAddress)?.macAddress || null;
      const ifaceName = usage.find((u) => u.interfaceName)?.interfaceName || null;
      const suggestedReason =
        username
          ? `Detectado en MikroTik (PPPoE: ${username})`
          : ifaceName
          ? `Detectado en MikroTik (${sources.join('/')} · ${ifaceName})`
          : `Detectado en MikroTik (${sources.join('/')})`;

      if (host.status === 'ASSIGNED') {
        matchedAssigned.push({
          ipAddress: host.ipAddress,
          customerName: host.customer?.fullName || 'Cliente',
        });
        await prisma.networkHost.update({
          where: { id: host.id },
          data: { syncedWithRouter: true, ...(mac && !host.macAddress ? { macAddress: mac } : {}) },
        });
      } else if (host.status === 'AVAILABLE') {
        conflicts.push({
          hostId: host.id,
          ipAddress: host.ipAddress,
          dbStatus: host.status,
          sources,
          suggestedReason,
          macAddress: mac,
          username,
        });
        if (applyDetectedExclusions) {
          await prisma.networkHost.update({
            where: { id: host.id },
            data: {
              status: 'EXCLUDED',
              excludeReason: suggestedReason,
              macAddress: mac || host.macAddress,
              pppoeUsername: username || host.pppoeUsername,
              syncedWithRouter: true,
            },
          });
          autoExcludedCount++;
        }
      }
    }

    return sendOk(res, {
      scannedRange: `${intToIpv4(info.networkInt)}/${subnet.prefix}`,
      detectedInRouterCount: ipsInRouter.length,
      matchedAssignedCount: matchedAssigned.length,
      conflictsCount: conflicts.length,
      autoExcludedCount,
      conflicts,
      matchedAssigned,
    });
  },
);
