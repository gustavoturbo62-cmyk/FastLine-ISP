import net from 'node:net';
import tls from 'node:tls';

export interface MikroTikConfig {
  name: string;
  host: string;
  port: number;
  username: string;
  password: string;
  useSsl?: boolean;
}

export interface MikroTikTestResult {
  success: boolean;
  status: 'online' | 'offline';
  latencyMs: number;
  message: string;
  details: Record<string, any>;
}

/**
 * Parsea la configuración de MikroTik guardada en ApiConnection:
 * - baseUrl: "192.168.88.1:8728" | "host:8729" | "https://host:8729"
 * - apiKey (decrypted): "usuario:contraseña" (o apiSecret para password)
 */
export function parseMikroTikConnection(conn: {
  name: string;
  baseUrl?: string | null;
  apiKey?: string | null;
  apiSecret?: string | null;
}): MikroTikConfig {
  const rawUrl = String(conn.baseUrl || '')
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/^tcp:\/\//i, '')
    .replace(/\/.*$/, '');

  let host = rawUrl;
  let port = 8728;
  const lastColon = rawUrl.lastIndexOf(':');
  if (lastColon > 0 && /^\d+$/.test(rawUrl.slice(lastColon + 1))) {
    host = rawUrl.slice(0, lastColon).trim();
    port = Number(rawUrl.slice(lastColon + 1)) || 8728;
  }

  const rawKey = String(conn.apiKey || '').trim();
  const rawSecret = String(conn.apiSecret || '');
  let username = 'admin';
  let password = '';

  if (rawSecret) {
    username = rawKey || 'admin';
    password = rawSecret;
  } else {
    const sepIdx = rawKey.indexOf(':');
    username = sepIdx >= 0 ? rawKey.slice(0, sepIdx).trim() || 'admin' : rawKey || 'admin';
    password = sepIdx >= 0 ? rawKey.slice(sepIdx + 1) : '';
  }

  return {
    name: conn.name || 'MikroTik',
    host,
    port,
    username,
    password,
    useSsl: port === 8729,
  };
}

function encodeLength(len: number): Buffer {
  if (len < 0x80) return Buffer.from([len]);
  if (len < 0x4000) {
    const val = len | 0x8000;
    return Buffer.from([(val >> 8) & 0xff, val & 0xff]);
  }
  if (len < 0x200000) {
    const val = len | 0xc00000;
    return Buffer.from([(val >> 16) & 0xff, (val >> 8) & 0xff, val & 0xff]);
  }
  if (len < 0x10000000) {
    const val = (len | 0xe0000000) >>> 0;
    return Buffer.from([(val >>> 24) & 0xff, (val >> 16) & 0xff, (val >> 8) & 0xff, val & 0xff]);
  }
  return Buffer.from([0xf0, (len >>> 24) & 0xff, (len >> 16) & 0xff, (len >> 8) & 0xff, len & 0xff]);
}

function encodeSentence(words: string[]): Buffer {
  const parts = words.map((w) => {
    const wb = Buffer.from(w, 'utf-8');
    return Buffer.concat([encodeLength(wb.length), wb]);
  });
  parts.push(Buffer.from([0x00]));
  return Buffer.concat(parts);
}

function parseLength(buf: Buffer, offset: number): { length: number; bytesRead: number } {
  if (offset >= buf.length) return { length: 0, bytesRead: 0 };
  const b = buf[offset];
  if ((b & 0x80) === 0) return { length: b, bytesRead: 1 };
  if ((b & 0xc0) === 0x80) {
    if (offset + 1 >= buf.length) return { length: 0, bytesRead: 0 };
    return { length: ((b & 0x3f) << 8) | buf[offset + 1], bytesRead: 2 };
  }
  if ((b & 0xe0) === 0xc0) {
    if (offset + 2 >= buf.length) return { length: 0, bytesRead: 0 };
    return { length: ((b & 0x1f) << 16) | (buf[offset + 1] << 8) | buf[offset + 2], bytesRead: 3 };
  }
  if ((b & 0xf0) === 0xe0) {
    if (offset + 3 >= buf.length) return { length: 0, bytesRead: 0 };
    const val = (((b & 0x0f) << 24) | (buf[offset + 1] << 16) | (buf[offset + 2] << 8) | buf[offset + 3]) >>> 0;
    return { length: val, bytesRead: 4 };
  }
  if (b === 0xf0) {
    if (offset + 4 >= buf.length) return { length: 0, bytesRead: 0 };
    const val = ((buf[offset + 1] << 24) | (buf[offset + 2] << 16) | (buf[offset + 3] << 8) | buf[offset + 4]) >>> 0;
    return { length: val, bytesRead: 5 };
  }
  return { length: 0, bytesRead: 1 };
}

