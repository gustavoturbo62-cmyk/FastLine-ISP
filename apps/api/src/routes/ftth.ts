import { Router, type Request, type Response, type NextFunction } from 'express';
import { Prisma } from '@prisma/client';
import {
  FTTH_CABLE_DEFAULT_COLORS,
  FTTH_NODE_TYPES,
  FTTH_SPLITTER_SPECS,
  createFtthCableSchema,
  createFtthNodeSchema,
  createFtthProjectSchema,
  createFtthSpliceSchema,
  createFtthSplitterSchema,
  createFtthZoneSchema,
  ftthViabilityQuerySchema,
  haversineMeters,
  polylineLengthMeters,
  updateFtthCableSchema,
  updateFtthNodeSchema,
  updateFtthPortSchema,
  updateFtthProjectSchema,
  type FtthMapStats,
  type FtthNodeType,
  type FtthOutageImpactResult,
  type FtthTraceResult,
  type FtthTraceStep,
  type FtthViabilityResult,
} from '@fastline/shared';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middlewares/auth.js';
import { recordAudit } from '../lib/audit.js';
import { sendError, sendOk } from '../lib/response.js';

export const ftthRouter = Router();
ftthRouter.use(requireAuth);

function requireMapPermission(action: 'read' | 'create' | 'update' | 'delete') {
  const mapPerm = `maps.${action}`;
  const fallbackPerm = `installations.${action}`;
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.auth) {
      return sendError(res, 401, 'UNAUTHORIZED', 'Sesión requerida.');
    }
    if (
      req.auth.roleSlug === 'superadmin' ||
      req.auth.permissions.includes(mapPerm) ||
      req.auth.permissions.includes(fallbackPerm)
    ) {
      return next();
    }
    return sendError(
      res,
      403,
      'FORBIDDEN',
      `No tienes permiso (${mapPerm}) para realizar esta acción.`,
    );
  };
}

function paramId(raw: string | string[] | undefined): string {
  return Array.isArray(raw) ? raw[0] ?? '' : raw ?? '';
}

function getTenantId(req: Request): string | null {
  return req.auth?.tenantId ?? null;
}

function tenantWhere(tenantId: string | null) {
  return tenantId ? { tenantId } : {};
}

const NODE_CODE_PREFIX: Record<FtthNodeType, string> = {
  POP: 'POP',
  POLE: 'P',
  NAP: 'NAP',
  CTO: 'CTO',
  SPLICE_BOX: 'CE',
  RESERVE: 'RES',
  CLIENT: 'CLI',
};

const CABLE_CODE_PREFIX = {
  BACKBONE: 'TRK',
  DISTRIBUTION: 'DST',
  DROP: 'DRP',
} as const;

const CUSTOMER_SELECT = {
  id: true,
  code: true,
  fullName: true,
  phone: true,
  email: true,
  address: true,
  status: true,
} as const;

const INSTALLATION_SELECT = {
  id: true,
  code: true,
  status: true,
  opticalPowerDbm: true,
  routerSerial: true,
  vlanOrPppoe: true,
} as const;

async function generateNodeCode(projectId: string, type: FtthNodeType): Promise<string> {
  const prefix = NODE_CODE_PREFIX[type];
  const count = await prisma.ftthNode.count({ where: { projectId, type } });
  let seq = count + 1;
  for (let i = 0; i < 25; i++) {
    const candidate = `${prefix}-${String(seq).padStart(3, '0')}`;
    const exists = await prisma.ftthNode.findFirst({
      where: { projectId, code: candidate },
      select: { id: true },
    });
    if (!exists) return candidate;
    seq += 1;
  }
  return `${prefix}-${Date.now().toString().slice(-5)}`;
}

async function generateCableCode(
  projectId: string,
  type: 'BACKBONE' | 'DISTRIBUTION' | 'DROP',
): Promise<string> {
  const prefix = CABLE_CODE_PREFIX[type];
  const count = await prisma.ftthCable.count({ where: { projectId, type } });
  let seq = count + 1;
  for (let i = 0; i < 25; i++) {
    const candidate = `${prefix}-${String(seq).padStart(3, '0')}`;
    const exists = await prisma.ftthCable.findFirst({
      where: { projectId, code: candidate },
      select: { id: true },
    });
    if (!exists) return candidate;
    seq += 1;
  }
  return `${prefix}-${Date.now().toString().slice(-5)}`;
}

function summarizePorts(ports: Array<{ status: string }>) {
  let free = 0;
  let occupied = 0;
  let reserved = 0;
  let fault = 0;
  for (const p of ports) {
    if (p.status === 'FREE') free += 1;
    else if (p.status === 'OCCUPIED') occupied += 1;
    else if (p.status === 'RESERVED') reserved += 1;
    else if (p.status === 'FAULT') fault += 1;
  }
  return { total: ports.length, free, occupied, reserved, fault };
}

function parseCoords(raw: Prisma.JsonValue): Array<[number, number]> {
  if (!Array.isArray(raw)) return [];
  const out: Array<[number, number]> = [];
  for (const item of raw) {
    if (
      Array.isArray(item) &&
      item.length >= 2 &&
      typeof item[0] === 'number' &&
      typeof item[1] === 'number'
    ) {
      out.push([item[0], item[1]]);
    }
  }
  return out;
}

/**
 * Single-pass multi-source BFS from all POP nodes to compute estimated RX power (dBm)
 * for every reachable node in O(N + E) instead of running traceToOlt per node in O(N*(N+E)).
 */
function computeEstimatedRxMap(
  nodes: Array<{
    id: string;
    type: FtthNodeType;
    txPowerDbm: number | null;
    splitters: Array<{ id: string; name: string; type: string }>;
    splices: Array<{ lossDb: number }>;
  }>,
  cables: Array<{
    lengthMeters: number;
    attenuationDbPerKm: number;
    fromNodeId: string | null;
    toNodeId: string | null;
  }>,
): Map<string, number> {
  const rxMap = new Map<string, number>();
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const adj = new Map<string, Array<{ nextId: string; cable: (typeof cables)[number] }>>();
  for (const c of cables) {
    if (!c.fromNodeId || !c.toNodeId) continue;
    let fromList = adj.get(c.fromNodeId);
    if (!fromList) {
      fromList = [];
      adj.set(c.fromNodeId, fromList);
    }
    fromList.push({ nextId: c.toNodeId, cable: c });

    let toList = adj.get(c.toNodeId);
    if (!toList) {
      toList = [];
      adj.set(c.toNodeId, toList);
    }
    toList.push({ nextId: c.fromNodeId, cable: c });
  }

  const visited = new Set<string>();
  const queue: string[] = [];

  for (const n of nodes) {
    if (n.type === 'POP') {
      visited.add(n.id);
      rxMap.set(n.id, Math.round((n.txPowerDbm ?? 4.0) * 100) / 100);
      queue.push(n.id);
    }
  }

  let head = 0;
  while (head < queue.length) {
    const currId = queue[head++]!;
    const currDbm = rxMap.get(currId)!;
    const edges = adj.get(currId);
    if (!edges) continue;

    for (const edge of edges) {
      if (visited.has(edge.nextId)) continue;
      visited.add(edge.nextId);

      const nextNode = nodeMap.get(edge.nextId);
      if (!nextNode) continue;

      const km = (edge.cable.lengthMeters || 0) / 1000;
      const cableLoss = Math.round(km * (edge.cable.attenuationDbPerKm ?? 0.35) * 100) / 100;

      let nodeLoss = 0;
      if (nextNode.splitters.length > 0) {
        const sp = nextNode.splitters[0]!;
        const spec = FTTH_SPLITTER_SPECS[sp.type as keyof typeof FTTH_SPLITTER_SPECS];
        nodeLoss += spec ? spec.lossByOutputDb[0] ?? 0 : 0;
      }
      const spliceLoss =
        nextNode.splices.length > 0
          ? nextNode.splices[0]!.lossDb
          : nextNode.type === 'SPLICE_BOX' || nextNode.type === 'NAP' || nextNode.type === 'CTO'
            ? 0.15
            : 0;
      nodeLoss += spliceLoss;

      const nextDbm = Math.round((currDbm - cableLoss - nodeLoss) * 100) / 100;
      rxMap.set(nextNode.id, nextDbm);
      queue.push(nextNode.id);
    }
  }

  return rxMap;
}

