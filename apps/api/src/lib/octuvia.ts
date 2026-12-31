import crypto from 'node:crypto';
import fs from 'node:fs';
import { prisma } from './prisma.js';
import { decryptSecret } from './crypto.js';
import { resolveUploadPath } from './storage.js';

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
  mediaMime?: string | null;
  cta?: { label: string; url: string } | null;
  buttons?: Array<{ id: string; title: string }>;
  listButtonText?: string;
  listOptions?: Array<{ id: string; title: string; description?: string }>;
  flow?: {
    id: string;
    cta: string;
    name?: string;
    token?: string;
    mode?: 'draft' | 'published';
    action?: 'navigate' | 'data_exchange';
    screen?: string;
    data?: Record<string, unknown>;
  } | null;
  header?: string | null;
  footer?: string | null;
  template?: { id: string; body_parameters?: string[] } | null;
  octuviaConversationId?: string | null;
  conversationId: string;
}

export interface OctuviaInboundParsed {
  contactPhone: string | null;
  contactName: string;
  body: string;
  messageType: 'TEXT' | 'IMAGE' | 'VIDEO' | 'AUDIO' | 'DOCUMENT' | 'STICKER' | 'LOCATION';
  mediaUrl: string | null;
  mediaName: string | null;
  mediaMime?: string | null;
  mediaSize?: number | null;
  octuviaConversationId?: string | null;
  interactiveReplyId?: string | null;
  metadata?: {
    interactiveReply?: {
      id?: string | null;
      title?: string | null;
      type?: string | null;
      contextMessageBody?: string | null;
    } | null;
    location?: {
      lat: number;
      lng: number;
      name?: string | null;
      address?: string | null;
      url?: string | null;
    } | null;
  } | null;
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

function normalizePhoneToE164(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return trimmed;
  // Preserve WhatsApp user_id format (e.g. PE.13491208655302741918)
  if (/^[A-Z]{2}\.\d+$/i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('+')) return `+${trimmed.replace(/[^\d]/g, '')}`;
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length === 9 && digits.startsWith('9')) {
    return `+51${digits}`;
  }
  return digits ? `+${digits}` : trimmed;
}

/**
 * Official Octuvia API v1 outbound adapter (per octuvia.collection.json v0.1.0):
 * - First contact / no thread: POST /messages with { account_id, to, type, ... }
 * - Existing thread:           POST /conversations/{conversation_id}/messages with { type, ... }
 * - WhatsApp buttons:          { type: "interactive", interactive: { type: "buttons", body, buttons: [{ id, title }] } }
 * - Template:                  { type: "template", template: { id, body_parameters } }
 */
export interface OctuviaSendResult {
  ok: boolean;
  status?: number;
  error?: string;
  octuviaMessageId?: string | null;
}

function summarizeOctuviaError(status: number, raw: string): string {
  try {
    const parsed = JSON.parse(raw) as {
      error?: { code?: string; message?: string; details?: unknown };
      message?: string;
    };
    const code = parsed.error?.code ? `${parsed.error.code}: ` : '';
    const msg = parsed.error?.message || parsed.message || raw;
    const details =
      parsed.error?.details && typeof parsed.error.details !== 'string'
        ? ` ${JSON.stringify(parsed.error.details).slice(0, 240)}`
        : typeof parsed.error?.details === 'string' && parsed.error.details
          ? ` ${parsed.error.details.slice(0, 240)}`
          : '';
    return `HTTP ${status} ${code}${msg}${details}`.slice(0, 500);
  } catch {
    return `HTTP ${status} ${raw.slice(0, 400)}`;
  }
}

function uniqueIds<T extends { id: string }>(items: T[], prefix: string): T[] {
  const seen = new Set<string>();
  return items.map((item, i) => {
    let id = (item.id || `${prefix}_${i + 1}`).trim().slice(0, 200) || `${prefix}_${i + 1}`;
    if (seen.has(id)) id = `${id.slice(0, 190)}_${i + 1}`;
    seen.add(id);
    return { ...item, id };
  });
}