export function parseRouterOsRows(sentences: string[][]): Array<Record<string, string>> {
  const rows: Array<Record<string, string>> = [];
  for (const sentence of sentences) {
    if (sentence[0] !== '!re') continue;
    const obj: Record<string, string> = {};
    for (let i = 1; i < sentence.length; i++) {
      const w = sentence[i];
      if (!w.startsWith('=')) continue;
      const eqIdx = w.indexOf('=', 1);
      if (eqIdx === -1) continue;
      obj[w.slice(1, eqIdx)] = w.slice(eqIdx + 1);
    }
    rows.push(obj);
  }
  return rows;
}

export function extractTrapError(sentences: string[][]): string | null {
  for (const s of sentences) {
    if (s[0] === '!trap' || s[0] === '!fatal') {
      return s.find((w) => w.startsWith('=message='))?.slice(9) || 'Error reportado por RouterOS';
    }
  }
  return null;
}

export async function executeRouterOsCommands(
  config: MikroTikConfig,
  commands: string[][],
  timeoutMs = 7000,
): Promise<{ success: boolean; sentences: string[][]; error?: string }> {
  return new Promise((resolve) => {
    const host = config.host.trim();
    const port = Number(config.port) || 8728;
    const isSsl = Boolean(config.useSsl || port === 8729);

    if (!host) {
      resolve({ success: false, sentences: [], error: 'Falta la IP o dominio DDNS del MikroTik.' });
      return;
    }

    let hasEnded = false;
    let timer: NodeJS.Timeout;

    const finish = (result: { success: boolean; sentences: string[][]; error?: string }) => {
      if (hasEnded) return;
      hasEnded = true;
      clearTimeout(timer);
      try {
        socket.destroy();
      } catch {
        // ignore
      }
      resolve(result);
    };

    timer = setTimeout(() => {
      finish({
        success: false,
        sentences: [],
        error: `Tiempo de espera agotado (${timeoutMs}ms) al conectar con ${host}:${port}.`,
      });
    }, timeoutMs);

    const socket: net.Socket = isSsl
      ? tls.connect({
          socket: net.createConnection({ host, port, family: 4 }),
          servername: net.isIP(host) ? undefined : host,
          rejectUnauthorized: process.env.MIKROTIK_ALLOW_SELF_SIGNED !== 'true',
        })
      : net.createConnection({ host, port, family: 4 });

    let rxBuffer = Buffer.alloc(0);
    const allSentences: string[][] = [];
    let currentSentence: string[] = [];
    let authenticated = false;
    let commandIndex = 0;

    const onConnected = () => {
      socket.write(encodeSentence(['/login', `=name=${config.username}`, `=password=${config.password}`]));
    };

    if (isSsl) socket.on('secureConnect', onConnected);
    else socket.on('connect', onConnected);

    socket.on('data', (chunk: Buffer) => {
      rxBuffer = Buffer.concat([rxBuffer, chunk]);

      while (rxBuffer.length > 0) {
        const { length, bytesRead } = parseLength(rxBuffer, 0);
        if (bytesRead === 0) break;

        if (length === 0) {
          const completed = [...currentSentence];
          currentSentence = [];
          rxBuffer = rxBuffer.subarray(bytesRead);
          allSentences.push(completed);

          if (!authenticated) {
            const statusWord = completed[0] || '';
            if (statusWord === '!done') {
              authenticated = true;
              if (commands.length > 0) {
                socket.write(encodeSentence(commands[commandIndex]));
              } else {
                finish({ success: true, sentences: allSentences });
              }
            } else if (statusWord === '!trap' || statusWord === '!fatal') {
              const errMsg =
                completed.find((w) => w.startsWith('=message='))?.slice(9) ||
                'Credenciales inválidas en RouterOS';
              finish({ success: false, sentences: allSentences, error: errMsg });
              return;
            }
          } else {
            const lastWord = completed[0] || '';
            if (lastWord === '!done') {
              commandIndex++;
              if (commandIndex < commands.length) {
                socket.write(encodeSentence(commands[commandIndex]));
              } else {
                finish({ success: true, sentences: allSentences });
              }
            } else if (lastWord === '!fatal') {
              const errMsg =
                completed.find((w) => w.startsWith('=message='))?.slice(9) ||
                'Conexión cerrada por RouterOS';
              finish({ success: false, sentences: allSentences, error: errMsg });
              return;
            }
          }
        } else {
          const totalWordSize = bytesRead + length;
          if (rxBuffer.length < totalWordSize) break;
          currentSentence.push(rxBuffer.subarray(bytesRead, totalWordSize).toString('utf-8'));
          rxBuffer = rxBuffer.subarray(totalWordSize);
        }
      }
    });

    socket.on('error', (err) => {
      finish({
        success: false,
        sentences: allSentences,
        error: `Error de red hacia ${host}:${port}: ${err.message}`,
      });
    });
  });
}