/**
 * Simple graph tracer: BFS from origin node over cables to nearest upstream POP node.
 * Computes approximate optical loss (fiber attenuation + splice loss + splitter loss).
 */
function traceToOlt(
  originNodeId: string,
  nodes: Array<{
    id: string;
    name: string;
    code: string | null;
    type: FtthNodeType;
    txPowerDbm: number | null;
    splitters: Array<{ id: string; name: string; type: string }>;
    splices: Array<{ lossDb: number }>;
  }>,
  cables: Array<{
    id: string;
    name: string;
    code: string | null;
    type: string;
    lengthMeters: number;
    attenuationDbPerKm: number;
    fromNodeId: string | null;
    toNodeId: string | null;
  }>,
): FtthTraceResult {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const adj = new Map<string, Array<{ nextId: string; cable: (typeof cables)[number] }>>();
  for (const c of cables) {
    if (!c.fromNodeId || !c.toNodeId) continue;
    if (!adj.has(c.fromNodeId)) adj.set(c.fromNodeId, []);
    if (!adj.has(c.toNodeId)) adj.set(c.toNodeId, []);
    adj.get(c.fromNodeId)!.push({ nextId: c.toNodeId, cable: c });
    adj.get(c.toNodeId)!.push({ nextId: c.fromNodeId, cable: c });
  }

  const origin = nodeMap.get(originNodeId);
  if (!origin) {
    return {
      originNodeId,
      reachedOlt: false,
      oltNodeId: null,
      oltName: null,
      txPowerDbm: null,
      totalLossDb: 0,
      estimatedRxDbm: null,
      pathNodeIds: [],
      pathCableIds: [],
      steps: [],
    };
  }

  // BFS to nearest POP (O(1) queue pointer instead of queue.shift())
  const visited = new Set<string>([originNodeId]);
  const parent = new Map<string, { prevId: string; cable: (typeof cables)[number] }>();
  const queue: string[] = [originNodeId];
  let head = 0;
  let foundOltId: string | null = origin.type === 'POP' ? origin.id : null;

  while (head < queue.length && !foundOltId) {
    const curr = queue[head++]!;
    for (const edge of adj.get(curr) ?? []) {
      if (visited.has(edge.nextId)) continue;
      visited.add(edge.nextId);
      parent.set(edge.nextId, { prevId: curr, cable: edge.cable });
      const nextNode = nodeMap.get(edge.nextId);
      if (nextNode?.type === 'POP') {
        foundOltId = nextNode.id;
        break;
      }
      queue.push(edge.nextId);
    }
  }

  if (!foundOltId) {
    return {
      originNodeId,
      reachedOlt: false,
      oltNodeId: null,
      oltName: null,
      txPowerDbm: null,
      totalLossDb: 0,
      estimatedRxDbm: null,
      pathNodeIds: [originNodeId],
      pathCableIds: [],
      steps: [
        {
          kind: 'NODE',
          id: origin.id,
          label: origin.name,
          detail: 'Sin ruta conectada a un POP / OLT',
          lossDb: 0,
          cumulativeDbm: null,
        },
      ],
    };
  }

  // Reconstruct path from OLT -> origin
  const pathNodeIds: string[] = [];
  const pathCableIds: string[] = [];
  const pathEdges: Array<(typeof cables)[number]> = [];
  let cursor: string | undefined = foundOltId;
  while (cursor) {
    pathNodeIds.push(cursor);
    const p = parent.get(cursor);
    if (!p) break;
    pathEdges.push(p.cable);
    pathCableIds.push(p.cable.id);
    cursor = p.prevId;
  }

  const oltNode = nodeMap.get(foundOltId)!;
  const txPowerDbm = oltNode.txPowerDbm ?? 4.0;
  let totalLossDb = 0;
  const steps: FtthTraceStep[] = [];

  for (let i = 0; i < pathNodeIds.length; i++) {
    const n = nodeMap.get(pathNodeIds[i]!)!;
    let nodeLoss = 0;
    if (n.type === 'POP') {
      steps.push({
        kind: 'NODE',
        id: n.id,
        label: `${n.code ?? ''} ${n.name}`.trim(),
        detail: `Transmisión OLT: ${txPowerDbm.toFixed(1)} dBm`,
        lossDb: 0,
        cumulativeDbm: Math.round(txPowerDbm * 100) / 100,
      });
    } else {
      // Splitter loss (first splitter on node if present)
      if (n.splitters.length > 0) {
        const sp = n.splitters[0]!;
        const spec = FTTH_SPLITTER_SPECS[sp.type as keyof typeof FTTH_SPLITTER_SPECS];
        const spLoss = spec ? spec.lossByOutputDb[0] ?? 0 : 0;
        nodeLoss += spLoss;
        totalLossDb += spLoss;
        steps.push({
          kind: 'SPLITTER',
          id: sp.id,
          label: `${n.name} · ${sp.name}`,
          detail: spec?.label ?? sp.type,
          lossDb: Math.round(spLoss * 100) / 100,
          cumulativeDbm: Math.round((txPowerDbm - totalLossDb) * 100) / 100,
        });
      }
      // Average splice loss or 0.1 dB on splice box / NAP pass-through
      const spliceLoss =
        n.splices.length > 0
          ? n.splices[0]!.lossDb
          : n.type === 'SPLICE_BOX' || n.type === 'NAP' || n.type === 'CTO'
            ? 0.15
            : 0;
      if (spliceLoss > 0) {
        totalLossDb += spliceLoss;
        nodeLoss += spliceLoss;
      }
      steps.push({
        kind: 'NODE',
        id: n.id,
        label: `${n.code ?? ''} ${n.name}`.trim(),
        detail:
          nodeLoss > 0
            ? `Pérdida nodo: -${nodeLoss.toFixed(2)} dB`
            : 'Paso de infraestructura',
        lossDb: Math.round(spliceLoss * 100) / 100,
        cumulativeDbm: Math.round((txPowerDbm - totalLossDb) * 100) / 100,
      });
    }

    if (i < pathEdges.length) {
      const cable = pathEdges[i]!;
      const km = (cable.lengthMeters || 0) / 1000;
      const cLoss = Math.round(km * (cable.attenuationDbPerKm ?? 0.35) * 100) / 100;
      totalLossDb += cLoss;
      steps.push({
        kind: 'CABLE',
        id: cable.id,
        label: `${cable.code ?? ''} ${cable.name}`.trim(),
        detail: `${Math.round(cable.lengthMeters)} m @ ${cable.attenuationDbPerKm} dB/km`,
        lossDb: cLoss,
        cumulativeDbm: Math.round((txPowerDbm - totalLossDb) * 100) / 100,
      });
    }
  }

  const roundedLoss = Math.round(totalLossDb * 100) / 100;
  return {
    originNodeId,
    reachedOlt: true,
    oltNodeId: oltNode.id,
    oltName: oltNode.name,
    txPowerDbm,
    totalLossDb: roundedLoss,
    estimatedRxDbm: Math.round((txPowerDbm - roundedLoss) * 100) / 100,
    pathNodeIds,
    pathCableIds,
    steps,
  };
}

