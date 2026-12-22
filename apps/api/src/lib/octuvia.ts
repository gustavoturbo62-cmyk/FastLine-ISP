import crypto from 'node:crypto';
import { prisma } from './prisma.js';
import { decryptSecret } from './crypto.js';

export interface OctuviaWhatsAppAccount {
  connected: boolean;
  name: string | null;
  phone: string | null;
  accountId: string | null;
  status: string;
  endpoint?: string | null;
  syncedAt: string;
}

export interface OctuviaOutboundPayload {
  to: string;
  body: string;
  messageType?: string;
  mediaUrl?: string | null;
  mediaName?: string | null;
  cta?: { label: string; url: string } | null;
  conversationId: string;
}

export interface OctuviaInboundParsed {
  contactPhone: string | null;
  contactName: string;
  body: string;
  messageType: 'TEXT' | 'IMAGE' | 'VIDEO' | 'AUDIO' | 'DOCUMENT' | 'STICKER';
  mediaUrl: string | null;
  mediaName: string | null;
}

export async function findOctuviaConnection() {
  const bySlug = await prisma.apiConnection.findUnique({
    where: { slug: 'octuvia' },
  });
  if (bySlug) return bySlug;

  return prisma.apiConnection.findFirst({
    where: {
      baseUrl: { contains: 'octuvia', mode: 'insensitive' },
    },
    orderBy: { updatedAt: 'desc' },
  });
}

function buildAuthHeaders(
  authType: string,
  authHeaderName: string | null,
  token: string,
): Record<string, string> {
  if (authType === 'api_key') {
    return { [authHeaderName || 'X-API-Key']: token };
  }
  if (authType === 'custom_header' && authHeaderName) {
    return { [authHeaderName]: token };
  }
  return { Authorization: `Bearer ${token}` };
}

/**
 * Modular outbound adapter for Octuvia.
 * Uses configurable extraConfig.messagesPath (defaults to "/messages") so
 * exact paths from private Octuvia docs can be updated without changing routes.
 */
export async function sendOctuviaMessage(payload: OctuviaOutboundPayload): Promise<boolean> {
  const conn = await findOctuviaConnection();
  if (!conn || !conn.isEnabled || !conn.apiKeyEnc || !conn.baseUrl) {
    return false;
  }

  try {
    const token = decryptSecret(conn.apiKeyEnc);
    const cleanBase = conn.baseUrl.replace(/\/+$/, '');
    const extra =
      conn.extraConfig && typeof conn.extraConfig === 'object' && !Array.isArray(conn.extraConfig)
        ? (conn.extraConfig as Record<string, unknown>)
        : {};
    const messagesPath =
      typeof extra.messagesPath === 'string' && extra.messagesPath.trim()
        ? extra.messagesPath.trim()
        : '/messages';
    const url = `${cleanBase}${messagesPath.startsWith('/') ? '' : '/'}${messagesPath}`;

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...buildAuthHeaders(conn.authType, conn.authHeaderName, token),
      },
      body: JSON.stringify({
        to: payload.to,
        type: (payload.messageType || 'TEXT').toLowerCase(),
        message: payload.body,
        text: payload.body,
        ...(payload.mediaUrl ? { mediaUrl: payload.mediaUrl, mediaName: payload.mediaName } : {}),
        ...(payload.cta
          ? {
              interactive: {
                type: 'cta_url',
                body: { text: payload.body },
                action: {
                  name: 'cta_url',
                  parameters: {
                    display_text: payload.cta.label,
                    url: payload.cta.url,
                  },
                },
              },
            }
          : {}),
        conversationId: payload.conversationId,
      }),
      signal: AbortSignal.timeout(5000),
    });

    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Flexible inbound webhook parser for Octuvia payloads (supports flat or nested data/message).
 */