export async function sendOctuviaMessage(payload: OctuviaOutboundPayload): Promise<boolean> {
  const result = await sendOctuviaMessageDetailed(payload);
  return result.ok;
}

export async function sendOctuviaMessageDetailed(
  payload: OctuviaOutboundPayload,
): Promise<OctuviaSendResult> {
  const conn = await findOctuviaConnection();
  if (!conn || !conn.isEnabled || !conn.apiKeyEnc || !conn.baseUrl) {
    return { ok: false, error: 'Octuvia no está configurado o está deshabilitado.' };
  }

  try {
    const token = decryptSecret(conn.apiKeyEnc);
    const cleanBase = conn.baseUrl.replace(/\/+$/, '');
    const extra =
      conn.extraConfig && typeof conn.extraConfig === 'object' && !Array.isArray(conn.extraConfig)
        ? (conn.extraConfig as Record<string, unknown>)
        : {};
    const wa =
      extra.whatsappAccount &&
      typeof extra.whatsappAccount === 'object' &&
      !Array.isArray(extra.whatsappAccount)
        ? (extra.whatsappAccount as Partial<OctuviaWhatsAppAccount>)
        : null;

    let accountId =
      typeof wa?.accountId === 'string' && wa.accountId.trim() ? wa.accountId.trim() : null;
    if (!accountId && !payload.octuviaConversationId) {
      const discovered = await discoverOctuviaAccount({
        baseUrl: cleanBase,
        authType: conn.authType,
        authHeaderName: conn.authHeaderName,
        token,
      });
      if (discovered.account.accountId) {
        accountId = discovered.account.accountId;
        await prisma.apiConnection.update({
          where: { id: conn.id },
          data: {
            extraConfig: { ...extra, whatsappAccount: discovered.account } as object,
          },
        });
      }
    }

    const messagesPath =
      typeof extra.messagesPath === 'string' && extra.messagesPath.trim()
        ? extra.messagesPath.trim()
        : '/messages';
    const url = payload.octuviaConversationId
      ? `${cleanBase}/conversations/${encodeURIComponent(payload.octuviaConversationId)}/messages`
      : `${cleanBase}${messagesPath.startsWith('/') ? '' : '/'}${messagesPath}`;
    const to = normalizePhoneToE164(payload.to);
    const lowerType = (payload.messageType || 'TEXT').toLowerCase();

    const bodyPayload: Record<string, unknown> = payload.octuviaConversationId
      ? {}
      : {
          ...(accountId ? { account_id: accountId } : {}),
          to,
          metadata: { conversationId: payload.conversationId },
        };

    if (payload.template?.id) {
      bodyPayload.type = 'template';
      bodyPayload.template = {
        id: payload.template.id,
        ...(Array.isArray(payload.template.body_parameters) &&
        payload.template.body_parameters.length > 0
          ? { body_parameters: payload.template.body_parameters }
          : {}),
      };
    } else if (payload.buttons && payload.buttons.length > 0) {
      const cleanButtons = uniqueIds(
        payload.buttons.slice(0, 3).map((b, i) => ({
          id: b.id || `btn_${i + 1}`,
          title: (b.title || `Opción ${i + 1}`).trim().slice(0, 20),
        })),
        'btn',
      );
      bodyPayload.type = 'interactive';
      bodyPayload.interactive = {
        type: 'buttons',
        ...(payload.header ? { header: payload.header.slice(0, 60) } : {}),
        body: payload.body || 'Elige una opción:',
        ...(payload.footer ? { footer: payload.footer.slice(0, 60) } : {}),
        buttons: cleanButtons,
      };
    } else if (payload.listOptions && payload.listOptions.length > 0) {
      // Exact Octuvia native interactive list schema (interactive.list.{button_text, sections})
      bodyPayload.type = 'interactive';
      bodyPayload.interactive = {
        type: 'list',
        ...(payload.header ? { header: payload.header.slice(0, 60) } : {}),
        body: (payload.body || 'Selecciona una opción:').slice(0, 1024),
        ...(payload.footer ? { footer: payload.footer.slice(0, 60) } : {}),
        list: {
          button_text: (payload.listButtonText || 'Ver opciones').slice(0, 20),
          sections: [
            {
              title: 'Opciones',
              rows: uniqueIds(
                payload.listOptions.slice(0, 10).map((r, i) => ({
                  id: r.id || `row_${i + 1}`,
                  title: (r.title || `Opción ${i + 1}`).trim().slice(0, 24),
                  ...(r.description ? { description: r.description.slice(0, 72) } : {}),
                })),
                'row',
              ),
            },
          ],
        },
      };
    } else if (payload.flow?.id) {
      // Exact Octuvia native WhatsApp Flow schema (interactive.flow)
      bodyPayload.type = 'interactive';
      bodyPayload.interactive = {
        type: 'flow',
        ...(payload.header ? { header: payload.header.slice(0, 60) } : {}),
        body: (payload.body || 'Completa el formulario para continuar:').slice(0, 1024),
        ...(payload.footer ? { footer: payload.footer.slice(0, 60) } : {}),
        flow: {
          id: payload.flow.id,
          cta: (payload.flow.cta || 'Abrir formulario').slice(0, 20),
          ...(payload.flow.name ? { name: payload.flow.name } : {}),
          ...(payload.flow.token ? { token: payload.flow.token } : {}),
          ...(payload.flow.mode ? { mode: payload.flow.mode } : {}),
          ...(payload.flow.action ? { action: payload.flow.action } : {}),
          ...(payload.flow.screen ? { screen: payload.flow.screen } : {}),
          ...(payload.flow.data ? { data: payload.flow.data } : {}),
        },
      };
    } else if (payload.cta) {
      // Exact Octuvia native CTA URL schema (interactive.cta_url.{display_text, url})
      bodyPayload.type = 'interactive';
      bodyPayload.interactive = {
        type: 'cta_url',
        ...(payload.header ? { header: payload.header.slice(0, 60) } : {}),
        body: (payload.body || 'Toca el botón de abajo para continuar').slice(0, 1024),
        ...(payload.footer ? { footer: payload.footer.slice(0, 60) } : {}),
        cta_url: {
          display_text: (payload.cta.label || 'Abrir enlace').trim().slice(0, 20) || 'Abrir enlace',
          url: payload.cta.url,
        },
      };
    } else if (
      payload.mediaUrl &&
      ['image', 'video', 'audio', 'document', 'sticker'].includes(lowerType)
    ) {
      // Exact Octuvia multipart/form-data binary upload (per PIZZAKHALESSIERP whatsappEngine.js).
      // Works for relative /admin/api/v1/public/uploads/... paths and data: URLs!
      let fileBuffer: Buffer | null = null;
      let fileMime = payload.mediaMime || 'application/octet-stream';
      let finalFilename =
        payload.mediaName ||
        (lowerType === 'image'
          ? 'imagen.jpg'
          : lowerType === 'video'
            ? 'video.mp4'
            : lowerType === 'audio'
              ? 'audio.ogg'
              : lowerType === 'sticker'
                ? 'sticker.webp'
                : 'archivo.bin');

      const uploadMatch = payload.mediaUrl.match(/\/public\/uploads\/([^/]+)\/([^/?#]+)/);
      if (uploadMatch) {
        const diskPath = resolveUploadPath(
          decodeURIComponent(uploadMatch[1]),
          decodeURIComponent(uploadMatch[2]),
        );
        if (diskPath && fs.existsSync(diskPath)) {
          fileBuffer = fs.readFileSync(diskPath);
        }
      } else if (payload.mediaUrl.startsWith('data:')) {
        const comma = payload.mediaUrl.indexOf(',');
        if (comma !== -1) {
          const meta = payload.mediaUrl.slice(5, comma);
          const detected = meta.split(';')[0]?.trim().toLowerCase();
          if (detected) fileMime = detected;
          fileBuffer = Buffer.from(payload.mediaUrl.slice(comma + 1), 'base64');
        }
      }

      if (fileBuffer && fileBuffer.length > 0) {
        const form = new FormData();
        if (!payload.octuviaConversationId) {
          if (accountId) form.append('account_id', accountId);
          form.append('to', to);
        }
        form.append('type', lowerType);
        form.append('file', new Blob([new Uint8Array(fileBuffer)], { type: fileMime }), finalFilename);
        if (lowerType === 'audio' && fileMime.includes('ogg')) {
          form.append('voice_note', 'true');
        }
        const trimmedCaption = payload.body?.trim() || '';
        const isGenericPlaceholder = /^(📷 Imagen|🎬 Video|🎤 Nota de voz|🧩 Sticker|✨ Sticker|📄 )/.test(trimmedCaption);
        if (trimmedCaption && !isGenericPlaceholder && lowerType !== 'audio' && lowerType !== 'sticker') {
          form.append('caption', trimmedCaption.slice(0, 1024));
        }
        if (lowerType === 'document' && finalFilename) {
          form.append('filename', finalFilename.slice(0, 240));
        }

        const mediaRes = await fetch(url, {
          method: 'POST',
          headers: buildAuthHeaders(conn.authType, conn.authHeaderName, token),
          body: form,
          signal: AbortSignal.timeout(20000),
        });
        if (!mediaRes.ok) {
          const errText = await mediaRes.text().catch(() => '');
          console.error('[octuvia] multipart media upload failed:', mediaRes.status, errText.slice(0, 400));
          return { ok: false, status: mediaRes.status, error: summarizeOctuviaError(mediaRes.status, errText) };
        }
        const mediaJson = (await mediaRes.json().catch(() => null)) as { id?: string } | null;
        return { ok: true, status: mediaRes.status, octuviaMessageId: mediaJson?.id ?? null };
      }

      // External public HTTPS URL fallback
      bodyPayload.type = lowerType;
      bodyPayload[lowerType] = {
        url: payload.mediaUrl,
        link: payload.mediaUrl,
        ...(payload.body && lowerType !== 'audio' && lowerType !== 'sticker'
          ? { caption: payload.body }
          : {}),
        ...(lowerType === 'document' && payload.mediaName ? { filename: payload.mediaName } : {}),
      };
    } else {
      bodyPayload.type = 'text';
      bodyPayload.text = {
        body: payload.body,
        preview_url: true,
      };
    }

    const authHeaders = {
      'Content-Type': 'application/json',
      ...buildAuthHeaders(conn.authType, conn.authHeaderName, token),
    };

    const res = await fetch(url, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify(bodyPayload),
      signal: AbortSignal.timeout(8000),
    });

    if (res.ok) {
      const okJson = (await res.json().catch(() => null)) as { id?: string } | null;
      return { ok: true, status: res.status, octuviaMessageId: okJson?.id ?? null };
    }

    const errText = await res.text().catch(() => '');
    console.error('[octuvia] sendOctuviaMessage failed:', res.status, errText.slice(0, 400));
    return { ok: false, status: res.status, error: summarizeOctuviaError(res.status, errText) };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? `Error de red con Octuvia: ${err.message}` : 'Error de red con Octuvia.',
    };
  }
}

/**
 * Optional typing indicator per Octuvia v0.1.0:
 * POST /conversations/{conversation_id}/typing { action: "typing_on" }
 */
export async function sendOctuviaTyping(octuviaConversationId: string): Promise<void> {
  if (!octuviaConversationId) return;
  try {
    const conn = await findOctuviaConnection();
    if (!conn || !conn.isEnabled || !conn.apiKeyEnc || !conn.baseUrl) return;
    const token = decryptSecret(conn.apiKeyEnc);
    const cleanBase = conn.baseUrl.replace(/\/+$/, '');
    await fetch(`${cleanBase}/conversations/${encodeURIComponent(octuviaConversationId)}/typing`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...buildAuthHeaders(conn.authType, conn.authHeaderName, token),
      },
      body: JSON.stringify({ action: 'typing_on' }),
      signal: AbortSignal.timeout(4000),
    });
  } catch {
    // non-fatal
  }
}