/* ─────────────────────────── PROJECTS ─────────────────────────── */

ftthRouter.get('/ftth/projects', requireMapPermission('read'), async (req, res) => {
  const tenantId = getTenantId(req);
  let projects = await prisma.ftthProject.findMany({
    where: tenantWhere(tenantId),
    include: {
      _count: {
        select: { nodes: true, cables: true, zones: true },
      },
    },
    orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
  });

  if (projects.length === 0) {
    const tenant = tenantId
      ? await prisma.tenant.findUnique({
          where: { id: tenantId },
          select: { name: true, slug: true },
        })
      : null;
    const defaultName = tenant?.name ? `Red Principal — ${tenant.name}` : 'Red Principal FTTH';
    const defaultCode = tenant?.slug
      ? `RED-${tenant.slug.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || '01'}`
      : 'RED-01';
    const created = await prisma.ftthProject.create({
      data: {
        tenantId,
        code: defaultCode,
        name: defaultName,
        description: tenant?.name
          ? `Mapa principal de planta externa georreferenciada de ${tenant.name}.`
          : 'Proyecto principal de planta externa georreferenciada.',
        centerLat: -12.0464,
        centerLng: -77.0428,
        defaultZoom: 14,
        color: '#2563eb',
        isDefault: true,
      },
      include: {
        _count: {
          select: { nodes: true, cables: true, zones: true },
        },
      },
    });
    projects = [created];
  }

  return sendOk(res, projects);
});

ftthRouter.post('/ftth/projects', requireMapPermission('create'), async (req, res) => {
  const parsed = createFtthProjectSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Datos inválidos.');
  }
  const tenantId = getTenantId(req);
  const project = await prisma.ftthProject.create({
    data: {
      tenantId,
      name: parsed.data.name,
      code: parsed.data.code || `RED-${String(Date.now()).slice(-4)}`,
      description: parsed.data.description ?? null,
      centerLat: parsed.data.centerLat ?? -12.0464,
      centerLng: parsed.data.centerLng ?? -77.0428,
      defaultZoom: parsed.data.defaultZoom ?? 14,
      color: parsed.data.color ?? '#2563eb',
      isDefault: parsed.data.isDefault ?? false,
    },
    include: {
      _count: { select: { nodes: true, cables: true, zones: true } },
    },
  });
  await recordAudit({
    tenantId,
    userId: req.auth?.sub,
    action: 'ftth.project.create',
    entity: 'FtthProject',
    metadata: { id: project.id, name: project.name },
    ipAddress: req.ip,
  });
  return sendOk(res, project, undefined, 201);
});

ftthRouter.patch('/ftth/projects/:id', requireMapPermission('update'), async (req, res) => {
  const id = paramId(req.params.id);
  const parsed = updateFtthProjectSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Datos inválidos.');
  }
  const existing = await prisma.ftthProject.findFirst({
    where: { id, ...tenantWhere(getTenantId(req)) },
  });
  if (!existing) return sendError(res, 404, 'NOT_FOUND', 'Proyecto no encontrado.');

  const updated = await prisma.ftthProject.update({
    where: { id },
    data: {
      ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
      ...(parsed.data.code !== undefined ? { code: parsed.data.code } : {}),
      ...(parsed.data.description !== undefined ? { description: parsed.data.description } : {}),
      ...(parsed.data.centerLat !== undefined ? { centerLat: parsed.data.centerLat } : {}),
      ...(parsed.data.centerLng !== undefined ? { centerLng: parsed.data.centerLng } : {}),
      ...(parsed.data.defaultZoom !== undefined ? { defaultZoom: parsed.data.defaultZoom } : {}),
      ...(parsed.data.color !== undefined ? { color: parsed.data.color } : {}),
      ...(parsed.data.isDefault !== undefined ? { isDefault: parsed.data.isDefault } : {}),
    },
    include: {
      _count: { select: { nodes: true, cables: true, zones: true } },
    },
  });
  return sendOk(res, updated);
});

ftthRouter.delete('/ftth/projects/:id', requireMapPermission('delete'), async (req, res) => {
  const id = paramId(req.params.id);
  const existing = await prisma.ftthProject.findFirst({
    where: { id, ...tenantWhere(getTenantId(req)) },
  });
  if (!existing) return sendError(res, 404, 'NOT_FOUND', 'Proyecto no encontrado.');
  await prisma.ftthProject.delete({ where: { id } });
  return sendOk(res, { deleted: true });
});

/* ─────────────────────────── PROJECT MAP DATA ─────────────────────────── */

