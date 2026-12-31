import { prisma } from './prisma.js';
import { decryptSecret, encryptSecret } from './crypto.js';
import type { CpeOwnershipType, NetworkAccessType } from '@fastline/shared';

export interface CustomerAccessPorts {
  http?: number | null;
  https?: number | null;
  ssh?: number | null;
  winbox?: number | null;
  telnet?: number | null;
  api?: number | null;
  apiSsl?: number | null;
  ftp?: number | null;
}

export interface CustomerNetworkFields {
  pppoeUsername: string | null;
  pppoePasswordEnc?: string | null;
  hasPppoePassword?: boolean;
  onuSerial: string | null;
  mikrotikConnectionId: string | null;
  smartoltConnectionId: string | null;
  networkAccessType: NetworkAccessType | null;
  subnetId: string | null;
  ipAddress: string | null;
  macAddress: string | null;
  cpeModel: string | null;
  cpeOwnership: CpeOwnershipType | null;
  installationPriceCents: number | null;
  routerIp: string | null;
  wifiSsid: string | null;
  wifiPasswordEnc?: string | null;
  hasWifiPassword?: boolean;
  ttlChange: boolean;
  dnsFilter: boolean;
  accessPorts: CustomerAccessPorts | null;
}

export interface CustomerNetworkPatch {
  pppoeUsername?: string | null;
  pppoePassword?: string | null;
  onuSerial?: string | null;
  mikrotikConnectionId?: string | null;
  smartoltConnectionId?: string | null;
  networkAccessType?: NetworkAccessType | null;
  subnetId?: string | null;
  ipAddress?: string | null;
  macAddress?: string | null;
  cpeModel?: string | null;
  cpeOwnership?: CpeOwnershipType | null;
  installationPriceCents?: number | null;
  routerIp?: string | null;
  wifiSsid?: string | null;
  wifiPassword?: string | null;
  ttlChange?: boolean;
  dnsFilter?: boolean;
  accessPorts?: CustomerAccessPorts | null;
}

const EMPTY_NET: CustomerNetworkFields = {
  pppoeUsername: null,
  onuSerial: null,
  mikrotikConnectionId: null,
  smartoltConnectionId: null,
  networkAccessType: null,
  subnetId: null,
  ipAddress: null,
  macAddress: null,
  cpeModel: null,
  cpeOwnership: null,
  installationPriceCents: null,
  routerIp: null,
  wifiSsid: null,
  ttlChange: false,
  dnsFilter: false,
  accessPorts: null,
};

let ensuredColumn = false;
let hasColumn: boolean | null = null;

async function ensureCustomerNetworkColumn(): Promise<boolean> {
  if (hasColumn !== null) return hasColumn;
  if (!ensuredColumn) {
    ensuredColumn = true;
    try {
      await prisma.$executeRawUnsafe(
        'ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "networkConfig" JSONB;',
      );
      hasColumn = true;
      return true;
    } catch {
      try {
        await prisma.$queryRawUnsafe('SELECT "networkConfig" FROM "Customer" LIMIT 1');
        hasColumn = true;
        return true;
      } catch {
        hasColumn = false;
        return false;
      }
    }
  }
  return false;
}

function normalizeFields(raw: unknown, includeSecrets = false): CustomerNetworkFields {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...EMPTY_NET };
  const obj = raw as Record<string, unknown>;
  const pick = (k: string) =>
    typeof obj[k] === 'string' && (obj[k] as string).trim() ? (obj[k] as string).trim() : null;
  const pickNum = (k: string) =>
    typeof obj[k] === 'number' && Number.isFinite(obj[k]) ? (obj[k] as number) : null;
  const pppEnc = pick('pppoePasswordEnc');
  const wifiEnc = pick('wifiPasswordEnc');
  const rawAccess = pick('networkAccessType');
  const rawOwn = pick('cpeOwnership');

  const base: CustomerNetworkFields = {
    pppoeUsername: pick('pppoeUsername'),
    hasPppoePassword: Boolean(pppEnc),
    onuSerial: pick('onuSerial'),
    mikrotikConnectionId: pick('mikrotikConnectionId'),
    smartoltConnectionId: pick('smartoltConnectionId'),
    networkAccessType:
      rawAccess === 'PPPOE' || rawAccess === 'ARP' || rawAccess === 'STATIC' ? rawAccess : null,
    subnetId: pick('subnetId'),
    ipAddress: pick('ipAddress'),
    macAddress: pick('macAddress'),
    cpeModel: pick('cpeModel'),
    cpeOwnership: rawOwn === 'ISP' || rawOwn === 'CLIENT' ? rawOwn : null,
    installationPriceCents: pickNum('installationPriceCents'),
    routerIp: pick('routerIp'),
    wifiSsid: pick('wifiSsid'),
    hasWifiPassword: Boolean(wifiEnc),
    ttlChange: Boolean(obj.ttlChange),
    dnsFilter: Boolean(obj.dnsFilter),
    accessPorts:
      obj.accessPorts && typeof obj.accessPorts === 'object' && !Array.isArray(obj.accessPorts)
        ? (obj.accessPorts as CustomerAccessPorts)
        : null,
  };
  if (includeSecrets) {
    base.pppoePasswordEnc = pppEnc;
    base.wifiPasswordEnc = wifiEnc;
  }
  return base;
}

