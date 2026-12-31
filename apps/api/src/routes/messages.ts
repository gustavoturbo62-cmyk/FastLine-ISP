import { Router } from 'express';
import { Prisma } from '@prisma/client';
import {
  CONVERSATION_CHANNELS,
  CONVERSATION_STATUSES,
  createConversationSchema,
  createMessageSchema,
  forwardMessageSchema,
  reactMessageSchema,
  updateConversationMetaSchema,
  updateConversationStatusSchema,
  updateMessageSchema,
  type ConversationChannel,
  type ConversationStatus,
} from '@fastline/shared';
import { prisma } from '../lib/prisma.js';
import { verifyAccessToken } from '../lib/jwt.js';
import { findOctuviaConnection, sendOctuviaMessage } from '../lib/octuvia.js';
import { generateGeminiReply, getGeminiStatus } from '../lib/gemini.js';
import { broadcastRealtimeEvent, registerSseClient } from '../lib/realtime.js';
import { attachMessageMetadata, extractMetaFromReactions, saveMessageMetadata } from '../lib/messageMeta.js';
import { saveMediaDataUrl } from '../lib/storage.js';
import { requireStaffAuth, requirePermission } from '../middlewares/auth.js';
import { recordAudit } from '../lib/audit.js';
import { sendError, sendOk } from '../lib/response.js';

export const messagesRouter = Router();

// Server-Sent Events stream (accepts Authorization header or ?token= for EventSource)
messagesRouter.get('/messages/events', (req, res) => {
  const header = req.headers.authorization;
  const queryToken = typeof req.query.token === 'string' ? req.query.token : '';
  const rawToken =
    header && header.startsWith('Bearer ') ? header.slice(7).trim() : queryToken.trim();
  if (!rawToken) {
    return sendError(res, 401, 'UNAUTHORIZED', 'Token requerido para eventos en tiempo real.');
  }
  let payload;
  try {
    payload = verifyAccessToken(rawToken);
  } catch {
    return sendError(res, 401, 'TOKEN_EXPIRED', 'Token expirado o inválido para eventos en tiempo real.');
  }
  if (
    payload.accountType === 'customer' ||
    (payload.roleSlug !== 'superadmin' && !payload.permissions.includes('messages.read'))
  ) {
    return sendError(res, 403, 'FORBIDDEN', 'No tienes permiso para acceder a eventos de mensajes.');
  }
  registerSseClient(res, {
    tenantId: payload.tenantId ?? null,
    isSuperadmin: payload.roleSlug === 'superadmin',
  });
});

messagesRouter.use('/messages', requireStaffAuth);
messagesRouter.use('/conversations', requireStaffAuth);

const CONVERSATION_INCLUDE = {
  customer: {
    select: {
      id: true,
      code: true,
      fullName: true,
      phone: true,
      email: true,
    },
  },
} satisfies Prisma.ConversationInclude;

function paramId(raw: string | string[] | undefined): string {
  return Array.isArray(raw) ? raw[0] ?? '' : raw ?? '';
}

function buildTenantFilter(tenantId: string | null): Prisma.ConversationWhereInput {
  if (tenantId) return { tenantId };
  return {};
}

function normalizeReactions(raw: Prisma.JsonValue): Record<string, string[]> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, string[]> = {};
  for (const [emoji, val] of Object.entries(raw as Record<string, unknown>)) {
    if (Array.isArray(val)) {
      const users = val.filter((v): v is string => typeof v === 'string');
      if (users.length > 0) result[emoji] = users;
    }
  }
  return result;
}

function serializeMessage<T extends { reactions: Prisma.JsonValue }>(m: T) {
  return {
    ...m,
    reactions: normalizeReactions(m.reactions),
  };
}

