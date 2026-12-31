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

export async function createMikroTikVlan(
  config: MikroTikConfig,
  params: { name: string; vlanId: number; interfaceName: string; comment?: string },
): Promise<{ success: boolean; message: string }> {
  const existing = await queryMikroTikRows(
    config,
    ['/interface/vlan/print', `?name=${params.name}`],
    7000,
  );
  if (existing.success && existing.rows.length > 0) {
    return { success: true, message: `VLAN "${params.name}" ya existe en el MikroTik.` };
  }
  const cmd = [
    '/interface/vlan/add',
    `=name=${params.name}`,
    `=vlan-id=${params.vlanId}`,
    `=interface=${params.interfaceName}`,
  ];
  if (params.comment) cmd.push(`=comment=${params.comment}`);
  const exec = await executeRouterOsCommands(config, [cmd], 8000);
  if (!exec.success) return { success: false, message: exec.error || 'Error creando VLAN.' };
  const trap = extractTrapError(exec.sentences);
  if (trap) return { success: false, message: trap };
  return { success: true, message: `VLAN "${params.name}" (ID ${params.vlanId}) creada en MikroTik.` };
}

export async function upsertMikroTikPppProfile(
  config: MikroTikConfig,
  params: { name: string; rateLimit?: string | null; localAddress?: string | null; comment?: string },
): Promise<{ success: boolean; action: 'created' | 'updated'; message: string }> {
  const existing = await queryMikroTikRows(
    config,
    ['/ppp/profile/print', `?name=${params.name}`],
    7000,
  );
  if (!existing.success) {
    return { success: false, action: 'created', message: existing.error || 'Error consultando perfiles PPP.' };
  }

  const row = existing.rows[0];
  const cmd = row?.['.id']
    ? ['/ppp/profile/set', `=.id=${row['.id']}`]
    : ['/ppp/profile/add', `=name=${params.name}`];
  if (params.rateLimit) cmd.push(`=rate-limit=${params.rateLimit}`);
  if (params.localAddress) cmd.push(`=local-address=${params.localAddress}`);
  if (params.comment) cmd.push(`=comment=${params.comment}`);

  const exec = await executeRouterOsCommands(config, [cmd], 8000);
  if (!exec.success) {
    return { success: false, action: row?.['.id'] ? 'updated' : 'created', message: exec.error || 'Error sincronizando perfil PPP.' };
  }
  const trap = extractTrapError(exec.sentences);
  if (trap) {
    return { success: false, action: row?.['.id'] ? 'updated' : 'created', message: trap };
  }
  return {
    success: true,
    action: row?.['.id'] ? 'updated' : 'created',
    message: `Perfil PPP "${params.name}" ${row?.['.id'] ? 'actualizado' : 'creado'} en MikroTik.`,
  };
}

export async function upsertMikroTikPppoeSecret(
  config: MikroTikConfig,
  params: {
    username: string;
    password?: string | null;
    remoteAddress?: string | null;
    profile?: string | null;
    comment?: string | null;
    disabled?: boolean;
  },
): Promise<{ success: boolean; action: 'created' | 'updated'; message: string }> {
  const username = params.username.trim();
  if (!username) return { success: false, action: 'created', message: 'Usuario PPPoE requerido.' };

  const existing = await queryMikroTikRows(config, ['/ppp/secret/print', `?name=${username}`], 7000);
  if (!existing.success) {
    return { success: false, action: 'created', message: existing.error || 'Error consultando PPPoE secret.' };
  }

  const row = existing.rows[0];
  const cmd = row?.['.id']
    ? ['/ppp/secret/set', `=.id=${row['.id']}`]
    : ['/ppp/secret/add', `=name=${username}`, '=service=pppoe'];

  if (params.password) cmd.push(`=password=${params.password}`);
  if (params.remoteAddress) cmd.push(`=remote-address=${params.remoteAddress}`);
  if (params.profile) cmd.push(`=profile=${params.profile}`);
  if (params.comment !== undefined && params.comment !== null) cmd.push(`=comment=${params.comment}`);
  if (params.disabled !== undefined) cmd.push(`=disabled=${params.disabled ? 'yes' : 'no'}`);

  const exec = await executeRouterOsCommands(config, [cmd], 8000);
  if (!exec.success) {
    return { success: false, action: row?.['.id'] ? 'updated' : 'created', message: exec.error || 'Error guardando secret PPPoE.' };
  }
  const trap = extractTrapError(exec.sentences);
  if (trap) return { success: false, action: row?.['.id'] ? 'updated' : 'created', message: trap };

  return {
    success: true,
    action: row?.['.id'] ? 'updated' : 'created',
    message: `Secret PPPoE "${username}" ${row?.['.id'] ? 'actualizado' : 'creado'} en MikroTik.`,
  };
}

