import { prisma } from './prisma.js';
import { getCustomerNetworkFieldsMap } from './customerNetwork.js';

export function isSmartOltApiConnection(conn: {
  slug?: string | null;
  name?: string | null;
  baseUrl?: string | null;
  extraConfig?: unknown;
}): boolean {
  const extra =
    conn.extraConfig && typeof conn.extraConfig === 'object' && !Array.isArray(conn.extraConfig)
      ? (conn.extraConfig as Record<string, unknown>)
      : {};
  const kind = String(extra.networkKind || '').toLowerCase();
  const s = (conn.slug || '').toLowerCase();
  const n = (conn.name || '').toLowerCase();
  const b = (conn.baseUrl || '').toLowerCase();
  return (
    kind === 'smartolt' ||
    s.includes('smartolt') ||
    n.includes('smartolt') ||
    b.includes('smartolt.com')
  );
}

/**
 * Deletes customers in the system that were automatically synced from this SmartOLT connection.
 * Does NOT touch manually created customers or customers synced from a different OLT connection.
 */
export async function deleteSmartOltSyncedCustomers(
  conn: {
    id: string;
    slug?: string | null;
    name?: string | null;
    baseUrl?: string | null;
    extraConfig?: unknown;
  },
  fallbackTenantId?: string | null,
): Promise<number> {
  if (!isSmartOltApiConnection(conn)) return 0;

  const extra =
    conn.extraConfig && typeof conn.extraConfig === 'object' && !Array.isArray(conn.extraConfig)
      ? (conn.extraConfig as Record<string, unknown>)
      : {};
  const tenantId =
    typeof extra.tenantId === 'string' && extra.tenantId.trim()
      ? extra.tenantId.trim()
      : (fallbackTenantId ?? null);

  const candidates = await prisma.customer.findMany({
    where: {
      ...(tenantId ? { tenantId } : {}),
      notes: { startsWith: 'Importado desde SmartOLT' },
    },
    select: { id: true },
  });

  if (candidates.length === 0) return 0;

  const netMap = await getCustomerNetworkFieldsMap(
    candidates.map((c) => c.id),
    false,
  );

  const toDeleteIds = candidates
    .filter((c) => {
      const net = netMap.get(c.id);
      return !net?.smartoltConnectionId || net.smartoltConnectionId === conn.id;
    })
    .map((c) => c.id);

  if (toDeleteIds.length === 0) return 0;

  const res = await prisma.customer.deleteMany({
    where: {
      id: { in: toDeleteIds },
      ...(tenantId ? { tenantId } : {}),
    },
  });

  return res.count;
}