/**
 * Flexible inbound webhook parser for Octuvia payloads.
 * Supports:
 * 1) Official Octuvia v1 envelope:
 *    { object: "event", type: "message.received", data: { object: { direction: "inbound", from, contact, type, content: { text: { body } } } } }
 * 2) Legacy / flat payloads: { from, name, text/body/message, mediaUrl }
 */
export function parseOctuviaWebhook(raw: unknown): OctuviaInboundParsed | null {
  const root = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const outerData =
    root.data && typeof root.data === 'object' && !Array.isArray(root.data)
      ? (root.data as Record<string, unknown>)
      : root;
  const data =
    outerData.object && typeof outerData.object === 'object' && !Array.isArray(outerData.object)
      ? (outerData.object as Record<string, unknown>)
      : outerData;

  // Skip outbound/status messages in Octuvia v1 envelopes
  if (typeof data.direction === 'string' && data.direction.toLowerCase() !== 'inbound') {
    return null;
  }

  const contact =
    data.contact && typeof data.contact === 'object' && !Array.isArray(data.contact)
      ? (data.contact as Record<string, unknown>)
      : {};
  const whatsappMeta =
    contact.whatsapp && typeof contact.whatsapp === 'object' && !Array.isArray(contact.whatsapp)
      ? (contact.whatsapp as Record<string, unknown>)
      : {};
  const msgObj =
    data.message && typeof data.message === 'object' && !Array.isArray(data.message)
      ? (data.message as Record<string, unknown>)
      : {};
  const content =
    data.content && typeof data.content === 'object' && !Array.isArray(data.content)
      ? (data.content as Record<string, unknown>)
      : {};

  const contentText =
    content.text && typeof content.text === 'object' && !Array.isArray(content.text)
      ? (content.text as Record<string, unknown>)
      : {};
  const contentInteractive =
    content.interactive_reply &&
    typeof content.interactive_reply === 'object' &&
    !Array.isArray(content.interactive_reply)
      ? (content.interactive_reply as Record<string, unknown>)
      : {};
  const contentFlowReply =
    content.flow_reply &&
    typeof content.flow_reply === 'object' &&
    !Array.isArray(content.flow_reply)
      ? (content.flow_reply as Record<string, unknown>)
      : {};

  const rawFrom =
    (typeof data.from === 'string' && data.from) ||
    (typeof contact.id === 'string' && contact.id) ||
    (typeof whatsappMeta.wa_id === 'string' && whatsappMeta.wa_id) ||
    (typeof data.phone === 'string' && data.phone) ||
    (typeof data.sender === 'string' && data.sender) ||
    (typeof contact.phone === 'string' && contact.phone) ||
    (typeof msgObj.from === 'string' && msgObj.from) ||
    '';

  const contactPhone = rawFrom.trim() || null;
  const waUsername =
    typeof whatsappMeta.username === 'string' && whatsappMeta.username.trim()
      ? `@${whatsappMeta.username.trim().replace(/^@/, '')}`
      : null;
  const contactName =
    (typeof contact.name === 'string' && contact.name.trim()) ||
    (typeof data.name === 'string' && data.name.trim()) ||
    (typeof data.senderName === 'string' && data.senderName.trim()) ||
    waUsername ||
    contactPhone ||
    'Contacto Octuvia';

  const rawType = String(data.type || msgObj.type || 'TEXT').toUpperCase();
  const contentLocation =
    (content.location && typeof content.location === 'object' && !Array.isArray(content.location)
      ? (content.location as Record<string, unknown>)
      : null) ||
    (data.location && typeof data.location === 'object' && !Array.isArray(data.location)
      ? (data.location as Record<string, unknown>)
      : null) ||
    (msgObj.location && typeof msgObj.location === 'object' && !Array.isArray(msgObj.location)
      ? (msgObj.location as Record<string, unknown>)
      : null);

  const parsedLat = contentLocation
    ? Number(contentLocation.latitude ?? contentLocation.lat)
    : NaN;
  const parsedLng = contentLocation
    ? Number(contentLocation.longitude ?? contentLocation.lng ?? contentLocation.lon)
    : NaN;
  const hasLocation = Number.isFinite(parsedLat) && Number.isFinite(parsedLng);

  const messageType = (
    hasLocation || rawType === 'LOCATION'
      ? 'LOCATION'
      : ['IMAGE', 'VIDEO', 'AUDIO', 'DOCUMENT', 'STICKER'].includes(rawType)
        ? rawType
        : 'TEXT'
  ) as OctuviaInboundParsed['messageType'];

  const lowerType = rawType.toLowerCase();
  const mediaBlock =
    content[lowerType] && typeof content[lowerType] === 'object' && !Array.isArray(content[lowerType])
      ? (content[lowerType] as Record<string, unknown>)
      : {};

  const mediaUrl =
    (typeof mediaBlock.url === 'string' && mediaBlock.url) ||
    (typeof mediaBlock.link === 'string' && mediaBlock.link) ||
    (typeof data.mediaUrl === 'string' && data.mediaUrl) ||
    (typeof msgObj.mediaUrl === 'string' && msgObj.mediaUrl) ||
    null;
  const mediaName =
    (typeof mediaBlock.filename === 'string' && mediaBlock.filename) ||
    (typeof mediaBlock.name === 'string' && mediaBlock.name) ||
    (typeof data.mediaName === 'string' && data.mediaName) ||
    (typeof msgObj.mediaName === 'string' && msgObj.mediaName) ||
    null;
  const mediaMime =
    (typeof mediaBlock.mime_type === 'string' && mediaBlock.mime_type) ||
    (typeof mediaBlock.mimeType === 'string' && mediaBlock.mimeType) ||
    (typeof data.mediaMime === 'string' && data.mediaMime) ||
    null;
  const rawMediaSize = mediaBlock.file_size ?? mediaBlock.size ?? data.mediaSize;
  const mediaSize =
    typeof rawMediaSize === 'number' && Number.isFinite(rawMediaSize) && rawMediaSize >= 0
      ? Math.round(rawMediaSize)
      : null;

  const locationData = hasLocation
    ? {
        lat: parsedLat,
        lng: parsedLng,
        name:
          (typeof contentLocation?.name === 'string' && contentLocation.name.trim()) || null,
        address:
          (typeof contentLocation?.address === 'string' && contentLocation.address.trim()) || null,
        url:
          (typeof contentLocation?.url === 'string' && contentLocation.url.trim()) ||
          `https://www.google.com/maps?q=${parsedLat},${parsedLng}`,
      }
    : null;

  const flowSummary =
    Object.keys(contentFlowReply).length > 0
      ? Object.entries(
          (contentFlowReply.data && typeof contentFlowReply.data === 'object' && !Array.isArray(contentFlowReply.data)
            ? (contentFlowReply.data as Record<string, unknown>)
            : contentFlowReply),
        )
          .filter(([k, v]) => k !== 'flow_token' && v !== null && v !== undefined && String(v).trim() !== '')
          .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
          .join('\n')
      : '';

  const rawBody =
    (typeof contentText.body === 'string' && contentText.body.trim()) ||
    (typeof content.text === 'string' && content.text.trim()) ||
    (typeof mediaBlock.caption === 'string' && mediaBlock.caption.trim()) ||
    (typeof contentInteractive.title === 'string' && contentInteractive.title.trim()) ||
    (typeof contentInteractive.id === 'string' && contentInteractive.id.trim()) ||
    flowSummary ||
    (locationData
      ? locationData.name || locationData.address || `${locationData.lat.toFixed(5)}, ${locationData.lng.toFixed(5)}`
      : '') ||
    (typeof data.message === 'string' && data.message.trim()) ||
    (typeof data.text === 'string' && data.text.trim()) ||
    (typeof data.body === 'string' && data.body.trim()) ||
    (typeof msgObj.text === 'string' && msgObj.text.trim()) ||
    (typeof msgObj.body === 'string' && msgObj.body.trim()) ||
    '';

  if (!rawBody && !mediaUrl && !locationData) return null;

  const octuviaConversationId =
    (typeof data.conversation_id === 'string' && data.conversation_id.trim()) ||
    (typeof outerData.conversation_id === 'string' && outerData.conversation_id.trim()) ||
    null;
  const interactiveReplyId =
    (typeof contentInteractive.id === 'string' && contentInteractive.id.trim()) ||
    (typeof contentInteractive.payload === 'string' && contentInteractive.payload.trim()) ||
    null;
  const interactiveReplyTitle =
    (typeof contentInteractive.title === 'string' && contentInteractive.title.trim()) || null;
  const interactiveReplyType =
    (typeof contentInteractive.type === 'string' && contentInteractive.type.trim()) ||
    (interactiveReplyId ? 'button_reply' : null);

  const contextObj =
    (data.context && typeof data.context === 'object' && !Array.isArray(data.context)
      ? (data.context as Record<string, unknown>)
      : null) ||
    (content.context && typeof content.context === 'object' && !Array.isArray(content.context)
      ? (content.context as Record<string, unknown>)
      : null);
  const contextMessageBody =
    (typeof contextObj?.body === 'string' && contextObj.body.trim()) ||
    (typeof contextObj?.message === 'string' && contextObj.message.trim()) ||
    (typeof contextObj?.text === 'string' && contextObj.text.trim()) ||
    null;

  const metadata: OctuviaInboundParsed['metadata'] =
    locationData || interactiveReplyId || interactiveReplyTitle
      ? {
          ...(locationData ? { location: locationData } : {}),
          ...(interactiveReplyId || interactiveReplyTitle
            ? {
                interactiveReply: {
                  id: interactiveReplyId,
                  title: interactiveReplyTitle,
                  type: interactiveReplyType,
                  contextMessageBody,
                },
              }
            : {}),
        }
      : null;

  return {
    contactPhone,
    contactName,
    body:
      rawBody ||
      (messageType === 'LOCATION'
        ? 'Ubicación'
        : messageType === 'IMAGE'
          ? '📷 Imagen'
          : messageType === 'VIDEO'
            ? '🎬 Video'
            : messageType === 'AUDIO'
              ? '🎤 Nota de voz'
              : messageType === 'STICKER'
                ? '✨ Sticker'
                : '📎 Archivo'),
    messageType,
    mediaUrl,
    mediaName,
    mediaMime,
    mediaSize,
    octuviaConversationId,
    interactiveReplyId,
    metadata,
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
 * Probes the official Octuvia API v1 `/accounts?platform=whatsapp` endpoint
 * (falling back to `/accounts`) to auto-discover the connected WhatsApp account.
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
    '/accounts?platform=whatsapp',
    '/accounts',
  ];

  let anyReachable = false;
  let lastStatus = 0;

  for (const p of probePaths) {
    try {
      const res = await fetch(`${cleanBase}${p}`, {
        method: 'GET',
        headers,
        signal: AbortSignal.timeout(6000),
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
    detail:
      lastStatus === 401 || lastStatus === 403
        ? `Token rechazado por Octuvia (HTTP ${lastStatus}). Verifica tu API Key (octuvia_live_...).`
        : anyReachable
          ? `Octuvia respondió HTTP ${lastStatus || 200} en /accounts, sin cuentas de WhatsApp conectadas.`
          : 'No se pudo conectar con https://api.octuvia.com/v1 en este momento.',
    account: {
      connected: false,
      name: null,
      phone: null,
      accountId: null,
      status: lastStatus === 401 || lastStatus === 403 ? 'unauthorized' : 'pending_sync',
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