export async function upsertMikroTikSimpleQueue(
  config: MikroTikConfig,
  params: {
    name: string;
    target: string;
    maxLimit: string;
    burstLimit?: string | null;
    burstThreshold?: string | null;
    burstTime?: string | null;
    comment?: string | null;
  },
): Promise<{ success: boolean; action: 'created' | 'updated'; message: string }> {
  const existing = await queryMikroTikRows(
    config,
    ['/queue/simple/print', `?name=${params.name}`],
    7000,
  );
  if (!existing.success) {
    return { success: false, action: 'created', message: existing.error || 'Error consultando colas simples.' };
  }

  const row = existing.rows[0];
  const cmd = row?.['.id']
    ? ['/queue/simple/set', `=.id=${row['.id']}`]
    : ['/queue/simple/add', `=name=${params.name}`];
  cmd.push(`=target=${params.target.includes('/') ? params.target : `${params.target}/32`}`);
  cmd.push(`=max-limit=${params.maxLimit}`);
  if (params.burstLimit) cmd.push(`=burst-limit=${params.burstLimit}`);
  if (params.burstThreshold) cmd.push(`=burst-threshold=${params.burstThreshold}`);
  if (params.burstTime) cmd.push(`=burst-time=${params.burstTime}`);
  if (params.comment) cmd.push(`=comment=${params.comment}`);

  const exec = await executeRouterOsCommands(config, [cmd], 8000);
  if (!exec.success) {
    return { success: false, action: row?.['.id'] ? 'updated' : 'created', message: exec.error || 'Error guardando cola simple.' };
  }
  const trap = extractTrapError(exec.sentences);
  if (trap) return { success: false, action: row?.['.id'] ? 'updated' : 'created', message: trap };

  return {
    success: true,
    action: row?.['.id'] ? 'updated' : 'created',
    message: `Cola simple "${params.name}" ${row?.['.id'] ? 'actualizada' : 'creada'} en MikroTik.`,
  };
}

export async function upsertMikroTikArpEntry(
  config: MikroTikConfig,
  params: { address: string; macAddress: string; interfaceName: string; comment?: string | null },
): Promise<{ success: boolean; action: 'created' | 'updated'; message: string }> {
  const existing = await queryMikroTikRows(
    config,
    ['/ip/arp/print', `?address=${params.address}`],
    7000,
  );
  if (!existing.success) {
    return { success: false, action: 'created', message: existing.error || 'Error consultando tabla ARP.' };
  }

  const row = existing.rows[0];
  const cmd = row?.['.id']
    ? ['/ip/arp/set', `=.id=${row['.id']}`]
    : ['/ip/arp/add', `=address=${params.address}`];
  cmd.push(`=mac-address=${params.macAddress}`);
  cmd.push(`=interface=${params.interfaceName}`);
  if (params.comment) cmd.push(`=comment=${params.comment}`);

  const exec = await executeRouterOsCommands(config, [cmd], 8000);
  if (!exec.success) {
    return { success: false, action: row?.['.id'] ? 'updated' : 'created', message: exec.error || 'Error guardando entrada ARP.' };
  }
  const trap = extractTrapError(exec.sentences);
  if (trap) return { success: false, action: row?.['.id'] ? 'updated' : 'created', message: trap };

  return {
    success: true,
    action: row?.['.id'] ? 'updated' : 'created',
    message: `Entrada ARP ${params.address} ${row?.['.id'] ? 'actualizada' : 'creada'} en MikroTik.`,
  };
}

