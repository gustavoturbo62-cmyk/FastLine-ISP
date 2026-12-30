import https from 'node:https';
import http from 'node:http';

const httpsAgent = new https.Agent({ keepAlive: true, keepAliveMsecs: 15000, maxSockets: 3, timeout: 45000 });
const httpAgent = new http.Agent({ keepAlive: true, maxSockets: 3, timeout: 45000 });

export interface SmartOltOltItem {
  id: string;
  name: string;
  ip?: string;
  hardware_version?: string;
  uptime?: string;
  env_temp?: string;
  telnet_port?: string;
  snmp_port?: string;
}

export interface SmartOltUnconfiguredOnu {
  pon_type: string;
  board: string;
  port: string;
  onu: string;
  sn: string;
  onu_type_name: string;
  onu_type_id: string;
  olt_id: string;
  olt_name?: string;
}

export interface SmartOltPonOutage {
  pon: string;
  downCount: number;
  losCount: number;
  powerFailCount: number;
  totalCount: number;
}

export type SmartOltOnuAction = 'reboot' | 'resync' | 'disable' | 'enable' | 'delete';

export function normalizeSmartOltBaseUrl(subdomainOrUrl: string): string {
  const raw = String(subdomainOrUrl || '').trim().replace(/\/+$/, '');
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) {
    return raw.endsWith('/api') ? raw : `${raw}/api`;
  }
  const host = raw.includes('.') ? raw : `${raw}.smartolt.com`;
  return `https://${host}/api`;
}

export function parseSmartOltNameAndDni(rawName: string): { fullName: string; dni: string | null } {
  const trimmed = String(rawName || '').trim();
  const match = trimmed.match(/^(.*?)[-\s_]+(\d{8,11})$/);
  if (match && match[1].trim().length >= 2) {
    return {
      fullName: match[1].trim().replace(/\s+/g, ' '),
      dni: match[2],
    };
  }
  return { fullName: trimmed, dni: null };
}

function smartOltRequest(
  baseUrl: string,
  apiKey: string,
  endpointPath: string,
  timeoutMs = 20000,
  options?: { method?: 'GET' | 'POST'; form?: Record<string, string | number | undefined | null> },
): Promise<any> {
  return new Promise((resolve, reject) => {
    const cleanBase = normalizeSmartOltBaseUrl(baseUrl);
    if (!cleanBase) {
      reject(new Error('URL o subdominio de SmartOLT no configurado.'));
      return;
    }
    if (!apiKey) {
      reject(new Error('API Key (X-Token) de SmartOLT no configurada.'));
      return;
    }

    const method = options?.method || 'GET';
    let payload = '';
    if (method === 'POST' && options?.form) {
      const params = new URLSearchParams();
      for (const [k, v] of Object.entries(options.form)) {
        if (v !== undefined && v !== null && String(v) !== '') {
          params.append(k, String(v));
        }
      }
      payload = params.toString();
    }

    const fullUrl = new URL(`${cleanBase}${endpointPath.startsWith('/') ? endpointPath : `/${endpointPath}`}`);
    const isHttps = fullUrl.protocol === 'https:';
    const lib = isHttps ? https : http;

    const headers: Record<string, string | number> = {
      'X-Token': apiKey.trim(),
      Accept: 'application/json',
      'User-Agent': 'FASTLINE/1.0',
    };
    if (method === 'POST') {
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
      headers['Content-Length'] = Buffer.byteLength(payload);
    }

    const req = lib.request(
      {
        hostname: fullUrl.hostname,
        port: fullUrl.port || (isHttps ? 443 : 80),
        path: `${fullUrl.pathname}${fullUrl.search}`,
        method,
        family: 4,
        agent: isHttps ? httpsAgent : httpAgent,
        headers,
        timeout: timeoutMs,
      },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          if (res.statusCode === 429) {
            reject(new Error('Límite de peticiones de SmartOLT alcanzado (HTTP 429). Espera unos minutos.'));
            return;
          }
          let parsed: any = {};
          try {
            parsed = body ? JSON.parse(body) : {};
          } catch {
            reject(new Error(`Respuesta inválida de SmartOLT (HTTP ${res.statusCode}).`));
            return;
          }
          if ((res.statusCode || 500) >= 400 || parsed?.status === false) {
            reject(new Error(parsed?.error || parsed?.message || `Error SmartOLT (HTTP ${res.statusCode}).`));
            return;
          }
          resolve(parsed);
        });
      },
    );

    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Tiempo de espera agotado al conectar con SmartOLT.'));
    });

    req.on('error', (err) => {
      reject(new Error(`Error de red con SmartOLT: ${err.message}`));
    });

    if (method === 'POST' && payload) {
      req.write(payload);
    }
    req.end();
  });
}

