import { z } from 'zod';

/* ─────────────────────────── Enums & Constants ─────────────────────────── */

export const FTTH_NODE_TYPES = [
  'POP',
  'POLE',
  'NAP',
  'CTO',
  'SPLICE_BOX',
  'RESERVE',
  'CLIENT',
] as const;
export type FtthNodeType = (typeof FTTH_NODE_TYPES)[number];

export const FTTH_NODE_STATUSES = [
  'PLANNED',
  'ACTIVE',
  'MAINTENANCE',
  'FAULT',
  'INACTIVE',
] as const;
export type FtthNodeStatus = (typeof FTTH_NODE_STATUSES)[number];

export const FTTH_CABLE_TYPES = ['BACKBONE', 'DISTRIBUTION', 'DROP'] as const;
export type FtthCableType = (typeof FTTH_CABLE_TYPES)[number];

export const FTTH_CABLE_STATUSES = ['PLANNED', 'ACTIVE', 'MAINTENANCE', 'FAULT'] as const;
export type FtthCableStatus = (typeof FTTH_CABLE_STATUSES)[number];

export const FTTH_PORT_STATUSES = ['FREE', 'OCCUPIED', 'RESERVED', 'FAULT'] as const;
export type FtthPortStatus = (typeof FTTH_PORT_STATUSES)[number];

export const FTTH_SPLITTER_TYPES = [
  'BALANCED_1_2',
  'BALANCED_1_4',
  'BALANCED_1_8',
  'BALANCED_1_16',
  'BALANCED_1_32',
  'UNBALANCED_5_95',
  'UNBALANCED_10_90',
  'UNBALANCED_20_80',
  'UNBALANCED_30_70',
  'UNBALANCED_40_60',
] as const;
export type FtthSplitterType = (typeof FTTH_SPLITTER_TYPES)[number];

export const FTTH_SPLICE_ENDPOINT_KINDS = [
  'CABLE_FIBER',
  'SPLITTER_IN',
  'SPLITTER_OUT',
  'OLT_PON',
  'PORT',
] as const;
export type FtthSpliceEndpointKind = (typeof FTTH_SPLICE_ENDPOINT_KINDS)[number];

/* ─────────────────────────── Labels & Colors ─────────────────────────── */

export const FTTH_NODE_TYPE_LABELS: Record<FtthNodeType, string> = {
  POP: 'POP / OLT',
  POLE: 'Poste',
  NAP: 'Caja NAP',
  CTO: 'CTO',
  SPLICE_BOX: 'Caja de empalme',
  RESERVE: 'Reserva / Loop',
  CLIENT: 'Cliente (Drop)',
};

export const FTTH_NODE_TYPE_COLORS: Record<FtthNodeType, string> = {
  POP: '#7c3aed',
  POLE: '#64748b',
  NAP: '#0ea5e9',
  CTO: '#06b6d4',
  SPLICE_BOX: '#f59e0b',
  RESERVE: '#a855f7',
  CLIENT: '#10b981',
};

export const FTTH_NODE_STATUS_LABELS: Record<FtthNodeStatus, string> = {
  PLANNED: 'Planificado',
  ACTIVE: 'Activo',
  MAINTENANCE: 'Mantenimiento',
  FAULT: 'Con falla',
  INACTIVE: 'Inactivo',
};

export const FTTH_NODE_STATUS_COLORS: Record<FtthNodeStatus, string> = {
  PLANNED: '#94a3b8',
  ACTIVE: '#10b981',
  MAINTENANCE: '#f59e0b',
  FAULT: '#ef4444',
  INACTIVE: '#6b7280',
};

export const FTTH_CABLE_TYPE_LABELS: Record<FtthCableType, string> = {
  BACKBONE: 'Troncal',
  DISTRIBUTION: 'Distribución',
  DROP: 'Acometida (Drop)',
};

export const FTTH_CABLE_DEFAULT_COLORS: Record<FtthCableType, string> = {
  BACKBONE: '#ef4444',
  DISTRIBUTION: '#2563eb',
  DROP: '#10b981',
};