export function stripNetworkSecrets(fields: CustomerNetworkFields): CustomerNetworkFields {
  const { pppoePasswordEnc: _p, wifiPasswordEnc: _w, ...rest } = fields;
  return {
    ...rest,
    hasPppoePassword: Boolean(fields.pppoePasswordEnc || fields.hasPppoePassword),
    hasWifiPassword: Boolean(fields.wifiPasswordEnc || fields.hasWifiPassword),
  };
}

export function decryptCustomerSecret(enc?: string | null): string | null {
  if (!enc) return null;
  try {
    return decryptSecret(enc);
  } catch {
    return null;
  }
}

export async function saveCustomerNetworkFields(
  customerId: string,
  patch: CustomerNetworkPatch,
): Promise<CustomerNetworkFields> {
  const existing = await getCustomerNetworkFields(customerId, true);
  const merged: CustomerNetworkFields = {
    pppoeUsername:
      patch.pppoeUsername !== undefined ? patch.pppoeUsername : existing.pppoeUsername,
    pppoePasswordEnc:
      patch.pppoePassword !== undefined
        ? patch.pppoePassword
          ? encryptSecret(patch.pppoePassword)
          : null
        : existing.pppoePasswordEnc ?? null,
    onuSerial: patch.onuSerial !== undefined ? patch.onuSerial : existing.onuSerial,
    mikrotikConnectionId:
      patch.mikrotikConnectionId !== undefined
        ? patch.mikrotikConnectionId
        : existing.mikrotikConnectionId,
    smartoltConnectionId:
      patch.smartoltConnectionId !== undefined
        ? patch.smartoltConnectionId
        : existing.smartoltConnectionId,
    networkAccessType:
      patch.networkAccessType !== undefined
        ? patch.networkAccessType
        : existing.networkAccessType,
    subnetId: patch.subnetId !== undefined ? patch.subnetId : existing.subnetId,
    ipAddress: patch.ipAddress !== undefined ? patch.ipAddress : existing.ipAddress,
    macAddress: patch.macAddress !== undefined ? patch.macAddress : existing.macAddress,
    cpeModel: patch.cpeModel !== undefined ? patch.cpeModel : existing.cpeModel,
    cpeOwnership: patch.cpeOwnership !== undefined ? patch.cpeOwnership : existing.cpeOwnership,
    installationPriceCents:
      patch.installationPriceCents !== undefined
        ? patch.installationPriceCents
        : existing.installationPriceCents,
    routerIp: patch.routerIp !== undefined ? patch.routerIp : existing.routerIp,
    wifiSsid: patch.wifiSsid !== undefined ? patch.wifiSsid : existing.wifiSsid,
    wifiPasswordEnc:
      patch.wifiPassword !== undefined
        ? patch.wifiPassword
          ? encryptSecret(patch.wifiPassword)
          : null
        : existing.wifiPasswordEnc ?? null,
    ttlChange: patch.ttlChange !== undefined ? patch.ttlChange : existing.ttlChange,
    dnsFilter: patch.dnsFilter !== undefined ? patch.dnsFilter : existing.dnsFilter,
    accessPorts: patch.accessPorts !== undefined ? patch.accessPorts : existing.accessPorts,
  };

  const canUseColumn = await ensureCustomerNetworkColumn();
  if (canUseColumn) {
    try {
      await prisma.$executeRawUnsafe(
        'UPDATE "Customer" SET "networkConfig" = $1::jsonb WHERE "id" = $2',
        JSON.stringify(merged),
        customerId,
      );
      return stripNetworkSecrets(merged);
    } catch {
      hasColumn = false;
    }
  }

  const scopeKey = `cnet:${customerId}`;
  await prisma.tenantWorkspaceConfig.upsert({
    where: { scopeKey },
    create: { scopeKey, automationConfig: merged as object },
    update: { automationConfig: merged as object },
  });
  return stripNetworkSecrets(merged);
}

