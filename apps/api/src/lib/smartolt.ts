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

export function normalizeSmartOltBaseUrl(subdomainOrUrl: string): string {
  const raw = String(subdomainOrUrl || '').trim().replace(/\/+$/, '');
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) {
    return raw.endsWith('/api') ? raw : `${raw}/api`;
  }
  const host = raw.includes('.') ? raw : `${raw}.smartolt.com`;
  return `https://${host}/api`;
}

function smartOltRequest(
  baseUrl: string,
  apiKey: string,
  endpointPath: string,
  timeoutMs = 20000,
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

    const fullUrl = new URL(`${cleanBase}${endpointPath.startsWith('/') ? endpointPath : `/${endpointPath}`}`);
    const isHttps = fullUrl.protocol === 'https:';
    const lib = isHttps ? https : http;

    const req = lib.request(
      {
        hostname: fullUrl.hostname,
        port: fullUrl.port || (isHttps ? 443 : 80),
        path: `${fullUrl.pathname}${fullUrl.search}`,
        method: 'GET',
        family: 4,
        agent: isHttps ? httpsAgent : httpAgent,
        headers: {
          'X-Token': apiKey.trim(),
          Accept: 'application/json',
          'User-Agent': 'FASTLINE/1.0',
        },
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

export async function getSmartOltUnconfigured(baseUrl: string, apiKey: string): Promise<SmartOltUnconfiguredOnu[]> {
  const data = await smartOltRequest(baseUrl, apiKey, '/onu/unconfigured_onus', 15000);
  return Array.isArray(data?.response) ? data.response : [];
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

  const onus = rawDetails.slice(0, 500).map((o) => {
    const extId = String(o?.unique_external_id || '').trim();
    const sn = String(o?.sn || '').trim();
    const st = statusMap.get(extId) || statusMap.get(sn) || {};
    const statusText = String(st?.status || o?.status || 'Unknown');
    const rxPower = String(st?.signal_1310 || o?.signal_1310 || st?.rx_power || o?.rx_power || '');
    const sig = classifySignal(rxPower);

    const low = statusText.toLowerCase();
    if (low.includes('online')) online++;
    else if (low.includes('los')) los++;
    else if (low.includes('power')) powerFail++;
    else offline++;
    if (sig.quality === 'critical') criticalSignal++;

    return {
      externalId: extId,
      sn,
      name: String(o?.name || sn || extId),
      oltName: String(o?.olt_name || o?.olt_id || ''),
      board: String(o?.board || ''),
      port: String(o?.port || ''),
      zone: String(o?.zone_name || o?.zone || ''),
      odb: String(o?.odb_name || o?.odb || ''),
      status: statusText,
      rxPower,
      signalQuality: sig.quality,
      signalLabel: sig.label,
    };
  });

  return {
    stats: {
      total: rawDetails.length,
      online,
      los,
      powerFail,
      offline,
      criticalSignal,
    },
    onus,
  };
}
