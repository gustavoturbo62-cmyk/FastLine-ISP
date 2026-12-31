export interface SubnetInfo {
  networkAddress: string;
  networkInt: number;
  broadcastAddress: string;
  broadcastInt: number;
  mask: string;
  prefix: number;
  firstHost: string;
  firstHostInt: number;
  lastHost: string;
  lastHostInt: number;
  totalAddresses: number;
  usableCount: number;
}

export interface GeneratedHostEntry {
  ipAddress: string;
  ipInt: bigint;
  status: 'AVAILABLE' | 'EXCLUDED';
  isNetworkOrBroadcast: boolean;
  excludeReason: string | null;
}

export const MIN_GENERATED_PREFIX = 20; // max 4096 hosts per subnet
export const MAX_GENERATED_PREFIX = 32;

export function isValidIpv4(ip: string): boolean {
  const trimmed = ip.trim();
  const parts = trimmed.split('.');
  if (parts.length !== 4) return false;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return false;
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return false;
    if (part.length > 1 && part.startsWith('0')) return false;
  }
  return true;
}

export function ipv4ToInt(ip: string): number {
  if (!isValidIpv4(ip)) {
    throw new Error(`Dirección IPv4 inválida: "${ip}"`);
  }
  const [a, b, c, d] = ip.trim().split('.').map(Number);
  return (((a << 24) >>> 0) + ((b << 16) >>> 0) + ((c << 8) >>> 0) + d) >>> 0;
}

export function intToIpv4(num: number): string {
  const n = num >>> 0;
  return [
    (n >>> 24) & 0xff,
    (n >>> 16) & 0xff,
    (n >>> 8) & 0xff,
    n & 0xff,
  ].join('.');
}

export function prefixToMaskInt(prefix: number): number {
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) {
    throw new Error(`Prefijo CIDR inválido: /${prefix}`);
  }
  if (prefix === 0) return 0;
  return (0xffffffff << (32 - prefix)) >>> 0;
}

export function calculateSubnetInfo(
  networkId: string,
  prefix: number,
  includeNetworkAndBroadcast = false,
): SubnetInfo {
  if (!Number.isInteger(prefix) || prefix < 1 || prefix > 32) {
    throw new Error(`Prefijo CIDR inválido: /${prefix}. Debe estar entre /1 y /32.`);
  }
  const rawInt = ipv4ToInt(networkId);
  const maskInt = prefixToMaskInt(prefix);
  const networkInt = (rawInt & maskInt) >>> 0;
  const totalAddresses = Math.pow(2, 32 - prefix);
  const broadcastInt = (networkInt + totalAddresses - 1) >>> 0;

  let firstHostInt: number;
  let lastHostInt: number;

  if (prefix >= 31 || includeNetworkAndBroadcast) {
    firstHostInt = networkInt;
    lastHostInt = broadcastInt;
  } else {
    firstHostInt = (networkInt + 1) >>> 0;
    lastHostInt = (broadcastInt - 1) >>> 0;
  }

  const usableCount = Math.max(0, lastHostInt - firstHostInt + 1);

  return {
    networkAddress: intToIpv4(networkInt),
    networkInt,
    broadcastAddress: intToIpv4(broadcastInt),
    broadcastInt,
    mask: intToIpv4(maskInt),
    prefix,
    firstHost: intToIpv4(firstHostInt),
    firstHostInt,
    lastHost: intToIpv4(lastHostInt),
    lastHostInt,
    totalAddresses,
    usableCount,
  };
}

export function subnetsOverlap(
  aNet: string,
  aPrefix: number,
  bNet: string,
  bPrefix: number,
): boolean {
  const a = calculateSubnetInfo(aNet, aPrefix, true);
  const b = calculateSubnetInfo(bNet, bPrefix, true);
  return a.networkInt <= b.broadcastInt && b.networkInt <= a.broadcastInt;
}

export function isIpInSubnet(
  ip: string,
  networkId: string,
  prefix: number,
  includeNetworkAndBroadcast = true,
): boolean {
  if (!isValidIpv4(ip)) return false;
  const info = calculateSubnetInfo(networkId, prefix, includeNetworkAndBroadcast);
  const ipInt = ipv4ToInt(ip);
  return ipInt >= info.firstHostInt && ipInt <= info.lastHostInt;
}