export function parseOctuviaWebhook(raw: unknown): OctuviaInboundParsed | null {
  const root = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const data =
    root.data && typeof root.data === 'object' && !Array.isArray(root.data)
      ? (root.data as Record<string, unknown>)
      : root;
  const contact =
    data.contact && typeof data.contact === 'object' && !Array.isArray(data.contact)
      ? (data.contact as Record<string, unknown>)
      : {};
  const msgObj =
    data.message && typeof data.message === 'object' && !Array.isArray(data.message)
      ? (data.message as Record<string, unknown>)
      : {};

  const rawFrom =
    (typeof data.from === 'string' && data.from) ||
    (typeof data.phone === 'string' && data.phone) ||
    (typeof data.sender === 'string' && data.sender) ||
    (typeof contact.phone === 'string' && contact.phone) ||
    (typeof msgObj.from === 'string' && msgObj.from) ||
    '';

  const contactPhone = rawFrom.trim() || null;
  const contactName =
    (typeof data.name === 'string' && data.name.trim()) ||
    (typeof data.senderName === 'string' && data.senderName.trim()) ||
    (typeof contact.name === 'string' && contact.name.trim()) ||
    contactPhone ||
    'Contacto Octuvia';

  const rawBody =
    (typeof data.message === 'string' && data.message.trim()) ||
    (typeof data.text === 'string' && data.text.trim()) ||
    (typeof data.body === 'string' && data.body.trim()) ||
    (typeof msgObj.text === 'string' && msgObj.text.trim()) ||
    (typeof msgObj.body === 'string' && msgObj.body.trim()) ||
    '';

  const mediaUrl =
    (typeof data.mediaUrl === 'string' && data.mediaUrl) ||
    (typeof msgObj.mediaUrl === 'string' && msgObj.mediaUrl) ||
    null;
  const mediaName =
    (typeof data.mediaName === 'string' && data.mediaName) ||
    (typeof msgObj.mediaName === 'string' && msgObj.mediaName) ||
    null;

  const rawType = String(data.type || msgObj.type || 'TEXT').toUpperCase();
  const messageType = (
    ['IMAGE', 'VIDEO', 'AUDIO', 'DOCUMENT', 'STICKER'].includes(rawType) ? rawType : 'TEXT'
  ) as OctuviaInboundParsed['messageType'];

  if (!rawBody && !mediaUrl) return null;

  return {
    contactPhone,
    contactName,
    body: rawBody || (messageType === 'IMAGE' ? '📷 Imagen' : messageType === 'AUDIO' ? '🎤 Nota de voz' : '📎 Archivo'),
    messageType,
    mediaUrl,
    mediaName,
  };
}

