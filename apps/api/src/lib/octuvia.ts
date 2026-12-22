import { prisma } from './prisma.js';
import { decryptSecret } from './crypto.js';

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