ftthRouter.get('/ftth/projects/:id/map', requireMapPermission('read'), async (req, res) => {
  const id = paramId(req.params.id);
  const tenantId = getTenantId(req);
  const project = await prisma.ftthProject.findFirst({
    where: { id, ...tenantWhere(tenantId) },
  });
  if (!project) return sendError(res, 404, 'NOT_FOUND', 'Proyecto no encontrado.');

  const [rawNodes, rawCables, rawZones] = await Promise.all([
    prisma.ftthNode.findMany({
      where: { projectId: id },
      include: {
        customer: { select: CUSTOMER_SELECT },
        installation: { select: INSTALLATION_SELECT },
        ports: {
          orderBy: { portNumber: 'asc' },
          include: {
            customer: { select: CUSTOMER_SELECT },
            installation: { select: INSTALLATION_SELECT },
          },
        },
        splitters: { select: { id: true, name: true, type: true } },
        splices: { select: { lossDb: true } },
      },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.ftthCable.findMany({
      where: { projectId: id },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.ftthZone.findMany({
      where: { projectId: id },
      orderBy: { createdAt: 'asc' },
    }),
  ]);

  const byType: Record<FtthNodeType, number> = {
    POP: 0,
    POLE: 0,
    NAP: 0,
    CTO: 0,
    SPLICE_BOX: 0,
    RESERVE: 0,
    CLIENT: 0,
  };
  let totalPorts = 0;
  let occupiedPorts = 0;
  let freePorts = 0;
  let reservedPorts = 0;
  let faultNodes = 0;

  const estimatedRxMap = computeEstimatedRxMap(rawNodes, rawCables);

  const nodes = rawNodes.map((n) => {
    byType[n.type] += 1;
    if (n.status === 'FAULT') faultNodes += 1;
    const portSummary = summarizePorts(n.ports);
    totalPorts += portSummary.total;
    occupiedPorts += portSummary.occupied;
    freePorts += portSummary.free;
    reservedPorts += portSummary.reserved;

    const estimatedPowerDbm =
      n.type === 'NAP' || n.type === 'CTO' || n.type === 'CLIENT'
        ? estimatedRxMap.get(n.id) ?? null
        : null;

    return {
      id: n.id,
      tenantId: n.tenantId,
      projectId: n.projectId,
      code: n.code,
      name: n.name,
      type: n.type,
      status: n.status,
      lat: n.lat,
      lng: n.lng,
      address: n.address,
      zone: n.zone,
      elevationM: n.elevationM,
      capacity: n.capacity,
      txPowerDbm: n.txPowerDbm,
      customerId: n.customerId,
      customer: n.customer,
      installationId: n.installationId,
      installation: n.installation,
      metadata: (n.metadata as Record<string, unknown> | null) ?? null,
      notes: n.notes,
      ports: n.ports,
      portSummary,
      estimatedPowerDbm,
      createdAt: n.createdAt,
      updatedAt: n.updatedAt,
    };
  });

  let totalCableMeters = 0;
  let faultCables = 0;
  const cables = rawCables.map((c) => {
    totalCableMeters += c.lengthMeters || 0;
    if (c.status === 'FAULT') faultCables += 1;
    return {
      ...c,
      coordinates: parseCoords(c.coordinates),
    };
  });

  const zones = rawZones.map((z) => ({
    ...z,
    coordinates: parseCoords(z.coordinates),
  }));

  const stats: FtthMapStats = {
    totalNodes: nodes.length,
    byType,
    totalCables: cables.length,
    totalCableMeters: Math.round(totalCableMeters),
    totalPorts,
    occupiedPorts,
    freePorts,
    reservedPorts,
    faultNodes,
    faultCables,
    occupancyPercent: totalPorts > 0 ? Math.round((occupiedPorts / totalPorts) * 100) : 0,
  };

  return sendOk(res, { project, nodes, cables, zones, stats });
});

/* ─────────────────────────── NODES ─────────────────────────── */

ftthRouter.post('/ftth/nodes', requireMapPermission('create'), async (req, res) => {
  const parsed = createFtthNodeSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Datos inválidos.');
  }
  const tenantId = getTenantId(req);
  const d = parsed.data;

  const project = await prisma.ftthProject.findFirst({
    where: { id: d.projectId, ...tenantWhere(tenantId) },
    select: { id: true },
  });
  if (!project) return sendError(res, 404, 'NOT_FOUND', 'Proyecto no encontrado.');

  const code = d.code || (await generateNodeCode(d.projectId, d.type));
  const defaultCapacity =
    d.capacity !== undefined
      ? d.capacity
      : d.type === 'NAP' || d.type === 'CTO'
        ? 16
        : d.type === 'POP'
          ? 8
          : 0;

  const created = await prisma.$transaction(async (tx) => {
    const node = await tx.ftthNode.create({
      data: {
        tenantId,
        projectId: d.projectId,
        code,
        name: d.name,
        type: d.type,
        status: d.status ?? 'ACTIVE',
        lat: d.lat,
        lng: d.lng,
        address: d.address ?? null,
        zone: d.zone ?? null,
        elevationM: d.elevationM ?? null,
        capacity: defaultCapacity,
        txPowerDbm: d.txPowerDbm ?? (d.type === 'POP' ? 4.0 : null),
        customerId: d.customerId ?? null,
        installationId: d.installationId ?? null,
        metadata: (d.metadata as Prisma.InputJsonValue) ?? Prisma.JsonNull,
        notes: d.notes ?? null,
      },
    });

    const shouldCreatePorts =
      d.autoCreatePorts !== false &&
      defaultCapacity > 0 &&
      (d.type === 'NAP' || d.type === 'CTO' || d.type === 'POP');

    if (shouldCreatePorts) {
      await tx.ftthPort.createMany({
        data: Array.from({ length: Math.min(defaultCapacity, 64) }, (_, idx) => ({
          nodeId: node.id,
          portNumber: idx + 1,
          label: d.type === 'POP' ? `PON ${idx + 1}` : `P${idx + 1}`,
          status: 'FREE' as const,
        })),
      });
    }

    return node;
  });

  const full = await prisma.ftthNode.findUnique({
    where: { id: created.id },
    include: {
      customer: { select: CUSTOMER_SELECT },
      installation: { select: INSTALLATION_SELECT },
      ports: {
        orderBy: { portNumber: 'asc' },
        include: {
          customer: { select: CUSTOMER_SELECT },
          installation: { select: INSTALLATION_SELECT },
        },
      },
    },
  });

  return sendOk(
    res,
    full ? { ...full, portSummary: summarizePorts(full.ports) } : created,
    undefined,
    201,
  );
});

ftthRouter.get('/ftth/nodes/:id', requireMapPermission('read'), async (req, res) => {
  const id = paramId(req.params.id);
  const node = await prisma.ftthNode.findFirst({
    where: { id, ...tenantWhere(getTenantId(req)) },
    include: {
      customer: { select: CUSTOMER_SELECT },
      installation: { select: INSTALLATION_SELECT },
      ports: {
        orderBy: { portNumber: 'asc' },
        include: {
          customer: { select: CUSTOMER_SELECT },
          installation: { select: INSTALLATION_SELECT },
        },
      },
      splitters: {
        orderBy: { createdAt: 'asc' },
        include: {
          ports: {
            orderBy: { portNumber: 'asc' },
            include: {
              customer: { select: CUSTOMER_SELECT },
              installation: { select: INSTALLATION_SELECT },
            },
          },
        },
      },
      splices: { orderBy: { createdAt: 'asc' } },
      cablesFrom: true,
      cablesTo: true,
    },
  });
  if (!node) return sendError(res, 404, 'NOT_FOUND', 'Nodo no encontrado.');

  const connectedCables = [...node.cablesFrom, ...node.cablesTo].map((c) => ({
    ...c,
    coordinates: parseCoords(c.coordinates),
  }));

  const uniqueCables = Array.from(new Map(connectedCables.map((c) => [c.id, c])).values());

  return sendOk(res, {
    ...node,
    connectedCables: uniqueCables,
    portSummary: summarizePorts(node.ports),
  });
});

ftthRouter.patch('/ftth/nodes/:id', requireMapPermission('update'), async (req, res) => {
  const id = paramId(req.params.id);
  const parsed = updateFtthNodeSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Datos inválidos.');
  }
  const existing = await prisma.ftthNode.findFirst({
    where: { id, ...tenantWhere(getTenantId(req)) },
  });
  if (!existing) return sendError(res, 404, 'NOT_FOUND', 'Nodo no encontrado.');

  const d = parsed.data;
  const updated = await prisma.ftthNode.update({
    where: { id },
    data: {
      ...(d.code !== undefined ? { code: d.code } : {}),
      ...(d.name !== undefined ? { name: d.name } : {}),
      ...(d.type !== undefined ? { type: d.type } : {}),
      ...(d.status !== undefined ? { status: d.status } : {}),
      ...(d.lat !== undefined ? { lat: d.lat } : {}),
      ...(d.lng !== undefined ? { lng: d.lng } : {}),
      ...(d.address !== undefined ? { address: d.address } : {}),
      ...(d.zone !== undefined ? { zone: d.zone } : {}),
      ...(d.elevationM !== undefined ? { elevationM: d.elevationM } : {}),
      ...(d.capacity !== undefined ? { capacity: d.capacity } : {}),
      ...(d.txPowerDbm !== undefined ? { txPowerDbm: d.txPowerDbm } : {}),
      ...(d.customerId !== undefined ? { customerId: d.customerId } : {}),
      ...(d.installationId !== undefined ? { installationId: d.installationId } : {}),
      ...(d.metadata !== undefined
        ? { metadata: d.metadata ? (d.metadata as Prisma.InputJsonValue) : Prisma.JsonNull }
        : {}),
      ...(d.notes !== undefined ? { notes: d.notes } : {}),
    },
    include: {
      customer: { select: CUSTOMER_SELECT },
      installation: { select: INSTALLATION_SELECT },
      ports: {
        orderBy: { portNumber: 'asc' },
        include: {
          customer: { select: CUSTOMER_SELECT },
          installation: { select: INSTALLATION_SELECT },
        },
      },
    },
  });

  // If node moved, keep connected cable endpoints synced if they matched old coords
  if (d.lat !== undefined || d.lng !== undefined) {
    const newLat = d.lat ?? existing.lat;
    const newLng = d.lng ?? existing.lng;
    const connected = await prisma.ftthCable.findMany({
      where: { OR: [{ fromNodeId: id }, { toNodeId: id }] },
    });
    for (const c of connected) {
      const coords = parseCoords(c.coordinates);
      if (coords.length < 2) continue;
      let changed = false;
      if (c.fromNodeId === id) {
        coords[0] = [newLng, newLat];
        changed = true;
      }
      if (c.toNodeId === id) {
        coords[coords.length - 1] = [newLng, newLat];
        changed = true;
      }
      if (changed) {
        const len = polylineLengthMeters(coords) + (c.slackMeters || 0);
        await prisma.ftthCable.update({
          where: { id: c.id },
          data: {
            coordinates: coords as Prisma.InputJsonValue,
            lengthMeters: Math.round(len * 10) / 10,
          },
        });
      }
    }
  }

  return sendOk(res, { ...updated, portSummary: summarizePorts(updated.ports) });
});

ftthRouter.delete('/ftth/nodes/:id', requireMapPermission('delete'), async (req, res) => {
  const id = paramId(req.params.id);
  const existing = await prisma.ftthNode.findFirst({
    where: { id, ...tenantWhere(getTenantId(req)) },
  });
  if (!existing) return sendError(res, 404, 'NOT_FOUND', 'Nodo no encontrado.');
  await prisma.ftthNode.delete({ where: { id } });
  return sendOk(res, { deleted: true });
});

/* ─────────────────────────── CABLES ─────────────────────────── */

ftthRouter.post('/ftth/cables', requireMapPermission('create'), async (req, res) => {
  const parsed = createFtthCableSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Datos inválidos.');
  }
  const tenantId = getTenantId(req);
  const d = parsed.data;

  const project = await prisma.ftthProject.findFirst({
    where: { id: d.projectId, ...tenantWhere(tenantId) },
    select: { id: true },
  });
  if (!project) return sendError(res, 404, 'NOT_FOUND', 'Proyecto no encontrado.');

  const code = d.code || (await generateCableCode(d.projectId, d.type));
  const fiberCount = d.fiberCount ?? (d.type === 'DROP' ? 1 : d.type === 'BACKBONE' ? 24 : 12);
  const tubeCount = d.tubeCount ?? Math.max(1, Math.ceil(fiberCount / 12));
  const slackMeters = d.slackMeters ?? 0;
  const lengthMeters = Math.round((polylineLengthMeters(d.coordinates) + slackMeters) * 10) / 10;

  const cable = await prisma.ftthCable.create({
    data: {
      tenantId,
      projectId: d.projectId,
      code,
      name: d.name,
      type: d.type,
      status: d.status ?? 'ACTIVE',
      fiberCount,
      tubeCount,
      color: d.color || FTTH_CABLE_DEFAULT_COLORS[d.type],
      lengthMeters,
      attenuationDbPerKm: d.attenuationDbPerKm ?? 0.35,
      slackMeters,
      fromNodeId: d.fromNodeId ?? null,
      toNodeId: d.toNodeId ?? null,
      coordinates: d.coordinates as Prisma.InputJsonValue,
      notes: d.notes ?? null,
    },
  });

  return sendOk(res, { ...cable, coordinates: parseCoords(cable.coordinates) }, undefined, 201);
});

ftthRouter.patch('/ftth/cables/:id', requireMapPermission('update'), async (req, res) => {
  const id = paramId(req.params.id);
  const parsed = updateFtthCableSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Datos inválidos.');
  }
  const existing = await prisma.ftthCable.findFirst({
    where: { id, ...tenantWhere(getTenantId(req)) },
  });
  if (!existing) return sendError(res, 404, 'NOT_FOUND', 'Cable no encontrado.');

  const d = parsed.data;
  const coords = d.coordinates ?? parseCoords(existing.coordinates);
  const slack = d.slackMeters ?? existing.slackMeters;
  const lengthMeters = Math.round((polylineLengthMeters(coords) + slack) * 10) / 10;
  const fiberCount = d.fiberCount ?? existing.fiberCount;

  const updated = await prisma.ftthCable.update({
    where: { id },
    data: {
      ...(d.code !== undefined ? { code: d.code } : {}),
      ...(d.name !== undefined ? { name: d.name } : {}),
      ...(d.type !== undefined ? { type: d.type } : {}),
      ...(d.status !== undefined ? { status: d.status } : {}),
      ...(d.fiberCount !== undefined
        ? { fiberCount, tubeCount: d.tubeCount ?? Math.max(1, Math.ceil(fiberCount / 12)) }
        : d.tubeCount !== undefined
          ? { tubeCount: d.tubeCount }
          : {}),
      ...(d.color !== undefined && d.color ? { color: d.color } : {}),
      ...(d.attenuationDbPerKm !== undefined ? { attenuationDbPerKm: d.attenuationDbPerKm } : {}),
      ...(d.slackMeters !== undefined ? { slackMeters: d.slackMeters } : {}),
      ...(d.fromNodeId !== undefined ? { fromNodeId: d.fromNodeId } : {}),
      ...(d.toNodeId !== undefined ? { toNodeId: d.toNodeId } : {}),
      ...(d.coordinates !== undefined ? { coordinates: coords as Prisma.InputJsonValue } : {}),
      ...(d.notes !== undefined ? { notes: d.notes } : {}),
      lengthMeters,
    },
  });

  return sendOk(res, { ...updated, coordinates: parseCoords(updated.coordinates) });
});