function pickString(obj: Record<string, unknown>, keys: string[]): string | null {
  for (const k of keys) {
    const v = obj[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
    if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  }
  return null;
}

function extractAccountFromPayload(raw: unknown): Omit<OctuviaWhatsAppAccount, 'syncedAt' | 'endpoint'> | null {
  if (!raw || typeof raw !== 'object') return null;
  const root = raw as Record<string, unknown>;
  const candidates: unknown[] = [
    root.data,
    root.account,
    root.whatsapp,
    root.channel,
    root.instance,
    root.session,
    root.profile,
    root.user,
    root,
  ];

  for (const item of candidates) {
    if (!item) continue;
    const obj = Array.isArray(item)
      ? (item.find((x) => x && typeof x === 'object') as Record<string, unknown> | undefined)
      : typeof item === 'object'
        ? (item as Record<string, unknown>)
        : undefined;
    if (!obj) continue;

    const phone = pickString(obj, [
      'phone',
      'phoneNumber',
      'phone_number',
      'number',
      'waNumber',
      'wa_number',
      'display_phone_number',
      'displayPhoneNumber',
      'msisdn',
      'wid',
    ]);
    const name = pickString(obj, [
      'displayName',
      'display_name',
      'verified_name',
      'verifiedName',
      'profileName',
      'profile_name',
      'pushname',
      'name',
      'businessName',
      'title',
    ]);
    const accountId = pickString(obj, [
      'instanceId',
      'instance_id',
      'channelId',
      'channel_id',
      'accountId',
      'account_id',
      'waba_id',
      'phone_number_id',
      'id',
    ]);
    const status =
      pickString(obj, ['status', 'state', 'connectionStatus', 'connection_status']) ||
      'connected';

    if (phone || name || accountId) {
      return {
        connected: !/disconnect|closed|offline|error|logout/i.test(status),
        name,
        phone,
        accountId,
        status,
      };
    }
  }
  return null;
}

/**
 * Probes Octuvia API with the provided token to auto-discover the connected WhatsApp account.
 */
export async function discoverOctuviaAccount(opts: {
  baseUrl: string;
  authType: string;
  authHeaderName: string | null;
  token: string;
}): Promise<{ account: OctuviaWhatsAppAccount; reachable: boolean; detail: string }> {
  const cleanBase = opts.baseUrl.replace(/\/+$/, '');
  const headers = {
    Accept: 'application/json',
    ...buildAuthHeaders(opts.authType, opts.authHeaderName, opts.token),
  };

  const probePaths = [
    '/whatsapp/account',
    '/account',
    '/me',
    '/channels',
    '/instances',
    '/sessions',
    '/profile',
    '/status',
  ];

  let anyReachable = false;
  let lastStatus = 0;

  for (const p of probePaths) {
    try {
      const res = await fetch(`${cleanBase}${p}`, {
        method: 'GET',
        headers,
        signal: AbortSignal.timeout(4000),
      });
      anyReachable = true;
      lastStatus = res.status;
      if (!res.ok) continue;

      const json = (await res.json().catch(() => null)) as unknown;
      const extracted = extractAccountFromPayload(json);
      if (extracted) {
        return {
          reachable: true,
          detail: `Cuenta sincronizada desde ${p}`,
          account: {
            ...extracted,
            endpoint: p,
            syncedAt: new Date().toISOString(),
          },
        };
      }
    } catch {
      // continue trying next candidate endpoint
    }
  }

  return {
    reachable: anyReachable,
    detail: anyReachable
      ? `API alcanzable (HTTP ${lastStatus || 200}), pero no devolvió metadatos de cuenta de WhatsApp en las rutas estándar.`
      : 'No se pudo conectar con la URL base de Octuvia en este momento.',
    account: {
      connected: anyReachable && lastStatus > 0 && lastStatus < 400,
      name: null,
      phone: null,
      accountId: null,
      status: anyReachable && lastStatus < 400 ? 'configured' : 'pending_sync',
      endpoint: null,
      syncedAt: new Date().toISOString(),
    },
  };
}

/**
 * Verifies an Octuvia HMAC-SHA256 webhook signature when whsec_ is configured.
 * Supports Octuvia's official format:
 *   HMAC-SHA256(secret, `${X-Octuvia-Timestamp}.${rawBody}`) with `X-Octuvia-Signature: v1=<hex>`
 * and also falls back to plain `sha256=<hex>` / `<hex>` over `rawBody`.
 */
export function verifyOctuviaWebhookSignature(
  rawBody: string,
  signatureHeader: string | undefined,
  secret: string,
  timestampHeader?: string,
): boolean {
  if (!signatureHeader || !secret) return false;
  const cleaned = signatureHeader.trim();
  const candidates: string[] = [];

  if (timestampHeader?.trim()) {
    candidates.push(
      crypto
        .createHmac('sha256', secret)
        .update(`${timestampHeader.trim()}.${rawBody}`, 'utf8')
        .digest('hex'),
    );
  }
  candidates.push(crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex'));

  // Extract all signature tokens (handles "v1=abc,v1=def", "sha256=abc", or raw hex)
  const providedTokens = cleaned
    .split(',')
    .map((part) => part.trim().replace(/^(v\d+|sha256)=/i, ''))
    .filter(Boolean);

  for (const provided of providedTokens) {
    for (const expected of candidates) {
      try {
        const a = Buffer.from(provided, 'hex');
        const b = Buffer.from(expected, 'hex');
        if (a.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b)) {
          return true;
        }
      } catch {
        // continue checking next candidate
      }
    }
  }
  return false;
}