function classifySignal(rxRaw?: string): { quality: 'optimal' | 'warning' | 'critical' | 'unknown'; label: string } {
  const num = Number(String(rxRaw || '').replace(/[^\d.-]/g, ''));
  if (!Number.isFinite(num) || rxRaw === '' || rxRaw === undefined) {
    return { quality: 'unknown', label: 'Sin señal' };
  }
  if (num >= -24 && num <= -8) return { quality: 'optimal', label: 'Óptima' };
  if (num >= -27 && num < -24) return { quality: 'warning', label: 'Aceptable' };
  return { quality: 'critical', label: 'Crítica' };
}

export async function testSmartOltConnection(baseUrl: string, apiKey: string) {
  const data = await smartOltRequest(baseUrl, apiKey, '/system/get_olts', 20000);
  const olts: SmartOltOltItem[] = Array.isArray(data?.response) ? data.response : [];
  return {
    ok: true,
    count: olts.length,
    olts,
    message: `Conectado a SmartOLT (${olts.length} OLT${olts.length === 1 ? '' : 's'})`,
  };
}

export async function getSmartOltOlts(baseUrl: string, apiKey: string): Promise<SmartOltOltItem[]> {
  const data = await smartOltRequest(baseUrl, apiKey, '/system/get_olts', 15000);
  return Array.isArray(data?.response) ? data.response : [];
}

export async function getSmartOltZones(baseUrl: string, apiKey: string): Promise<Array<{ id: string; name: string }>> {
  const data = await smartOltRequest(baseUrl, apiKey, '/system/get_zones', 15000).catch(() => ({ response: [] }));
  return Array.isArray(data?.response) ? data.response : [];
}

export async function getSmartOltSpeedProfiles(
  baseUrl: string,
  apiKey: string,
): Promise<Array<{ id: string; name: string; speed?: string; direction?: string }>> {
  const data = await smartOltRequest(baseUrl, apiKey, '/system/get_speed_profiles', 15000).catch(() => ({ response: [] }));
  return Array.isArray(data?.response) ? data.response : [];
}

export async function getSmartOltUnconfigured(baseUrl: string, apiKey: string): Promise<SmartOltUnconfiguredOnu[]> {
  const data = await smartOltRequest(baseUrl, apiKey, '/onu/unconfigured_onus', 15000);
  return Array.isArray(data?.response) ? data.response : [];
}

export async function getSmartOltOnuDetails(baseUrl: string, apiKey: string, externalId: string) {
  const safeId = encodeURIComponent(externalId.trim());
  const [infoRes, signalRes] = await Promise.all([
    smartOltRequest(baseUrl, apiKey, `/onu/get_onu_full_status_info/${safeId}`, 20000).catch(() => null),
    smartOltRequest(baseUrl, apiKey, `/onu/get_onu_signal/${safeId}`, 15000).catch(() => null),
  ]);
  return {
    externalId,
    info: infoRes?.full_status_json ?? infoRes?.response ?? infoRes ?? null,
    signal: signalRes?.onu_signal_value ?? signalRes?.response ?? signalRes ?? null,
  };
}

export async function performSmartOltOnuAction(
  baseUrl: string,
  apiKey: string,
  externalId: string,
  action: SmartOltOnuAction,
) {
  const safeId = encodeURIComponent(externalId.trim());
  const pathMap: Record<SmartOltOnuAction, string> = {
    reboot: `/onu/reboot/${safeId}`,
    resync: `/onu/resync_config/${safeId}`,
    disable: `/onu/disable/${safeId}`,
    enable: `/onu/enable/${safeId}`,
    delete: `/onu/delete/${safeId}`,
  };
  return smartOltRequest(baseUrl, apiKey, pathMap[action], 25000, { method: 'POST' });
}