export const FTTH_CABLE_STATUS_LABELS: Record<FtthCableStatus, string> = {
  PLANNED: 'Planificado',
  ACTIVE: 'Activo',
  MAINTENANCE: 'Mantenimiento',
  FAULT: 'Corte / Falla',
};

export const FTTH_PORT_STATUS_LABELS: Record<FtthPortStatus, string> = {
  FREE: 'Libre',
  OCCUPIED: 'Ocupado',
  RESERVED: 'Reservado',
  FAULT: 'Dañado',
};

/**
 * Standard TIA-598-C fiber color coding (12 colors per buffer tube).
 */
export interface TiaColor {
  index: number;
  name: string;
  hex: string;
  textColor: string;
}

export const TIA_598_COLORS: TiaColor[] = [
  { index: 1, name: 'Azul', hex: '#2563eb', textColor: '#ffffff' },
  { index: 2, name: 'Naranja', hex: '#f97316', textColor: '#ffffff' },
  { index: 3, name: 'Verde', hex: '#16a34a', textColor: '#ffffff' },
  { index: 4, name: 'Marrón', hex: '#92400e', textColor: '#ffffff' },
  { index: 5, name: 'Gris', hex: '#64748b', textColor: '#ffffff' },
  { index: 6, name: 'Blanco', hex: '#f8fafc', textColor: '#0f172a' },
  { index: 7, name: 'Rojo', hex: '#dc2626', textColor: '#ffffff' },
  { index: 8, name: 'Negro', hex: '#0f172a', textColor: '#ffffff' },
  { index: 9, name: 'Amarillo', hex: '#eab308', textColor: '#0f172a' },
  { index: 10, name: 'Violeta', hex: '#7c3aed', textColor: '#ffffff' },
  { index: 11, name: 'Rosa', hex: '#ec4899', textColor: '#ffffff' },
  { index: 12, name: 'Aqua', hex: '#06b6d4', textColor: '#0f172a' },
];

export function getFiberColor(fiberNumber: number): TiaColor {
  const idx = ((Math.max(1, fiberNumber) - 1) % 12);
  return TIA_598_COLORS[idx]!;
}

export function getTubeColor(fiberNumber: number): TiaColor {
  const tubeIndex = Math.floor((Math.max(1, fiberNumber) - 1) / 12) % 12;
  return TIA_598_COLORS[tubeIndex]!;
}

export function getTubeNumber(fiberNumber: number): number {
  return Math.floor((Math.max(1, fiberNumber) - 1) / 12) + 1;
}

export interface SplitterSpec {
  type: FtthSplitterType;
  label: string;
  outputs: number;
  isBalanced: boolean;
  /** Insertion loss in dB for each output index (1-based) */
  lossByOutputDb: number[];
}