ftthRouter.delete('/ftth/cables/:id', requireMapPermission('delete'), async (req, res) => {
  const id = paramId(req.params.id);
  const existing = await prisma.ftthCable.findFirst({
    where: { id, ...tenantWhere(getTenantId(req)) },
  });
  if (!existing) return sendError(res, 404, 'NOT_FOUND', 'Cable no encontrado.');
  await prisma.ftthCable.delete({ where: { id } });
  return sendOk(res, { deleted: true });
});

/* ─────────────────────────── ZONES ─────────────────────────── */

ftthRouter.post('/ftth/zones', requireMapPermission('create'), async (req, res) => {
  const parsed = createFtthZoneSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Datos inválidos.');
  }
  const project = await prisma.ftthProject.findFirst({
    where: { id: parsed.data.projectId, ...tenantWhere(getTenantId(req)) },
    select: { id: true },
  });
  if (!project) return sendError(res, 404, 'NOT_FOUND', 'Proyecto no encontrado.');

  const zone = await prisma.ftthZone.create({
    data: {
      projectId: parsed.data.projectId,
      name: parsed.data.name,
      color: parsed.data.color ?? '#0ea5e9',
      coordinates: parsed.data.coordinates as Prisma.InputJsonValue,
      notes: parsed.data.notes ?? null,
    },
  });
  return sendOk(res, { ...zone, coordinates: parseCoords(zone.coordinates) }, undefined, 201);
});

