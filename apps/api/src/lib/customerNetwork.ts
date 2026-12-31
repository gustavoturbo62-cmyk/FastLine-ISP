import { prisma } from './prisma.js';

export interface CustomerNetworkFields {
  pppoeUsername: string | null;
  onuSerial: string | null;
  mikrotikConnectionId: string | null;
  smartoltConnectionId: string | null;
}

const EMPTY_NET: CustomerNetworkFields = {
  pppoeUsername: null,
  onuSerial: null,
  mikrotikConnectionId: null,
  smartoltConnectionId: null,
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

function normalizeFields(raw: unknown): CustomerNetworkFields {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...EMPTY_NET };
  const obj = raw as Record<string, unknown>;
  const pick = (k: string) =>
    typeof obj[k] === 'string' && obj[k].trim() ? obj[k].trim() : null;
  return {
    pppoeUsername: pick('pppoeUsername'),
    onuSerial: pick('onuSerial'),
    mikrotikConnectionId: pick('mikrotikConnectionId'),
    smartoltConnectionId: pick('smartoltConnectionId'),
  };
}

export async function saveCustomerNetworkFields(
  customerId: string,
  patch: Partial<CustomerNetworkFields>,
): Promise<CustomerNetworkFields> {
  const existing = await getCustomerNetworkFields(customerId);
  const merged: CustomerNetworkFields = {
    pppoeUsername:
      patch.pppoeUsername !== undefined ? patch.pppoeUsername : existing.pppoeUsername,
    onuSerial: patch.onuSerial !== undefined ? patch.onuSerial : existing.onuSerial,
    mikrotikConnectionId:
      patch.mikrotikConnectionId !== undefined
        ? patch.mikrotikConnectionId
        : existing.mikrotikConnectionId,
    smartoltConnectionId:
      patch.smartoltConnectionId !== undefined
        ? patch.smartoltConnectionId
        : existing.smartoltConnectionId,
  };

  const canUseColumn = await ensureCustomerNetworkColumn();
  if (canUseColumn) {
    try {
      await prisma.$executeRawUnsafe(
        'UPDATE "Customer" SET "networkConfig" = $1::jsonb WHERE "id" = $2',
        JSON.stringify(merged),
        customerId,
      );
      return merged;
    } catch {
      hasColumn = false;
    }
  }

  // Universal fallback using existing TenantWorkspaceConfig table (zero DDL required)
  const scopeKey = `cnet:${customerId}`;
  await prisma.tenantWorkspaceConfig.upsert({
    where: { scopeKey },
    create: { scopeKey, automationConfig: merged as object },
    update: { automationConfig: merged as object },
  });
  return merged;
}

export async function getCustomerNetworkFields(customerId: string): Promise<CustomerNetworkFields> {
  const map = await getCustomerNetworkFieldsMap([customerId]);
  return map.get(customerId) ?? { ...EMPTY_NET };
}

export async function getCustomerNetworkFieldsMap(
  customerIds: string[],
): Promise<Map<string, CustomerNetworkFields>> {
  const out = new Map<string, CustomerNetworkFields>();
  if (customerIds.length === 0) return out;

  const canUseColumn = await ensureCustomerNetworkColumn();
  if (canUseColumn) {
    try {
      const rows = await prisma.$queryRawUnsafe<
        Array<{ id: string; networkConfig: unknown }>
      >(
        'SELECT "id", "networkConfig" FROM "Customer" WHERE "id" = ANY($1::text[])',
        customerIds,
      );
      for (const r of rows) {
        if (r.networkConfig) {
          out.set(r.id, normalizeFields(r.networkConfig));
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
    out.set(id, normalizeFields(r.automationConfig));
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
  const map = await getCustomerNetworkFieldsMap(customers.map((c) => c.id));
  return customers.map((c) => {
    const net = map.get(c.id) ?? EMPTY_NET;
    return {
      ...c,
      ...net,
      onuSerial: net.onuSerial ?? extractOnuSerialFromNotes(c.notes),
    };
  });
}