export async function applySuspensionAddressList(
  config: MikroTikConfig,
  params: { ipAddress: string; listName?: string; suspend: boolean; comment?: string },
): Promise<{ success: boolean; message: string }> {
  const listName = params.listName || 'FASTLINE_SUSPENDIDOS';
  const existing = await queryMikroTikRows(
    config,
    ['/ip/firewall/address-list/print', `?list=${listName}`, `?address=${params.ipAddress}`],
    7000,
  );
  if (!existing.success) {
    return { success: false, message: existing.error || 'Error consultando address-list.' };
  }

  const cmds: string[][] = [];
  if (params.suspend) {
    if (existing.rows.length === 0) {
      const cmd = ['/ip/firewall/address-list/add', `=list=${listName}`, `=address=${params.ipAddress}`];
      if (params.comment) cmd.push(`=comment=${params.comment}`);
      cmds.push(cmd);
    }
  } else {
    for (const row of existing.rows) {
      if (row['.id']) cmds.push(['/ip/firewall/address-list/remove', `=.id=${row['.id']}`]);
    }
  }

  if (cmds.length === 0) {
    return {
      success: true,
      message: params.suspend
        ? `La IP ${params.ipAddress} ya estaba en ${listName}.`
        : `La IP ${params.ipAddress} no estaba en ${listName}.`,
    };
  }

  const exec = await executeRouterOsCommands(config, cmds, 8000);
  if (!exec.success) return { success: false, message: exec.error || 'Error aplicando address-list.' };
  const trap = extractTrapError(exec.sentences);
  if (trap) return { success: false, message: trap };

  return {
    success: true,
    message: params.suspend
      ? `IP ${params.ipAddress} agregada a ${listName}.`
      : `IP ${params.ipAddress} removida de ${listName}.`,
  };
}

export interface RouterIpUsageEntry {
  ipAddress: string;
  source: 'ppp_secret' | 'ppp_active' | 'arp' | 'ip_address';
  username?: string;
  macAddress?: string;
  interfaceName?: string;
  comment?: string;
}

export async function syncRouterSubnetsUsage(
  config: MikroTikConfig,
): Promise<{ success: boolean; entries: RouterIpUsageEntry[]; error?: string }> {
  const [secrets, actives, arps, addresses] = await Promise.all([
    queryMikroTikRows(config, ['/ppp/secret/print'], 9000),
    queryMikroTikRows(config, ['/ppp/active/print'], 9000),
    queryMikroTikRows(config, ['/ip/arp/print'], 9000),
    queryMikroTikRows(config, ['/ip/address/print'], 9000),
  ]);

  if (!secrets.success && !actives.success && !arps.success && !addresses.success) {
    return {
      success: false,
      entries: [],
      error: secrets.error || actives.error || arps.error || addresses.error || 'No se pudo conectar al MikroTik.',
    };
  }

  const entries: RouterIpUsageEntry[] = [];
  if (secrets.success) {
    for (const r of secrets.rows) {
      if (r['remote-address']) {
        entries.push({
          ipAddress: r['remote-address'].trim(),
          source: 'ppp_secret',
          username: r.name,
          comment: r.comment,
        });
      }
      if (r['local-address']) {
        entries.push({
          ipAddress: r['local-address'].trim(),
          source: 'ppp_secret',
          username: r.name,
          comment: `Local address de ${r.name || 'PPPoE'}`,
        });
      }
    }
  }
  if (actives.success) {
    for (const r of actives.rows) {
      if (r.address) {
        entries.push({
          ipAddress: r.address.trim(),
          source: 'ppp_active',
          username: r.name,
          macAddress: r['caller-id'],
        });
      }
    }
  }
  if (arps.success) {
    for (const r of arps.rows) {
      if (r.address) {
        entries.push({
          ipAddress: r.address.trim(),
          source: 'arp',
          macAddress: r['mac-address'],
          interfaceName: r.interface,
          comment: r.comment,
        });
      }
    }
  }
  if (addresses.success) {
    for (const r of addresses.rows) {
      const cleanIp = String(r.address || '').split('/')[0].trim();
      if (cleanIp) {
        entries.push({
          ipAddress: cleanIp,
          source: 'ip_address',
          interfaceName: r.interface,
          comment: r.comment || `Interfaz ${r.interface || ''}`,
        });
      }
    }
  }

  return { success: true, entries };
}