export const FTTH_SPLITTER_SPECS: Record<FtthSplitterType, SplitterSpec> = {
  BALANCED_1_2: {
    type: 'BALANCED_1_2',
    label: '1:2 Balanceado (3.7 dB)',
    outputs: 2,
    isBalanced: true,
    lossByOutputDb: [3.7, 3.7],
  },
  BALANCED_1_4: {
    type: 'BALANCED_1_4',
    label: '1:4 Balanceado (7.2 dB)',
    outputs: 4,
    isBalanced: true,
    lossByOutputDb: [7.2, 7.2, 7.2, 7.2],
  },
  BALANCED_1_8: {
    type: 'BALANCED_1_8',
    label: '1:8 Balanceado (10.5 dB)',
    outputs: 8,
    isBalanced: true,
    lossByOutputDb: Array(8).fill(10.5),
  },
  BALANCED_1_16: {
    type: 'BALANCED_1_16',
    label: '1:16 Balanceado (13.8 dB)',
    outputs: 16,
    isBalanced: true,
    lossByOutputDb: Array(16).fill(13.8),
  },
  BALANCED_1_32: {
    type: 'BALANCED_1_32',
    label: '1:32 Balanceado (17.2 dB)',
    outputs: 32,
    isBalanced: true,
    lossByOutputDb: Array(32).fill(17.2),
  },
  UNBALANCED_5_95: {
    type: 'UNBALANCED_5_95',
    label: '5/95 Desbalanceado (13.7 / 0.5 dB)',
    outputs: 2,
    isBalanced: false,
    lossByOutputDb: [13.7, 0.5],
  },
  UNBALANCED_10_90: {
    type: 'UNBALANCED_10_90',
    label: '10/90 Desbalanceado (10.7 / 0.8 dB)',
    outputs: 2,
    isBalanced: false,
    lossByOutputDb: [10.7, 0.8],
  },
  UNBALANCED_20_80: {
    type: 'UNBALANCED_20_80',
    label: '20/80 Desbalanceado (7.5 / 1.3 dB)',
    outputs: 2,
    isBalanced: false,
    lossByOutputDb: [7.5, 1.3],
  },
  UNBALANCED_30_70: {
    type: 'UNBALANCED_30_70',
    label: '30/70 Desbalanceado (5.8 / 1.9 dB)',
    outputs: 2,
    isBalanced: false,
    lossByOutputDb: [5.8, 1.9],
  },
  UNBALANCED_40_60: {
    type: 'UNBALANCED_40_60',
    label: '40/60 Desbalanceado (4.4 / 2.6 dB)',
    outputs: 2,
    isBalanced: false,
    lossByOutputDb: [4.4, 2.6],
  },
};

export const FIBER_COUNT_OPTIONS = [1, 2, 4, 6, 12, 24, 36, 48, 72, 96, 144] as const;

/* ─────────────────────────── Geo Helpers ─────────────────────────── */

export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function polylineLengthMeters(coords: Array<[number, number]>): number {
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    const [lng1, lat1] = coords[i - 1]!;
    const [lng2, lat2] = coords[i]!;
    total += haversineMeters(lat1, lng1, lat2, lng2);
  }
  return Math.round(total * 10) / 10;
}

export function parseOpticalPowerDbm(raw?: string | number | null): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  const cleaned = raw.trim().replace(',', '.').replace(/dbm/i, '').trim();
  const num = Number.parseFloat(cleaned);
  return Number.isFinite(num) ? num : null;
}

export function getOpticalQuality(dbm: number | null): {
  label: string;
  color: string;
  level: 'good' | 'warn' | 'critical' | 'unknown';
} {
  if (dbm === null || !Number.isFinite(dbm)) {
    return { label: 'Sin dato', color: '#94a3b8', level: 'unknown' };
  }
  if (dbm >= -23 && dbm <= -13) {
    return { label: 'Óptima', color: '#10b981', level: 'good' };
  }
  if ((dbm >= -26 && dbm < -23) || (dbm > -13 && dbm <= -8)) {
    return { label: 'Aceptable', color: '#f59e0b', level: 'warn' };
  }
  return { label: 'Crítica', color: '#ef4444', level: 'critical' };
}

/* ─────────────────────────── Zod Schemas ─────────────────────────── */

export const createFtthProjectSchema = z.object({
  name: z.string().trim().min(2, 'Nombre requerido').max(120),
  code: z.string().trim().max(40).optional().nullable(),
  description: z.string().trim().max(600).optional().nullable(),
  centerLat: z.number().min(-90).max(90).optional(),
  centerLng: z.number().min(-180).max(180).optional(),
  defaultZoom: z.number().min(2).max(22).optional(),
  color: z.string().trim().max(24).optional(),
  isDefault: z.boolean().optional(),
});

export const updateFtthProjectSchema = createFtthProjectSchema.partial();