messagesRouter.get('/messages/octuvia/status', requirePermission('messages.read'), async (_req, res) => {
  const conn = await findOctuviaConnection();
  return sendOk(res, {
    configured: Boolean(conn && conn.apiKeyEnc),
    enabled: Boolean(conn && conn.isEnabled && conn.apiKeyEnc),
    provider: 'octuvia',
    baseUrl: conn?.baseUrl || 'https://api.octuvia.com/v1',
    webhookPath: '/admin/api/v1/public/webhooks/octuvia',
    lastTestedAt: conn?.lastTestedAt ?? null,
    lastTestStatus: conn?.lastTestStatus ?? null,
  });
});

messagesRouter.get('/messages/ai/status', requirePermission('messages.read'), async (_req, res) => {
  const status = await getGeminiStatus();
  return sendOk(res, status);
});

messagesRouter.post('/messages/ai/suggest', requirePermission('messages.read'), async (req, res) => {
  const tenantId = req.auth!.tenantId;
  const scopeKey = tenantId ?? 'global';
  const body = (req.body ?? {}) as { conversationId?: string; customerMessage?: string };

  const [ws, services] = await Promise.all([
    prisma.tenantWorkspaceConfig.findUnique({ where: { scopeKey } }),
    prisma.service.findMany({
      where: { ...(tenantId ? { tenantId } : {}), status: 'ACTIVE' },
      select: { id: true, name: true, priceCents: true, currency: true, downloadMbps: true, uploadMbps: true, description: true },
      take: 20,
    }),
  ]);

  const autoCfg = (ws?.automationConfig ?? {}) as {
    botName?: string;
    businessContext?: string;
    disabledServiceIds?: string[];
    rules?: Array<{ keyword: string; response: string; enabled: boolean }>;
    trainingPairs?: Array<{ question: string; answer: string }>;
  };

  const disabledIds = Array.isArray(autoCfg.disabledServiceIds) ? autoCfg.disabledServiceIds : [];
  const activeServices = services.filter((s) => !disabledIds.includes(s.id));
  const plansText = activeServices
    .map(
      (s) =>
        `- ${s.name}: ${(s.priceCents / 100).toFixed(2)} ${s.currency}${s.downloadMbps ? ` (${s.downloadMbps}/${s.uploadMbps ?? s.downloadMbps} Mbps)` : ''}`,
    )
    .join('\n');

  const rulesText = (autoCfg.rules ?? [])
    .filter((r) => r.enabled)
    .map((r) => `- Si pregunta por "${r.keyword}": ${r.response}`)
    .join('\n');

  const qaText = (autoCfg.trainingPairs ?? [])
    .map((p) => `- P: ${p.question} | R: ${p.answer}`)
    .join('\n');

  let conversationContext = '';
  if (body.conversationId) {
    const allowedConv = await prisma.conversation.findFirst({
      where: {
        id: body.conversationId,
        ...(req.auth!.roleSlug === 'superadmin' || !req.auth!.tenantId
          ? {}
          : { tenantId: req.auth!.tenantId }),
      },
      select: { id: true },
    });
    if (!allowedConv) {
      return sendError(res, 404, 'CONVERSATION_NOT_FOUND', 'Conversación no encontrada.');
    }
    const recent = await prisma.message.findMany({
      where: { conversationId: allowedConv.id },
      orderBy: { createdAt: 'desc' },
      take: 8,
      select: { senderType: true, senderName: true, body: true },
    });
    conversationContext = recent
      .reverse()
      .map((m) => `${m.senderType === 'AGENT' ? 'Agente' : 'Cliente'} (${m.senderName}): ${m.body}`)
      .join('\n');
  }

  const systemPrompt = [
    `Eres ${autoCfg.botName || 'un asesor amable'} de un proveedor de internet (ISP). Responde en español, de forma breve, clara y cordial, listo para enviar por WhatsApp.`,
    autoCfg.businessContext ? `Contexto del negocio:\n${autoCfg.businessContext}` : '',
    plansText ? `Planes vigentes:\n${plansText}` : '',
    rulesText ? `Reglas:\n${rulesText}` : '',
    qaText ? `Preguntas frecuentes:\n${qaText}` : '',
    'No inventes precios ni datos que no estén arriba. Devuelve solo el texto de la respuesta sugerida.',
  ]
    .filter(Boolean)
    .join('\n\n');

  const userPrompt = body.customerMessage?.trim()
    ? `Mensaje del cliente: "${body.customerMessage.trim()}"`
    : conversationContext
      ? `Historial reciente de la conversación:\n${conversationContext}\n\nRedacta la mejor respuesta para el cliente:`
      : 'Redacta un saludo breve y útil para atender a un cliente de internet.';

  const result = await generateGeminiReply({ systemPrompt, userPrompt });
  if (!result.ok) {
    return sendError(res, 400, 'AI_ERROR', result.error);
  }

  return sendOk(res, { reply: result.text, model: result.model });
});