ftthRouter.delete('/ftth/zones/:id', requireMapPermission('delete'), async (req, res) => {
  const id = paramId(req.params.id);
  const zone = await prisma.ftthZone.findUnique({
    where: { id },
    include: { project: { select: { tenantId: true } } },
  });
  const tenantId = getTenantId(req);
  if (!zone || (tenantId && zone.project.tenantId !== tenantId)) {
    return sendError(res, 404, 'NOT_FOUND', 'Zona no encontrada.');
  }
  await prisma.ftthZone.delete({ where: { id } });
  return sendOk(res, { deleted: true });
});

/* ─────────────────────────── SPLITTERS / PORTS / SPLICES ─────────────────────────── */

ftthRouter.post('/ftth/nodes/:id/splitters', requireMapPermission('update'), async (req, res) => {
  const nodeId = paramId(req.params.id);
  const parsed = createFtthSplitterSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Datos inválidos.');
  }
  const node = await prisma.ftthNode.findFirst({
    where: { id: nodeId, ...tenantWhere(getTenantId(req)) },
    include: { ports: { orderBy: { portNumber: 'desc' }, take: 1 } },
  });
  if (!node) return sendError(res, 404, 'NOT_FOUND', 'Nodo no encontrado.');

  const spec = FTTH_SPLITTER_SPECS[parsed.data.type];
  const splitter = await prisma.$transaction(async (tx) => {
    const sp = await tx.ftthSplitter.create({
      data: {
        nodeId,
        name: parsed.data.name,
        type: parsed.data.type,
        inputFiberRef: parsed.data.inputFiberRef ?? null,
        notes: parsed.data.notes ?? null,
      },
    });
    if (parsed.data.createPortsFromOutputs) {
      const startNum = (node.ports[0]?.portNumber ?? 0) + 1;
      await tx.ftthPort.createMany({
        data: Array.from({ length: spec.outputs }, (_, idx) => ({
          nodeId,
          splitterId: sp.id,
          portNumber: startNum + idx,
          label: `${sp.name}-${idx + 1}`,
          status: 'FREE' as const,
        })),
      });
    }
    return sp;
  });

  const full = await prisma.ftthSplitter.findUnique({
    where: { id: splitter.id },
    include: { ports: { orderBy: { portNumber: 'asc' } } },
  });
  return sendOk(res, full, undefined, 201);
});

ftthRouter.delete('/ftth/splitters/:id', requireMapPermission('delete'), async (req, res) => {
  const id = paramId(req.params.id);
  const sp = await prisma.ftthSplitter.findUnique({
    where: { id },
    include: { node: { select: { tenantId: true } } },
  });
  const tenantId = getTenantId(req);
  if (!sp || (tenantId && sp.node.tenantId !== tenantId)) {
    return sendError(res, 404, 'NOT_FOUND', 'Splitter no encontrado.');
  }
  await prisma.ftthSplitter.delete({ where: { id } });
  return sendOk(res, { deleted: true });
});

ftthRouter.post('/ftth/nodes/:id/ports/batch', requireMapPermission('update'), async (req, res) => {
  const nodeId = paramId(req.params.id);
  const count = Math.min(64, Math.max(1, Number(req.body?.count ?? 8)));
  const prefix = typeof req.body?.prefix === 'string' && req.body.prefix.trim() ? req.body.prefix.trim() : 'P';

  const node = await prisma.ftthNode.findFirst({
    where: { id: nodeId, ...tenantWhere(getTenantId(req)) },
    include: { ports: { orderBy: { portNumber: 'desc' }, take: 1 } },
  });
  if (!node) return sendError(res, 404, 'NOT_FOUND', 'Nodo no encontrado.');

  const startNum = (node.ports[0]?.portNumber ?? 0) + 1;
  await prisma.ftthPort.createMany({
    data: Array.from({ length: count }, (_, idx) => ({
      nodeId,
      portNumber: startNum + idx,
      label: `${prefix}${startNum + idx}`,
      status: 'FREE' as const,
    })),
  });
  const ports = await prisma.ftthPort.findMany({
    where: { nodeId },
    orderBy: { portNumber: 'asc' },
    include: {
      customer: { select: CUSTOMER_SELECT },
      installation: { select: INSTALLATION_SELECT },
    },
  });
  return sendOk(res, ports, undefined, 201);
});

ftthRouter.patch('/ftth/ports/:id', requireMapPermission('update'), async (req, res) => {
  const id = paramId(req.params.id);
  const parsed = updateFtthPortSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Datos inválidos.');
  }
  const existing = await prisma.ftthPort.findUnique({
    where: { id },
    include: { node: { select: { tenantId: true } } },
  });
  const tenantId = getTenantId(req);
  if (!existing || (tenantId && existing.node.tenantId !== tenantId)) {
    return sendError(res, 404, 'NOT_FOUND', 'Puerto no encontrado.');
  }

  const d = parsed.data;
  let nextStatus = d.status ?? existing.status;
  if (d.customerId && !d.status && existing.status === 'FREE') {
    nextStatus = 'OCCUPIED';
  } else if (d.customerId === null && !d.status && existing.status === 'OCCUPIED') {
    nextStatus = 'FREE';
  }

  const updated = await prisma.ftthPort.update({
    where: { id },
    data: {
      ...(d.label !== undefined ? { label: d.label } : {}),
      status: nextStatus,
      ...(d.customerId !== undefined ? { customerId: d.customerId } : {}),
      ...(d.installationId !== undefined ? { installationId: d.installationId } : {}),
      ...(d.measuredPowerDbm !== undefined ? { measuredPowerDbm: d.measuredPowerDbm } : {}),
      ...(d.notes !== undefined ? { notes: d.notes } : {}),
    },
    include: {
      customer: { select: CUSTOMER_SELECT },
      installation: { select: INSTALLATION_SELECT },
    },
  });
  return sendOk(res, updated);
});

ftthRouter.delete('/ftth/ports/:id', requireMapPermission('delete'), async (req, res) => {
  const id = paramId(req.params.id);
  const existing = await prisma.ftthPort.findUnique({
    where: { id },
    include: { node: { select: { tenantId: true } } },
  });
  const tenantId = getTenantId(req);
  if (!existing || (tenantId && existing.node.tenantId !== tenantId)) {
    return sendError(res, 404, 'NOT_FOUND', 'Puerto no encontrado.');
  }
  await prisma.ftthPort.delete({ where: { id } });
  return sendOk(res, { deleted: true });
});