export const createFtthNodeSchema = z.object({
  projectId: z.string().min(1),
  code: z.string().trim().max(50).optional().nullable(),
  name: z.string().trim().min(1, 'Nombre requerido').max(120),
  type: z.enum(FTTH_NODE_TYPES),
  status: z.enum(FTTH_NODE_STATUSES).optional(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  address: z.string().trim().max(250).optional().nullable(),
  zone: z.string().trim().max(120).optional().nullable(),
  elevationM: z.number().optional().nullable(),
  capacity: z.number().int().min(0).max(1024).optional(),
  txPowerDbm: z.number().min(-40).max(20).optional().nullable(),
  customerId: z.string().optional().nullable(),
  installationId: z.string().optional().nullable(),
  metadata: z.record(z.unknown()).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
  autoCreatePorts: z.boolean().optional(),
});

export const updateFtthNodeSchema = createFtthNodeSchema.partial().omit({
  projectId: true,
  autoCreatePorts: true,
});

export const createFtthCableSchema = z.object({
  projectId: z.string().min(1),
  code: z.string().trim().max(50).optional().nullable(),
  name: z.string().trim().min(1, 'Nombre requerido').max(120),
  type: z.enum(FTTH_CABLE_TYPES),
  status: z.enum(FTTH_CABLE_STATUSES).optional(),
  fiberCount: z.number().int().min(1).max(288).default(12),
  tubeCount: z.number().int().min(1).max(24).optional(),
  color: z.string().trim().max(24).optional().nullable(),
  attenuationDbPerKm: z.number().min(0).max(5).optional(),
  slackMeters: z.number().min(0).max(500).optional(),
  fromNodeId: z.string().min(1).optional().nullable(),
  toNodeId: z.string().min(1).optional().nullable(),
  coordinates: z
    .array(z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]))
    .min(2, 'El cable requiere al menos 2 puntos'),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export const updateFtthCableSchema = createFtthCableSchema.partial().omit({
  projectId: true,
});

export const createFtthZoneSchema = z.object({
  projectId: z.string().min(1),
  name: z.string().trim().min(1).max(120),
  color: z.string().trim().max(24).optional(),
  coordinates: z
    .array(z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]))
    .min(3),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export const createFtthSplitterSchema = z.object({
  name: z.string().trim().min(1).max(80),
  type: z.enum(FTTH_SPLITTER_TYPES),
  inputFiberRef: z.string().trim().max(120).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
  createPortsFromOutputs: z.boolean().optional(),
});

export const updateFtthPortSchema = z.object({
  label: z.string().trim().max(40).optional(),
  status: z.enum(FTTH_PORT_STATUSES).optional(),
  customerId: z.string().optional().nullable(),
  installationId: z.string().optional().nullable(),
  measuredPowerDbm: z.number().min(-60).max(10).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const createFtthSpliceSchema = z.object({
  sourceKind: z.enum(FTTH_SPLICE_ENDPOINT_KINDS),
  sourceRef: z.string().trim().min(1).max(160),
  targetKind: z.enum(FTTH_SPLICE_ENDPOINT_KINDS),
  targetRef: z.string().trim().min(1).max(160),
  lossDb: z.number().min(0).max(5).optional(),
  notes: z.string().trim().max(400).optional().nullable(),
});

export const ftthViabilityQuerySchema = z.object({
  projectId: z.string().optional(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  radiusMeters: z.number().min(10).max(5000).default(300),
});

/* ─────────────────────────── DTO Types ─────────────────────────── */

export interface FtthProjectDto {
  id: string;
  tenantId: string | null;
  name: string;
  code: string | null;
  description: string | null;
  centerLat: number;
  centerLng: number;
  defaultZoom: number;
  color: string;
  isDefault: boolean;
  _count?: {
    nodes: number;
    cables: number;
    zones: number;
  };
  createdAt: string;
  updatedAt: string;
}

export interface FtthZoneDto {
  id: string;
  projectId: string;
  name: string;
  color: string;
  coordinates: Array<[number, number]>;
  notes: string | null;
  createdAt: string;
}

export interface FtthCustomerSummary {
  id: string;
  code: string | null;
  fullName: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  status: string;
}

export interface FtthInstallationSummary {
  id: string;
  code: string | null;
  status: string;
  opticalPowerDbm: string | null;
  routerSerial: string | null;
  vlanOrPppoe: string | null;
}

export interface FtthPortDto {
  id: string;
  nodeId: string;
  splitterId: string | null;
  portNumber: number;
  label: string;
  status: FtthPortStatus;
  customerId: string | null;
  customer?: FtthCustomerSummary | null;
  installationId: string | null;
  installation?: FtthInstallationSummary | null;
  measuredPowerDbm: number | null;
  notes: string | null;
}

export interface FtthSplitterDto {
  id: string;
  nodeId: string;
  name: string;
  type: FtthSplitterType;
  inputFiberRef: string | null;
  notes: string | null;
  ports?: FtthPortDto[];
}

export interface FtthSpliceDto {
  id: string;
  nodeId: string;
  sourceKind: FtthSpliceEndpointKind;
  sourceRef: string;
  targetKind: FtthSpliceEndpointKind;
  targetRef: string;
  lossDb: number;
  notes: string | null;
}

export interface FtthNodeDto {
  id: string;
  tenantId: string | null;
  projectId: string;
  code: string | null;
  name: string;
  type: FtthNodeType;
  status: FtthNodeStatus;
  lat: number;
  lng: number;
  address: string | null;
  zone: string | null;
  elevationM: number | null;
  capacity: number;
  txPowerDbm: number | null;
  customerId: string | null;
  customer?: FtthCustomerSummary | null;
  installationId: string | null;
  installation?: FtthInstallationSummary | null;
  metadata: Record<string, unknown> | null;
  notes: string | null;
  ports?: FtthPortDto[];
  portSummary?: {
    total: number;
    free: number;
    occupied: number;
    reserved: number;
    fault: number;
  };
  estimatedPowerDbm?: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface FtthCableDto {
  id: string;
  tenantId: string | null;
  projectId: string;
  code: string | null;
  name: string;
  type: FtthCableType;
  status: FtthCableStatus;
  fiberCount: number;
  tubeCount: number;
  color: string;
  lengthMeters: number;
  attenuationDbPerKm: number;
  slackMeters: number;
  fromNodeId: string | null;
  toNodeId: string | null;
  coordinates: Array<[number, number]>;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FtthNodeDetailDto extends FtthNodeDto {
  ports: FtthPortDto[];
  splitters: FtthSplitterDto[];
  splices: FtthSpliceDto[];
  connectedCables: FtthCableDto[];
}

export interface FtthViabilityResult {
  feasible: boolean;
  lat: number;
  lng: number;
  radiusMeters: number;
  candidates: Array<{
    nodeId: string;
    code: string | null;
    name: string;
    type: FtthNodeType;
    status: FtthNodeStatus;
    lat: number;
    lng: number;
    distanceMeters: number;
    freePorts: number;
    totalPorts: number;
    estimatedPowerDbm: number | null;
  }>;
}

export interface FtthTraceStep {
  kind: 'NODE' | 'CABLE' | 'SPLITTER' | 'SPLICE' | 'PORT';
  id: string;
  label: string;
  detail: string;
  lossDb: number;
  cumulativeDbm: number | null;
}

export interface FtthTraceResult {
  originNodeId: string;
  reachedOlt: boolean;
  oltNodeId: string | null;
  oltName: string | null;
  txPowerDbm: number | null;
  totalLossDb: number;
  estimatedRxDbm: number | null;
  pathNodeIds: string[];
  pathCableIds: string[];
  steps: FtthTraceStep[];
}

export interface FtthOutageImpactResult {
  targetKind: 'NODE' | 'CABLE';
  targetId: string;
  targetName: string;
  affectedNodes: Array<{
    id: string;
    code: string | null;
    name: string;
    type: FtthNodeType;
  }>;
  affectedCableIds: string[];
  affectedCustomers: Array<{
    customerId: string;
    fullName: string;
    phone: string | null;
    email: string | null;
    nodeName: string;
    portLabel: string | null;
  }>;
}

export interface FtthMapStats {
  totalNodes: number;
  byType: Record<FtthNodeType, number>;
  totalCables: number;
  totalCableMeters: number;
  totalPorts: number;
  occupiedPorts: number;
  freePorts: number;
  reservedPorts: number;
  faultNodes: number;
  faultCables: number;
  occupancyPercent: number;
}