messagesRouter.get('/messages/stats', requirePermission('messages.read'), async (req, res) => {
  const tenantWhere = buildTenantFilter(req.auth!.tenantId);

  const [total, open, pending, resolved, archived, unreadAgg] = await Promise.all([
    prisma.conversation.count({ where: { ...tenantWhere, isArchived: false } }),
    prisma.conversation.count({ where: { ...tenantWhere, isArchived: false, status: 'OPEN' } }),
    prisma.conversation.count({ where: { ...tenantWhere, isArchived: false, status: 'PENDING' } }),
    prisma.conversation.count({ where: { ...tenantWhere, isArchived: false, status: 'RESOLVED' } }),
    prisma.conversation.count({ where: { ...tenantWhere, isArchived: true } }),
    prisma.conversation.aggregate({
      where: { ...tenantWhere, isArchived: false },
      _sum: { unreadCount: true },
    }),
  ]);

  return sendOk(res, {
    total,
    open,
    pending,
    resolved,
    archived,
    unread: unreadAgg._sum.unreadCount ?? 0,
  });
});

messagesRouter.get(
  '/messages/conversations',
  requirePermission('messages.read'),
  async (req, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const statusRaw =
      typeof req.query.status === 'string' ? req.query.status.trim().toUpperCase() : '';
    const channelRaw =
      typeof req.query.channel === 'string' ? req.query.channel.trim().toUpperCase() : '';
    const archivedRaw = req.query.archived === 'true';

    const where: Prisma.ConversationWhereInput = {
      ...buildTenantFilter(req.auth!.tenantId),
      ...(req.query.archived !== undefined ? { isArchived: archivedRaw } : {}),
    };

    if (statusRaw && (CONVERSATION_STATUSES as readonly string[]).includes(statusRaw)) {
      where.status = statusRaw as ConversationStatus;
    }

    if (channelRaw && (CONVERSATION_CHANNELS as readonly string[]).includes(channelRaw)) {
      where.channel = channelRaw as ConversationChannel;
    }

    if (search) {
      where.OR = [
        { contactName: { contains: search, mode: 'insensitive' } },
        { contactPhone: { contains: search, mode: 'insensitive' } },
        { contactEmail: { contains: search, mode: 'insensitive' } },
        { subject: { contains: search, mode: 'insensitive' } },
        { lastMessage: { contains: search, mode: 'insensitive' } },
      ];
    }

    const items = await prisma.conversation.findMany({
      where,
      include: CONVERSATION_INCLUDE,
      orderBy: [{ isPinned: 'desc' }, { lastMessageAt: 'desc' }, { createdAt: 'desc' }],
      take: 200,
    });

    return sendOk(res, items);
  },
);