ftthRouter.post('/ftth/nodes/:id/splices', requireMapPermission('update'), async (req, res) => {
  const nodeId = paramId(req.params.id);
  const parsed = createFtthSpliceSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Datos inválidos.');
  }
  const node = await prisma.ftthNode.findFirst({
    where: { id: nodeId, ...tenantWhere(getTenantId(req)) },
    select: { id: true },
  });
  if (!node) return sendError(res, 404, 'NOT_FOUND', 'Nodo no encontrado.');

  const splice = await prisma.ftthSplice.create({
    data: {
      nodeId,
      sourceKind: parsed.data.sourceKind,
      sourceRef: parsed.data.sourceRef,
      targetKind: parsed.data.targetKind,
      targetRef: parsed.data.targetRef,
      lossDb: parsed.data.lossDb ?? 0.1,
      notes: parsed.data.notes ?? null,
    },
  });
  return sendOk(res, splice, undefined, 201);
});

ftthRouter.delete('/ftth/splices/:id', requireMapPermission('delete'), async (req, res) => {
  const id = paramId(req.params.id);
  const existing = await prisma.ftthSplice.findUnique({
    where: { id },
    include: { node: { select: { tenantId: true } } },
  });
  const tenantId = getTenantId(req);
  if (!existing || (tenantId && existing.node.tenantId !== tenantId)) {
    return sendError(res, 404, 'NOT_FOUND', 'Fusión no encontrada.');
  }
  await prisma.ftthSplice.delete({ where: { id } });
  return sendOk(res, { deleted: true });
});

/* ─────────────────────────── OPTICAL TRACE, VIABILITY & IMPACT ─────────────────────────── */

ftthRouter.get('/ftth/nodes/:id/trace', requireMapPermission('read'), async (req, res) => {
  const id = paramId(req.params.id);
  const node = await prisma.ftthNode.findFirst({
    where: { id, ...tenantWhere(getTenantId(req)) },
    select: { id: true, projectId: true },
  });
  if (!node) return sendError(res, 404, 'NOT_FOUND', 'Nodo no encontrado.');

  const [nodes, cables] = await Promise.all([
    prisma.ftthNode.findMany({
      where: { projectId: node.projectId },
      include: {
        splitters: { select: { id: true, name: true, type: true } },
        splices: { select: { lossDb: true } },
      },
    }),
    prisma.ftthCable.findMany({ where: { projectId: node.projectId } }),
  ]);

  return sendOk(res, traceToOlt(id, nodes, cables));
});

ftthRouter.post('/ftth/viability', requireMapPermission('read'), async (req, res) => {
  const parsed = ftthViabilityQuerySchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'Coordenadas inválidas.');
  }
  const tenantId = getTenantId(req);
  const { projectId, lat, lng, radiusMeters } = parsed.data;

  const nodes = await prisma.ftthNode.findMany({
    where: {
      ...tenantWhere(tenantId),
      ...(projectId ? { projectId } : {}),
      type: { in: ['NAP', 'CTO'] },
    },
    include: {
      ports: { select: { status: true } },
      splitters: { select: { id: true, name: true, type: true } },
      splices: { select: { lossDb: true } },
    },
  });

  const cables = projectId
    ? await prisma.ftthCable.findMany({ where: { projectId } })
    : [];

  const candidates = nodes
    .map((n) => {
      const distanceMeters = Math.round(haversineMeters(lat, lng, n.lat, n.lng));
      const summary = summarizePorts(n.ports);
      const trace = cables.length > 0 ? traceToOlt(n.id, nodes, cables) : null;
      return {
        nodeId: n.id,
        code: n.code,
        name: n.name,
        type: n.type,
        status: n.status,
        lat: n.lat,
        lng: n.lng,
        distanceMeters,
        freePorts: summary.free,
        totalPorts: summary.total,
        estimatedPowerDbm: trace?.estimatedRxDbm ?? null,
      };
    })
    .filter((c) => c.distanceMeters <= radiusMeters)
    .sort((a, b) => {
      // Prioritize boxes with free ports, then shortest distance
      const aFree = a.freePorts > 0 ? 0 : 1;
      const bFree = b.freePorts > 0 ? 0 : 1;
      if (aFree !== bFree) return aFree - bFree;
      return a.distanceMeters - b.distanceMeters;
    });

  const result: FtthViabilityResult = {
    feasible: candidates.some((c) => c.freePorts > 0 && c.status !== 'FAULT'),
    lat,
    lng,
    radiusMeters,
    candidates: candidates.slice(0, 15),
  };

  return sendOk(res, result);
});

ftthRouter.get('/ftth/impact/:kind/:id', requireMapPermission('read'), async (req, res) => {
  const rawKind = paramId(req.params.kind).toUpperCase();
  const targetId = paramId(req.params.id);
  if (rawKind !== 'NODE' && rawKind !== 'CABLE') {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Tipo inválido (NODE o CABLE).');
  }
  const tenantId = getTenantId(req);

  let projectId = '';
  let targetName = '';
  if (rawKind === 'NODE') {
    const n = await prisma.ftthNode.findFirst({
      where: { id: targetId, ...tenantWhere(tenantId) },
      select: { id: true, name: true, projectId: true },
    });
    if (!n) return sendError(res, 404, 'NOT_FOUND', 'Nodo no encontrado.');
    projectId = n.projectId;
    targetName = n.name;
  } else {
    const c = await prisma.ftthCable.findFirst({
      where: { id: targetId, ...tenantWhere(tenantId) },
      select: { id: true, name: true, projectId: true },
    });
    if (!c) return sendError(res, 404, 'NOT_FOUND', 'Cable no encontrado.');
    projectId = c.projectId;
    targetName = c.name;
  }

  const [nodes, cables] = await Promise.all([
    prisma.ftthNode.findMany({
      where: { projectId },
      include: {
        customer: { select: CUSTOMER_SELECT },
        ports: {
          include: { customer: { select: CUSTOMER_SELECT } },
        },
      },
    }),
    prisma.ftthCable.findMany({ where: { projectId } }),
  ]);

  const popIds = nodes.filter((n) => n.type === 'POP').map((n) => n.id);

  // Reachability from POPs WITHOUT the failed element
  const buildReachableFromPops = (blockNodeId?: string, blockCableId?: string) => {
    const adj = new Map<string, string[]>();
    for (const c of cables) {
      if (c.id === blockCableId || !c.fromNodeId || !c.toNodeId) continue;
      if (c.fromNodeId === blockNodeId || c.toNodeId === blockNodeId) continue;
      if (!adj.has(c.fromNodeId)) adj.set(c.fromNodeId, []);
      if (!adj.has(c.toNodeId)) adj.set(c.toNodeId, []);
      adj.get(c.fromNodeId)!.push(c.toNodeId);
      adj.get(c.toNodeId)!.push(c.fromNodeId);
    }
    const visited = new Set<string>();
    const queue = popIds.filter((id) => id !== blockNodeId);
    for (const id of queue) visited.add(id);
    while (queue.length > 0) {
      const curr = queue.shift()!;
      for (const next of adj.get(curr) ?? []) {
        if (!visited.has(next)) {
          visited.add(next);
          queue.push(next);
        }
      }
    }
    return visited;
  };

  const baseline = buildReachableFromPops();
  const afterFailure =
    rawKind === 'NODE'
      ? buildReachableFromPops(targetId, undefined)
      : buildReachableFromPops(undefined, targetId);

  const affectedNodes = nodes.filter((n) => {
    if (rawKind === 'NODE' && n.id === targetId) return true;
    return baseline.has(n.id) && !afterFailure.has(n.id);
  });

  const affectedNodeSet = new Set(affectedNodes.map((n) => n.id));
  const affectedCableIds = cables
    .filter(
      (c) =>
        (rawKind === 'CABLE' && c.id === targetId) ||
        (c.fromNodeId && affectedNodeSet.has(c.fromNodeId)) ||
        (c.toNodeId && affectedNodeSet.has(c.toNodeId)),
    )
    .map((c) => c.id);

  const customerMap = new Map<
    string,
    FtthOutageImpactResult['affectedCustomers'][number]
  >();
  for (const n of affectedNodes) {
    if (n.customer) {
      customerMap.set(n.customer.id, {
        customerId: n.customer.id,
        fullName: n.customer.fullName,
        phone: n.customer.phone,
        email: n.customer.email,
        nodeName: n.name,
        portLabel: null,
      });
    }
    for (const p of n.ports) {
      if (p.customer) {
        customerMap.set(p.customer.id, {
          customerId: p.customer.id,
          fullName: p.customer.fullName,
          phone: p.customer.phone,
          email: p.customer.email,
          nodeName: n.name,
          portLabel: p.label,
        });
      }
    }
  }

  const result: FtthOutageImpactResult = {
    targetKind: rawKind,
    targetId,
    targetName,
    affectedNodes: affectedNodes.map((n) => ({
      id: n.id,
      code: n.code,
      name: n.name,
      type: n.type,
    })),
    affectedCableIds,
    affectedCustomers: Array.from(customerMap.values()),
  };

  return sendOk(res, result);
});