export async function assignCustomerIpHost(params: {
  tenantId: string | null;
  customerId: string;
  subnetId: string | null;
  ipAddress: string | null;
  macAddress?: string | null;
  pppoeUsername?: string | null;
}): Promise<{ assignedIp: string | null; error?: string }> {
  const { customerId, subnetId, ipAddress, macAddress, pppoeUsername } = params;

  // Release any previous host assigned to this customer if changing/clearing
  const prevHosts = await prisma.networkHost.findMany({
    where: { customerId },
    select: { id: true, subnetId: true, ipAddress: true },
  });

  if (!subnetId || !ipAddress) {
    if (prevHosts.length > 0) {
      await prisma.networkHost.updateMany({
        where: { customerId },
        data: { status: 'AVAILABLE', customerId: null, pppoeUsername: null, label: null },
      });
    }
    return { assignedIp: null };
  }

  const target = await prisma.networkHost.findFirst({
    where: { subnetId, ipAddress },
  });
  if (!target) {
    return { assignedIp: null, error: `La IP ${ipAddress} no pertenece a la subred seleccionada.` };
  }
  if (target.customerId && target.customerId !== customerId) {
    return { assignedIp: null, error: `La IP ${ipAddress} ya está asignada a otro cliente.` };
  }
  if (target.status === 'EXCLUDED') {
    return { assignedIp: null, error: `La IP ${ipAddress} está excluida y no puede asignarse.` };
  }

  const releaseIds = prevHosts.filter((h) => h.id !== target.id).map((h) => h.id);
  if (releaseIds.length > 0) {
    await prisma.networkHost.updateMany({
      where: { id: { in: releaseIds } },
      data: { status: 'AVAILABLE', customerId: null, pppoeUsername: null, label: null },
    });
  }

  await prisma.networkHost.update({
    where: { id: target.id },
    data: {
      status: 'ASSIGNED',
      customerId,
      macAddress: macAddress ?? target.macAddress,
      pppoeUsername: pppoeUsername ?? target.pppoeUsername,
    },
  });

  return { assignedIp: target.ipAddress };
}

export async function getCustomerNetworkFields(
  customerId: string,
  includeSecrets = false,
): Promise<CustomerNetworkFields> {
  const map = await getCustomerNetworkFieldsMap([customerId], includeSecrets);
  return map.get(customerId) ?? { ...EMPTY_NET };
}

export async function getCustomerNetworkFieldsMap(
  customerIds: string[],
  includeSecrets = false,
): Promise<Map<string, CustomerNetworkFields>> {
  const out = new Map<string, CustomerNetworkFields>();
  if (customerIds.length === 0) return out;

  const canUseColumn = await ensureCustomerNetworkColumn();
  if (canUseColumn) {
    try {
      const rows = await prisma.$queryRawUnsafe<Array<{ id: string; networkConfig: unknown }>>(
        'SELECT "id", "networkConfig" FROM "Customer" WHERE "id" = ANY($1::text[])',
        customerIds,
      );
      for (const r of rows) {
        if (r.networkConfig) {
          out.set(r.id, normalizeFields(r.networkConfig, includeSecrets));
        }
      }
      return out;
    } catch {
      hasColumn = false;
    }
  }

  const keys = customerIds.map((id) => `cnet:${id}`);
  const rows = await prisma.tenantWorkspaceConfig.findMany({
    where: { scopeKey: { in: keys } },
    select: { scopeKey: true, automationConfig: true },
  });
  for (const r of rows) {
    const id = r.scopeKey.replace(/^cnet:/, '');
    out.set(id, normalizeFields(r.automationConfig, includeSecrets));
  }
  return out;
}

export function extractOnuSerialFromNotes(notes?: string | null): string | null {
  if (!notes) return null;
  const match = notes.match(/Importado desde SmartOLT\s*\(\s*([A-Z0-9_-]{6,32})/i);
  return match?.[1]?.trim() || null;
}

export async function attachCustomerNetworkFields<T extends { id: string; notes?: string | null }>(
  customers: T[],
): Promise<Array<T & CustomerNetworkFields>> {
  if (customers.length === 0) return [];
  const map = await getCustomerNetworkFieldsMap(customers.map((c) => c.id), false);
  return customers.map((c) => {
    const net = map.get(c.id) ?? EMPTY_NET;
    return {
      ...c,
      ...net,
      onuSerial: net.onuSerial ?? extractOnuSerialFromNotes(c.notes),
    };
  });
}