messagesRouter.get(
  '/messages/conversations/:id/messages',
  requirePermission('messages.read'),
  async (req, res) => {
    const id = paramId(req.params.id);
    const conv = await prisma.conversation.findFirst({
      where: {
        id,
        ...buildTenantFilter(req.auth!.tenantId),
      },
      select: { id: true, unreadCount: true },
    });

    if (!conv) {
      return sendError(res, 404, 'NOT_FOUND', 'Conversación no encontrada.');
    }

    const items = await prisma.message.findMany({
      where: { conversationId: conv.id },
      orderBy: { createdAt: 'asc' },
      take: 400,
    });

    if (conv.unreadCount > 0) {
      await prisma.$transaction([
        prisma.conversation.update({
          where: { id: conv.id },
          data: { unreadCount: 0 },
        }),
        prisma.message.updateMany({
          where: { conversationId: conv.id, isRead: false },
          data: { isRead: true },
        }),
      ]);
    }

    const hydrated = await attachMessageMetadata(items);
    return sendOk(res, hydrated.map(serializeMessage));
  },
);

messagesRouter.post(
  '/messages/conversations',
  requirePermission('messages.create'),
  async (req, res) => {
    const parsed = createConversationSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'Datos de la conversación inválidos.',
        parsed.error.flatten().fieldErrors,
      );
    }

    const d = parsed.data;
    const tenantId = req.auth!.tenantId;
    const user = await prisma.user.findUnique({
      where: { id: req.auth!.sub },
      select: { id: true, fullName: true },
    });
    const senderName = d.senderType === 'CUSTOMER' ? d.contactName : (user?.fullName ?? 'Agente');

    // Deduplicate existing conversation by customerId or normalized phone in the same tenant + channel
    const phoneCandidates: string[] = [];
    if (d.contactPhone?.trim()) {
      const rawPhone = d.contactPhone.trim();
      phoneCandidates.push(rawPhone);
      const digitsOnly = rawPhone.replace(/\D/g, '');
      if (digitsOnly) {
        phoneCandidates.push(digitsOnly);
        phoneCandidates.push(`+${digitsOnly}`);
        if (digitsOnly.startsWith('51') && digitsOnly.length === 11) {
          phoneCandidates.push(digitsOnly.slice(2));
        } else if (digitsOnly.length === 9 && digitsOnly.startsWith('9')) {
          phoneCandidates.push(`51${digitsOnly}`);
          phoneCandidates.push(`+51${digitsOnly}`);
        }
      }
    }
    const uniquePhones = [...new Set(phoneCandidates)];
    const orFilters: Array<Record<string, unknown>> = [];
    if (d.customerId) orFilters.push({ customerId: d.customerId });
    if (uniquePhones.length > 0) orFilters.push({ contactPhone: { in: uniquePhones } });

    const existingConv =
      orFilters.length > 0
        ? await prisma.conversation.findFirst({
            where: {
              ...buildTenantFilter(tenantId),
              channel: d.channel,
              OR: orFilters,
            },
            orderBy: { lastMessageAt: 'desc' },
          })
        : null;

    if (existingConv) {
      const { createdMsg, updatedConv } = await prisma.$transaction(async (tx) => {
        const msg = await tx.message.create({
          data: {
            conversationId: existingConv.id,
            senderType: d.senderType,
            senderUserId: d.senderType === 'AGENT' ? (user?.id ?? null) : null,
            senderName,
            body: d.initialMessage,
            isRead: d.senderType !== 'CUSTOMER',
          },
        });
        const conv = await tx.conversation.update({
          where: { id: existingConv.id },
          data: {
            ...(d.customerId && !existingConv.customerId ? { customerId: d.customerId } : {}),
            ...(d.contactPhone && !existingConv.contactPhone ? { contactPhone: d.contactPhone } : {}),
            ...(d.contactEmail && !existingConv.contactEmail ? { contactEmail: d.contactEmail } : {}),
            lastMessage: d.initialMessage,
            lastMessageAt: msg.createdAt,
            status: 'OPEN',
            isArchived: false,
            ...(d.senderType === 'CUSTOMER' ? { unreadCount: { increment: 1 } } : {}),
          },
          include: CONVERSATION_INCLUDE,
        });
        return { createdMsg: msg, updatedConv: conv };
      });

      broadcastRealtimeEvent({
        type: 'message.created',
        tenantId: updatedConv.tenantId,
        payload: serializeMessage(createdMsg),
      });
      broadcastRealtimeEvent({
        type: 'conversation.updated',
        tenantId: updatedConv.tenantId,
        payload: updatedConv,
      });

      // Dispatch outbound WhatsApp message via Octuvia
      if (d.senderType === 'AGENT' && updatedConv.channel === 'WHATSAPP' && (d.contactPhone || updatedConv.contactPhone)) {
        void sendOctuviaMessage({
          to: d.contactPhone || updatedConv.contactPhone!,
          body: d.initialMessage,
          conversationId: updatedConv.id,
        });
      }

      return sendOk(res, updatedConv, undefined, 200);
    }

    const created = await prisma.conversation.create({
      data: {
        tenantId,
        customerId: d.customerId ?? null,
        contactName: d.contactName,
        contactPhone: d.contactPhone ?? null,
        contactEmail: d.contactEmail ?? null,
        subject: d.subject ?? null,
        channel: d.channel,
        status: 'OPEN',
        unreadCount: d.senderType === 'CUSTOMER' ? 1 : 0,
        lastMessage: d.initialMessage,
        lastMessageAt: new Date(),
        messages: {
          create: {
            senderType: d.senderType,
            senderUserId: d.senderType === 'AGENT' ? (user?.id ?? null) : null,
            senderName,
            body: d.initialMessage,
            isRead: d.senderType !== 'CUSTOMER',
          },
        },
      },
      include: CONVERSATION_INCLUDE,
    });

    await recordAudit({
      userId: req.auth!.sub,
      tenantId,
      action: 'messages.create',
      entity: 'Conversation',
      metadata: { conversationId: created.id, channel: created.channel },
      ipAddress: req.ip,
    });

    broadcastRealtimeEvent({
      type: 'conversation.created',
      tenantId: created.tenantId,
      payload: created,
    });

    // Dispatch outbound WhatsApp message via Octuvia for new conversations started by an agent
    if (d.senderType === 'AGENT' && created.channel === 'WHATSAPP' && created.contactPhone) {
      void sendOctuviaMessage({
        to: created.contactPhone,
        body: d.initialMessage,
        conversationId: created.id,
      });
    }

    return sendOk(res, created, undefined, 201);
  },
);