export async function queryMikroTikRows(
  config: MikroTikConfig,
  commandWords: string[],
  timeoutMs = 8000,
): Promise<{ success: boolean; rows: Array<Record<string, string>>; error?: string }> {
  const res = await executeRouterOsCommands(config, [commandWords], timeoutMs);
  if (!res.success) return { success: false, rows: [], error: res.error };
  const trap = extractTrapError(res.sentences);
  if (trap) return { success: false, rows: [], error: trap };
  return { success: true, rows: parseRouterOsRows(res.sentences) };
}

export async function testMikroTikConnection(config: MikroTikConfig): Promise<MikroTikTestResult> {
  const start = Date.now();
  const res = await executeRouterOsCommands(
    config,
    [['/system/resource/print'], ['/system/identity/print']],
    6500,
  );
  const latencyMs = Date.now() - start;

  if (!res.success) {
    return {
      success: false,
      status: 'offline',
      latencyMs,
      message: res.error || `No se pudo conectar a ${config.host}:${config.port}`,
      details: { host: config.host, port: config.port, error: res.error },
    };
  }

  const rows = parseRouterOsRows(res.sentences);
  const resource = rows.find((r) => r['board-name'] || r['version'] || r['cpu-load']) || rows[0] || {};
  const identity = rows.find((r) => r['name'] && !r['board-name']) || {};

  const totalMem = Number(resource['total-memory'] || 0);
  const freeMem = Number(resource['free-memory'] || 0);
  const usedMemPct = totalMem > 0 ? Math.round(((totalMem - freeMem) / totalMem) * 100) : 0;

  return {
    success: true,
    status: 'online',
    latencyMs,
    message: `Conectado a ${identity.name || config.name} (${resource['board-name'] || 'MikroTik'}) en ${latencyMs}ms`,
    details: {
      identity: identity.name || config.name,
      boardName: resource['board-name'] || '',
      version: resource['version'] || '',
      cpuLoad: Number(resource['cpu-load'] || 0),
      usedMemPct,
      uptime: resource['uptime'] || '',
      architecture: resource['architecture-name'] || '',
    },
  };
}

export async function suspendPppoeUser(
  config: MikroTikConfig,
  username: string,
): Promise<{ success: boolean; message: string }> {
  const user = username.trim();
  if (!user) return { success: false, message: 'Usuario PPPoE requerido.' };

  const [secretRes, activeRes] = await Promise.all([
    queryMikroTikRows(config, ['/ppp/secret/print', `?name=${user}`], 7000),
    queryMikroTikRows(config, ['/ppp/active/print', `?name=${user}`], 7000),
  ]);

  if (!secretRes.success) {
    return { success: false, message: secretRes.error || 'No se pudo consultar el secret PPPoE.' };
  }

  const cmds: string[][] = [];
  for (const row of secretRes.rows) {
    if (row['.id']) {
      cmds.push(['/ppp/secret/set', `=.id=${row['.id']}`, '=disabled=yes']);
    }
  }
  for (const row of activeRes.rows) {
    if (row['.id']) {
      cmds.push(['/ppp/active/remove', `=.id=${row['.id']}`]);
    }
  }

  if (cmds.length === 0) {
    return { success: false, message: `No se encontró el usuario PPPoE "${user}" en el MikroTik.` };
  }

  const exec = await executeRouterOsCommands(config, cmds, 8000);
  if (!exec.success) {
    return { success: false, message: exec.error || 'Error ejecutando corte en RouterOS.' };
  }
  const trap = extractTrapError(exec.sentences);
  if (trap) return { success: false, message: trap };

  return {
    success: true,
    message: `Servicio PPPoE "${user}" cortado (${activeRes.rows.length} sesión desconectada).`,
  };
}

export async function reactivatePppoeUser(
  config: MikroTikConfig,
  username: string,
): Promise<{ success: boolean; message: string }> {
  const user = username.trim();
  if (!user) return { success: false, message: 'Usuario PPPoE requerido.' };

  const secretRes = await queryMikroTikRows(config, ['/ppp/secret/print', `?name=${user}`], 7000);
  if (!secretRes.success) {
    return { success: false, message: secretRes.error || 'No se pudo consultar el secret PPPoE.' };
  }

  const cmds: string[][] = [];
  for (const row of secretRes.rows) {
    if (row['.id']) {
      cmds.push(['/ppp/secret/set', `=.id=${row['.id']}`, '=disabled=no']);
    }
  }

  if (cmds.length === 0) {
    return { success: false, message: `No se encontró el secret PPPoE "${user}" en el MikroTik.` };
  }

  const exec = await executeRouterOsCommands(config, cmds, 8000);
  if (!exec.success) {
    return { success: false, message: exec.error || 'Error reactivando en RouterOS.' };
  }
  const trap = extractTrapError(exec.sentences);
  if (trap) return { success: false, message: trap };

  return {
    success: true,
    message: `Servicio PPPoE "${user}" reactivado correctamente.`,
  };
}