/* ─────────────────────────── GEOJSON EXPORT / IMPORT ─────────────────────────── */

ftthRouter.get(
  '/ftth/projects/:id/export/geojson',
  requireMapPermission('read'),
  async (req, res) => {
    const id = paramId(req.params.id);
    const project = await prisma.ftthProject.findFirst({
      where: { id, ...tenantWhere(getTenantId(req)) },
    });
    if (!project) return sendError(res, 404, 'NOT_FOUND', 'Proyecto no encontrado.');

    const [nodes, cables, zones] = await Promise.all([
      prisma.ftthNode.findMany({ where: { projectId: id } }),
      prisma.ftthCable.findMany({ where: { projectId: id } }),
      prisma.ftthZone.findMany({ where: { projectId: id } }),
    ]);

    const features = [
      ...nodes.map((n) => ({
        type: 'Feature',
        properties: {
          entity: 'node',
          id: n.id,
          code: n.code,
          name: n.name,
          nodeType: n.type,
          status: n.status,
          capacity: n.capacity,
          address: n.address,
          notes: n.notes,
        },
        geometry: { type: 'Point', coordinates: [n.lng, n.lat] },
      })),
      ...cables.map((c) => ({
        type: 'Feature',
        properties: {
          entity: 'cable',
          id: c.id,
          code: c.code,
          name: c.name,
          cableType: c.type,
          status: c.status,
          fiberCount: c.fiberCount,
          color: c.color,
          lengthMeters: c.lengthMeters,
          notes: c.notes,
        },
        geometry: { type: 'LineString', coordinates: parseCoords(c.coordinates) },
      })),
      ...zones.map((z) => {
        const ring = parseCoords(z.coordinates);
        if (ring.length >= 3) {
          const first = ring[0]!;
          const last = ring[ring.length - 1]!;
          if (first[0] !== last[0] || first[1] !== last[1]) ring.push(first);
        }
        return {
          type: 'Feature',
          properties: {
            entity: 'zone',
            id: z.id,
            name: z.name,
            color: z.color,
          },
          geometry: { type: 'Polygon', coordinates: [ring] },
        };
      }),
    ];

    return sendOk(res, {
      type: 'FeatureCollection',
      name: project.name,
      features,
    });
  },
);

ftthRouter.post(
  '/ftth/projects/:id/import/geojson',
  requireMapPermission('create'),
  async (req, res) => {
    const projectId = paramId(req.params.id);
    const tenantId = getTenantId(req);
    const project = await prisma.ftthProject.findFirst({
      where: { id: projectId, ...tenantWhere(tenantId) },
    });
    if (!project) return sendError(res, 404, 'NOT_FOUND', 'Proyecto no encontrado.');

    const fc = req.body as {
      type?: string;
      features?: Array<{
        properties?: Record<string, unknown>;
        geometry?: { type?: string; coordinates?: unknown };
      }>;
    };

    if (!fc || !Array.isArray(fc.features)) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'GeoJSON inválido (se espera FeatureCollection).');
    }

    let createdNodes = 0;
    let createdCables = 0;

    for (const f of fc.features.slice(0, 500)) {
      const props = f.properties ?? {};
      const geom = f.geometry;
      if (!geom?.type) continue;

      if (geom.type === 'Point' && Array.isArray(geom.coordinates) && geom.coordinates.length >= 2) {
        const lng = Number(geom.coordinates[0]);
        const lat = Number(geom.coordinates[1]);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

        const rawType = String(props.nodeType ?? props.type ?? 'NAP').toUpperCase();
        const nodeType: FtthNodeType = (FTTH_NODE_TYPES as readonly string[]).includes(rawType)
          ? (rawType as FtthNodeType)
          : /post/i.test(String(props.name ?? ''))
            ? 'POLE'
            : /pop|olt/i.test(String(props.name ?? ''))
              ? 'POP'
              : /empalm|mufla|splice/i.test(String(props.name ?? ''))
                ? 'SPLICE_BOX'
                : 'NAP';

        const name = String(props.name ?? `${nodeType} importado`).slice(0, 120);
        const code = await generateNodeCode(projectId, nodeType);
        await prisma.ftthNode.create({
          data: {
            tenantId,
            projectId,
            code,
            name,
            type: nodeType,
            status: 'ACTIVE',
            lat,
            lng,
            capacity: nodeType === 'NAP' || nodeType === 'CTO' ? 16 : 0,
            notes: typeof props.description === 'string' ? props.description : null,
          },
        });
        createdNodes += 1;
      } else if (geom.type === 'LineString' && Array.isArray(geom.coordinates)) {
        const coords = geom.coordinates
          .filter((pt): pt is [number, number] => Array.isArray(pt) && pt.length >= 2)
          .map((pt) => [Number(pt[0]), Number(pt[1])] as [number, number])
          .filter(([lng, lat]) => Number.isFinite(lat) && Number.isFinite(lng));
        if (coords.length < 2) continue;

        const rawCable = String(props.cableType ?? 'DISTRIBUTION').toUpperCase();
        const cableType =
          rawCable === 'BACKBONE' || rawCable === 'DROP' ? rawCable : 'DISTRIBUTION';
        const fiberCount = Math.max(1, Math.min(288, Number(props.fiberCount ?? 12)));
        const name = String(props.name ?? `Cable ${cableType}`).slice(0, 120);
        const code = await generateCableCode(projectId, cableType);
        await prisma.ftthCable.create({
          data: {
            tenantId,
            projectId,
            code,
            name,
            type: cableType,
            status: 'ACTIVE',
            fiberCount,
            tubeCount: Math.max(1, Math.ceil(fiberCount / 12)),
            color:
              typeof props.color === 'string'
                ? props.color
                : FTTH_CABLE_DEFAULT_COLORS[cableType],
            lengthMeters: polylineLengthMeters(coords),
            coordinates: coords as Prisma.InputJsonValue,
          },
        });
        createdCables += 1;
      }
    }

    return sendOk(res, { createdNodes, createdCables }, undefined, 201);
  },
);