messagesRouter.post(
  '/messages/conversations/:id/messages',
  requirePermission('messages.create'),
  async (req, res) => {
    const id = paramId(req.params.id);
    const parsed = createMessageSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'El mensaje no es válido.',
        parsed.error.flatten().fieldErrors,
      );
    }

    const conv = await prisma.conversation.findFirst({
      where: {
        id,
        ...buildTenantFilter(req.auth!.tenantId),
      },
    });

    if (!conv) {
      return sendError(res, 404, 'NOT_FOUND', 'Conversación no encontrada.');
    }

    const d = parsed.data;
    const user = await prisma.user.findUnique({
      where: { id: req.auth!.sub },
      select: { id: true, fullName: true },
    });
    const senderName = d.senderType === 'CUSTOMER' ? conv.contactName : (user?.fullName ?? 'Agente');

    let replyToBody: string | null = null;
    let replyToSender: string | null = null;
    let validReplyToId: string | null = null;
    if (d.replyToId) {
      const target = await prisma.message.findFirst({
        where: { id: d.replyToId, conversationId: conv.id },
        select: { id: true, body: true, senderName: true },
      });
      if (target) {
        validReplyToId = target.id;
        replyToBody = target.body.slice(0, 280);
        replyToSender = target.senderName;
      }
    }

    const fallbackLabel =
      d.messageType === 'IMAGE'
        ? '📷 Imagen'
        : d.messageType === 'VIDEO'
          ? '🎬 Video'
          : d.messageType === 'AUDIO'
            ? '🎤 Nota de voz'
            : d.messageType === 'DOCUMENT'
              ? `📄 ${d.mediaName ?? 'Documento'}`
              : d.messageType === 'STICKER'
                ? '🧩 Sticker'
                : d.messageType === 'LOCATION'
                  ? '📍 Ubicación'
                  : '';
    const effectiveBody = d.body?.trim() || fallbackLabel;

    // Store base64 media attachments on disk instead of bloating PostgreSQL
    let storedMediaUrl = d.mediaUrl ?? null;
    let storedMediaMime = d.mediaMime ?? null;
    let storedMediaSize = d.mediaSize ?? null;
    if (d.mediaUrl && d.mediaUrl.startsWith('data:')) {
      const saved = saveMediaDataUrl({
        dataUrl: d.mediaUrl,
        tenantId: conv.tenantId,
        mimeHint: d.mediaMime,
        nameHint: d.mediaName,
      });
      if (saved) {
        storedMediaUrl = saved.url;
        storedMediaMime = saved.mime;
        storedMediaSize = saved.size;
      }
    }

    const msg = await prisma.$transaction(async (tx) => {
      const createdMsg = await tx.message.create({
        data: {
          conversationId: conv.id,
          senderType: d.senderType,
          senderUserId: d.senderType === 'AGENT' ? (user?.id ?? null) : null,
          senderName,
          body: effectiveBody,
          messageType: d.messageType ?? 'TEXT',
          mediaUrl: storedMediaUrl,
          mediaName: d.mediaName ?? null,
          mediaMime: storedMediaMime,
          mediaSize: storedMediaSize,
          replyToId: validReplyToId,
          replyToBody,
          replyToSender,
          isRead: d.senderType !== 'CUSTOMER',
        },
      });

      await tx.conversation.update({
        where: { id: conv.id },
        data: {
          lastMessage: effectiveBody,
          lastMessageAt: createdMsg.createdAt,
          unreadCount: d.senderType === 'CUSTOMER' ? { increment: 1 } : 0,
          ...(d.senderType === 'CUSTOMER' && conv.status === 'RESOLVED' ? { status: 'OPEN' } : {}),
        },
      });

      return createdMsg;
    });

    if (d.metadata) {
      await saveMessageMetadata(msg.id, d.metadata);
    }

    const serialized = { ...serializeMessage(msg), metadata: d.metadata ?? null };
    broadcastRealtimeEvent({
      type: 'message.created',
      tenantId: conv.tenantId,
      payload: serialized,
    });

    // Best-effort outbound dispatch to Octuvia if enabled for WhatsApp chats
    if (d.senderType === 'AGENT' && conv.channel === 'WHATSAPP' && conv.contactPhone) {
      void sendOctuviaMessage({
        to: conv.contactPhone,
        body: effectiveBody,
        messageType: d.messageType,
        mediaUrl: storedMediaUrl,
        mediaName: d.mediaName ?? null,
        mediaMime: storedMediaMime,
        conversationId: conv.id,
      });
    }

    return sendOk(res, serialized, undefined, 201);
  },
);