export function generateSubnetHosts(
  networkId: string,
  prefix: number,
  includeNetworkAndBroadcast = false,
  gatewayIp?: string | null,
): { info: SubnetInfo; hosts: GeneratedHostEntry[] } {
  if (!Number.isInteger(prefix) || prefix < MIN_GENERATED_PREFIX || prefix > MAX_GENERATED_PREFIX) {
    throw new Error(
      `Prefijo no soportado para generación automática (/${prefix}). Usa entre /${MIN_GENERATED_PREFIX} (4096 IPs) y /${MAX_GENERATED_PREFIX}.`,
    );
  }

  const info = calculateSubnetInfo(networkId, prefix, includeNetworkAndBroadcast);
  const cleanGw = gatewayIp?.trim() || null;
  let gwInt: number | null = null;
  if (cleanGw) {
    if (!isValidIpv4(cleanGw)) {
      throw new Error(`Puerta de enlace (Gateway) inválida: "${cleanGw}"`);
    }
    gwInt = ipv4ToInt(cleanGw);
    if (gwInt < info.networkInt || gwInt > info.broadcastInt) {
      throw new Error(
        `La puerta de enlace ${cleanGw} no pertenece a la subred ${info.networkAddress}/${prefix}.`,
      );
    }
  }

  const hosts: GeneratedHostEntry[] = [];
  for (let current = info.firstHostInt; current <= info.lastHostInt; current++) {
    const isNetOrBcast =
      prefix <= 30 && (current === info.networkInt || current === info.broadcastInt);
    const isGw = gwInt !== null && current === gwInt;
    hosts.push({
      ipAddress: intToIpv4(current),
      ipInt: BigInt(current >>> 0),
      status: isGw ? 'EXCLUDED' : 'AVAILABLE',
      isNetworkOrBroadcast: isNetOrBcast,
      excludeReason: isGw ? 'Puerta de enlace (Gateway)' : null,
    });
  }

  return { info, hosts };
}

export function expandIpRange(fromIp: string, toIp: string, maxCount = 1024): string[] {
  const start = ipv4ToInt(fromIp);
  const end = ipv4ToInt(toIp);
  if (end < start) {
    throw new Error('La IP final debe ser mayor o igual a la IP inicial.');
  }
  const count = end - start + 1;
  if (count > maxCount) {
    throw new Error(`El rango excede el máximo permitido (${maxCount} IPs por operación).`);
  }
  const out: string[] = [];
  for (let cur = start; cur <= end; cur++) {
    out.push(intToIpv4(cur));
  }
  return out;
}

export function formatSpeedLimitKbps(kbps?: number | null): string | null {
  if (!kbps || kbps <= 0) return null;
  if (kbps % 1000 === 0) return `${kbps / 1000}M`;
  return `${kbps}k`;
}

export function buildMikroTikRateLimit(params: {
  uploadKbps?: number | null;
  downloadKbps?: number | null;
  burstLimitUpKbps?: number | null;
  burstLimitDownKbps?: number | null;
  burstThresholdUpKbps?: number | null;
  burstThresholdDownKbps?: number | null;
  burstTimeUpSec?: number | null;
  burstTimeDownSec?: number | null;
}): string | null {
  const up = formatSpeedLimitKbps(params.uploadKbps);
  const down = formatSpeedLimitKbps(params.downloadKbps);
  if (!up && !down) return null;
  const maxLimit = `${up || '0'}/${down || '0'}`;

  const bUp = formatSpeedLimitKbps(params.burstLimitUpKbps);
  const bDown = formatSpeedLimitKbps(params.burstLimitDownKbps);
  if (bUp || bDown) {
    const burstLimit = `${bUp || up || '0'}/${bDown || down || '0'}`;
    const tUp = formatSpeedLimitKbps(params.burstThresholdUpKbps) || up || '0';
    const tDown = formatSpeedLimitKbps(params.burstThresholdDownKbps) || down || '0';
    const timeUp = params.burstTimeUpSec && params.burstTimeUpSec > 0 ? params.burstTimeUpSec : 8;
    const timeDown =
      params.burstTimeDownSec && params.burstTimeDownSec > 0 ? params.burstTimeDownSec : 8;
    return `${maxLimit} ${burstLimit} ${tUp}/${tDown} ${timeUp}s/${timeDown}s`;
  }

  return maxLimit;
}