export async function authorizeSmartOltOnu(
  baseUrl: string,
  apiKey: string,
  payload: {
    oltId: string;
    ponType: string;
    board: string;
    port: string;
    sn: string;
    onuType: string;
    onuMode?: 'Bridging' | 'Routing';
    vlan: string;
    zone: string;
    name: string;
    downloadSpeedProfileName?: string;
    uploadSpeedProfileName?: string;
    addressOrComment?: string;
  },
) {
  return smartOltRequest(baseUrl, apiKey, '/onu/authorize_onu', 30000, {
    method: 'POST',
    form: {
      olt_id: payload.oltId,
      pon_type: payload.ponType || 'gpon',
      board: payload.board,
      port: payload.port,
      sn: payload.sn,
      onu_type: payload.onuType,
      onu_mode: payload.onuMode || 'Routing',
      vlan: payload.vlan,
      zone: payload.zone,
      name: payload.name,
      download_speed_profile_name: payload.downloadSpeedProfileName,
      upload_speed_profile_name: payload.uploadSpeedProfileName,
      address_or_comment: payload.addressOrComment,
    },
  });
}

export async function getSmartOltOnusOverview(baseUrl: string, apiKey: string) {
  const [detailsRes, statusRes] = await Promise.all([
    smartOltRequest(baseUrl, apiKey, '/onu/get_all_onus_details', 25000),
    smartOltRequest(baseUrl, apiKey, '/onu/get_onus_statuses', 20000).catch(() => ({ response: [] })),
  ]);

  const rawDetails: any[] = Array.isArray(detailsRes?.onus)
    ? detailsRes.onus
    : Array.isArray(detailsRes?.response)
    ? detailsRes.response
    : [];
  const rawStatuses: any[] = Array.isArray(statusRes?.response) ? statusRes.response : [];

  const statusMap = new Map<string, any>();
  for (const s of rawStatuses) {
    const key = String(s?.unique_external_id || s?.sn || '').trim();
    if (key) statusMap.set(key, s);
  }

  let online = 0;
  let los = 0;
  let powerFail = 0;
  let offline = 0;
  let criticalSignal = 0;

  const ponBuckets = new Map<string, { los: number; powerFail: number; total: number }>();

  const onus = rawDetails.slice(0, 1000).map((o) => {
    const extId = String(o?.unique_external_id || '').trim();
    const sn = String(o?.sn || '').trim();
    const st = statusMap.get(extId) || statusMap.get(sn) || {};
    const statusText = String(st?.status || o?.status || 'Unknown');
    const rxPower = String(st?.signal_1310 || o?.signal_1310 || st?.rx_power || o?.rx_power || '');
    const sig = classifySignal(rxPower);
    const board = String(o?.board || '');
    const port = String(o?.port || '');
    const ponKey = board && port ? `${board}/${port}` : '—';
    const nameStr = String(o?.name || sn || extId);
    const parsed = parseSmartOltNameAndDni(nameStr);

    const low = statusText.toLowerCase();
    const bucket = ponBuckets.get(ponKey) || { los: 0, powerFail: 0, total: 0 };
    bucket.total += 1;
    if (low.includes('online')) online++;
    else if (low.includes('los')) {
      los++;
      bucket.los += 1;
    } else if (low.includes('power')) {
      powerFail++;
      bucket.powerFail += 1;
    } else offline++;
    ponBuckets.set(ponKey, bucket);

    if (sig.quality === 'critical') criticalSignal++;

    return {
      externalId: extId,
      sn,
      name: nameStr,
      dni: parsed.dni,
      oltName: String(o?.olt_name || o?.olt_id || ''),
      board,
      port,
      zone: String(o?.zone_name || o?.zone || ''),
      odb: String(o?.odb_name || o?.odb || ''),
      vlan: String(o?.vlan || ''),
      mode: String(o?.mode || ''),
      status: statusText,
      rxPower,
      signalQuality: sig.quality,
      signalLabel: sig.label,
    };
  });

  const ponOutages: SmartOltPonOutage[] = [];
  for (const [pon, counts] of ponBuckets.entries()) {
    const downCount = counts.los + counts.powerFail;
    if (pon !== '—' && downCount >= 3) {
      ponOutages.push({
        pon,
        downCount,
        losCount: counts.los,
        powerFailCount: counts.powerFail,
        totalCount: counts.total,
      });
    }
  }
  ponOutages.sort((a, b) => b.downCount - a.downCount);

  return {
    stats: {
      total: rawDetails.length,
      online,
      los,
      powerFail,
      offline,
      criticalSignal,
    },
    ponOutages,
    onus,
  };
}