messagesRouter.patch(
  '/messages/conversations/:id/status',
  requirePermission('messages.update'),
  async (req, res) => {
    const id = paramId(req.params.id);
    const parsed = updateConversationStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Estado inválido.');
    }

    const conv = await prisma.conversation.findFirst({
      where: {
        id,
        ...buildTenantFilter(req.auth!.tenantId),
      },
    });
    if (!conv) {
      return sendError(res, 404, 'NOT_FOUND', 'Conversación no encontrada.');
    }

    const updated = await prisma.conversation.update({
      where: { id: conv.id },
      data: { status: parsed.data.status },
      include: CONVERSATION_INCLUDE,
    });

    return sendOk(res, updated);
  },
);

messagesRouter.patch(
  '/messages/conversations/:id',
  requirePermission('messages.update'),
  async (req, res) => {
    const id = paramId(req.params.id);
    const parsed = updateConversationMetaSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Datos de actualización inválidos.');
    }

    const conv = await prisma.conversation.findFirst({
      where: {
        id,
        ...buildTenantFilter(req.auth!.tenantId),
      },
    });
    if (!conv) {
      return sendError(res, 404, 'NOT_FOUND', 'Conversación no encontrada.');
    }

    const d = parsed.data;
    const updated = await prisma.conversation.update({
      where: { id: conv.id },
      data: {
        ...(d.status !== undefined ? { status: d.status } : {}),
        ...(d.isPinned !== undefined ? { isPinned: d.isPinned } : {}),
        ...(d.isArchived !== undefined ? { isArchived: d.isArchived } : {}),
        ...(d.botPausedBy !== undefined ? { botPausedBy: d.botPausedBy } : {}),
        ...(d.unreadCount !== undefined ? { unreadCount: d.unreadCount } : {}),
      },
      include: CONVERSATION_INCLUDE,
    });

    broadcastRealtimeEvent({
      type: 'conversation.updated',
      tenantId: updated.tenantId,
      payload: updated,
    });

    return sendOk(res, updated);
  },
);

messagesRouter.delete(
  '/messages/conversations/:id',
  requirePermission('messages.delete'),
  async (req, res) => {
    const id = paramId(req.params.id);
    const conv = await prisma.conversation.findFirst({
      where: {
        id,
        ...buildTenantFilter(req.auth!.tenantId),
      },
    });
    if (!conv) {
      return sendError(res, 404, 'NOT_FOUND', 'Conversación no encontrada.');
    }

    await prisma.conversation.delete({ where: { id: conv.id } });
    return sendOk(res, { deleted: true });
  },
);

messagesRouter.patch(
  '/messages/messages/:msgId',
  requirePermission('messages.update'),
  async (req, res) => {
    const msgId = paramId(req.params.msgId);
    const parsed = updateMessageSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'El mensaje editado no es válido.');
    }

    const msg = await prisma.message.findFirst({
      where: {
        id: msgId,
        conversation: buildTenantFilter(req.auth!.tenantId),
      },
    });
    if (!msg) {
      return sendError(res, 404, 'NOT_FOUND', 'Mensaje no encontrado.');
    }

    const updated = await prisma.message.update({
      where: { id: msg.id },
      data: {
        body: parsed.data.body,
        editedAt: new Date(),
      },
    });

    // Keep conversation preview synced if this was the latest message
    const latest = await prisma.message.findFirst({
      where: { conversationId: msg.conversationId },
      orderBy: { createdAt: 'desc' },
      select: { id: true },
    });
    if (latest?.id === updated.id) {
      await prisma.conversation.update({
        where: { id: msg.conversationId },
        data: { lastMessage: updated.body },
      });
    }

    return sendOk(res, serializeMessage(updated));
  },
);

messagesRouter.post(
  '/messages/messages/:msgId/react',
  requirePermission('messages.read'),
  async (req, res) => {
    const msgId = paramId(req.params.msgId);
    const parsed = reactMessageSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Reacción inválida.');
    }

    const msg = await prisma.message.findFirst({
      where: {
        id: msgId,
        conversation: buildTenantFilter(req.auth!.tenantId),
      },
    });
    if (!msg) {
      return sendError(res, 404, 'NOT_FOUND', 'Mensaje no encontrado.');
    }

    const emoji = parsed.data.emoji;
    const actorId = req.auth!.sub;
    const preservedMeta = extractMetaFromReactions(msg.reactions);
    const reactions = normalizeReactions(msg.reactions);
    const current = reactions[emoji] ?? [];
    if (current.includes(actorId)) {
      const next = current.filter((u) => u !== actorId);
      if (next.length === 0) delete reactions[emoji];
      else reactions[emoji] = next;
    } else {
      reactions[emoji] = [...current, actorId];
    }

    const storedReactions: Record<string, unknown> = {
      ...reactions,
      ...(preservedMeta ? { __meta: preservedMeta } : {}),
    };

    const updated = await prisma.message.update({
      where: { id: msg.id },
      data: { reactions: storedReactions as unknown as Prisma.InputJsonValue },
    });

    const [hydrated] = await attachMessageMetadata([updated]);
    return sendOk(res, serializeMessage(hydrated));
  },
);

messagesRouter.post(
  '/messages/messages/:msgId/pin',
  requirePermission('messages.update'),
  async (req, res) => {
    const msgId = paramId(req.params.msgId);
    const msg = await prisma.message.findFirst({
      where: {
        id: msgId,
        conversation: buildTenantFilter(req.auth!.tenantId),
      },
    });
    if (!msg) {
      return sendError(res, 404, 'NOT_FOUND', 'Mensaje no encontrado.');
    }

    const updated = await prisma.message.update({
      where: { id: msg.id },
      data: { isPinned: !msg.isPinned },
    });

    return sendOk(res, serializeMessage(updated));
  },
);

messagesRouter.post(
  '/messages/messages/:msgId/forward',
  requirePermission('messages.create'),
  async (req, res) => {
    const msgId = paramId(req.params.msgId);
    const parsed = forwardMessageSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Selecciona un chat destino válido.');
    }

    const tenantWhere = buildTenantFilter(req.auth!.tenantId);
    const [source, targetConv, user] = await Promise.all([
      prisma.message.findFirst({
        where: { id: msgId, conversation: tenantWhere },
      }),
      prisma.conversation.findFirst({
        where: { id: parsed.data.targetConversationId, ...tenantWhere },
      }),
      prisma.user.findUnique({
        where: { id: req.auth!.sub },
        select: { id: true, fullName: true },
      }),
    ]);

    if (!source) {
      return sendError(res, 404, 'NOT_FOUND', 'Mensaje origen no encontrado.');
    }
    if (!targetConv) {
      return sendError(res, 404, 'TARGET_NOT_FOUND', 'Conversación destino no encontrada.');
    }

    const forwarded = await prisma.$transaction(async (tx) => {
      const createdMsg = await tx.message.create({
        data: {
          conversationId: targetConv.id,
          senderType: 'AGENT',
          senderUserId: user?.id ?? null,
          senderName: user?.fullName ?? 'Agente',
          body: source.body,
          forwardedFrom: source.senderName,
          isRead: true,
        },
      });
      await tx.conversation.update({
        where: { id: targetConv.id },
        data: {
          lastMessage: source.body,
          lastMessageAt: createdMsg.createdAt,
        },
      });
      return createdMsg;
    });

    return sendOk(res, serializeMessage(forwarded), undefined, 201);
  },
);

messagesRouter.delete(
  '/messages/messages/:msgId',
  requirePermission('messages.delete'),
  async (req, res) => {
    const msgId = paramId(req.params.msgId);
    const msg = await prisma.message.findFirst({
      where: {
        id: msgId,
        conversation: buildTenantFilter(req.auth!.tenantId),
      },
    });
    if (!msg) {
      return sendError(res, 404, 'NOT_FOUND', 'Mensaje no encontrado.');
    }

    await prisma.message.delete({ where: { id: msg.id } });

    const latest = await prisma.message.findFirst({
      where: { conversationId: msg.conversationId },
      orderBy: { createdAt: 'desc' },
      select: { body: true, createdAt: true },
    });
    await prisma.conversation.update({
      where: { id: msg.conversationId },
      data: {
        lastMessage: latest?.body ?? null,
        ...(latest ? { lastMessageAt: latest.createdAt } : {}),
      },
    });

    return sendOk(res, {
      deleted: true,
      conversationId: msg.conversationId,
      lastMessage: latest?.body ?? null,
      lastMessageAt: latest?.createdAt ?? null,
    });
  },
);
