import { prisma } from './prisma.js';
import { broadcastRealtimeEvent } from './realtime.js';
import { saveMessageMetadata } from './messageMeta.js';
import { sendOctuviaMessageDetailed, sendOctuviaTyping } from './octuvia.js';
import { generateGeminiReply } from './gemini.js';

interface FlowButtonOption {
  id: string;
  label: string;
  nextNodeId: string;
}

interface FlowNodeItem {
  id: string;
  type:
    | 'start'
    | 'keyword'
    | 'message'
    | 'buttons'
    | 'list'
    | 'template'
    | 'cta'
    | 'input'
    | 'condition'
    | 'handoff'
    | 'ai'
    | 'webhook'
    | 'delay'
    | 'fallback';
  title: string;
  body: string;
  options: FlowButtonOption[];
  nextNodeId: string;
  templateName?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  headerImageUrl?: string;
  headerImageName?: string;
  inputKind?: 'text' | 'number' | 'dni' | 'location' | 'media';
  variableName?: string;
  validationError?: string;
  conditionKind?: 'schedule' | 'customer_status' | 'variable';
  conditionVariable?: string;
  conditionOperator?: 'equals' | 'contains' | 'exists';
  conditionValue?: string;
  scheduleStart?: string;
  scheduleEnd?: string;
  handoffDepartment?: string;
  handoffTag?: string;
  handoffNote?: string;
  pauseBot?: boolean;
  aiPrompt?: string;
  aiUseKnowledge?: boolean;
  webhookMethod?: 'GET' | 'POST';
  webhookUrl?: string;
  webhookSaveAs?: string;
  keywords?: string[];
  maxRetries?: number;
}

interface FlowDefinition {
  id: string;
  name: string;
  channel: 'all' | 'whatsapp' | 'facebook' | 'instagram';
  trigger:
    | 'first_message'
    | 'keyword'
    | 'after_hours'
    | 'payment_receipt'
    | 'invoice_due'
    | 'installation_scheduled'
    | 'fallback';
  keywords: string[];
  priority: number;
  published: boolean;
  nodes: FlowNodeItem[];
}

interface AutomationConfigShape {
  enabled?: boolean;
  botName?: string;
  fallbackMessage?: string;
  businessContext?: string;
  disabledServiceIds?: string[];
  flows?: FlowNodeItem[];
  flowDefinitions?: FlowDefinition[];
  rules?: Array<{ keyword: string; response: string; enabled: boolean }>;
  trainingPairs?: Array<{ question: string; answer: string }>;
}

interface SessionState {
  flowId: string;
  waitingNodeId: string | null;
  variables: Record<string, string>;
  retries: number;
  updatedAt: number;
}

const SESSION_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const MAX_BOT_SESSIONS = 5_000;
const sessions = new Map<string, SessionState>();

const sessionSweepTimer = setInterval(() => {
  const now = Date.now();
  for (const [key, state] of sessions.entries()) {
    if (now - state.updatedAt > SESSION_TTL_MS) {
      sessions.delete(key);
    }
  }
  if (sessions.size > MAX_BOT_SESSIONS) {
    const overflow = sessions.size - MAX_BOT_SESSIONS;
    let removed = 0;
    for (const key of sessions.keys()) {
      sessions.delete(key);
      if (++removed >= overflow) break;
    }
  }
}, 15 * 60 * 1000);
sessionSweepTimer.unref?.();

function normalizeText(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function interpolate(text: string, vars: Record<string, string>): string {
  return text.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key: string) => vars[key] ?? '');
}

function getLimaHHMM(): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Lima',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date());
  const hh = parts.find((p) => p.type === 'hour')?.value ?? '12';
  const mm = parts.find((p) => p.type === 'minute')?.value ?? '00';
  return `${hh}:${mm}`;
}

function isWithinSchedule(start = '08:00', end = '20:00'): boolean {
  const now = getLimaHHMM();
  return now >= start && now <= end;
}

function getSession(conversationId: string, baseVars: Record<string, string>): SessionState | null {
  const existing = sessions.get(conversationId);
  if (!existing) return null;
  if (Date.now() - existing.updatedAt > SESSION_TTL_MS) {
    sessions.delete(conversationId);
    return null;
  }
  existing.variables = { ...baseVars, ...existing.variables };
  existing.updatedAt = Date.now();
  return existing;
}

function matchKnowledgeRule(
  query: string,
  rules: Array<{ keyword: string; response: string; enabled: boolean }>,
  pairs: Array<{ question: string; answer: string }>,
): string | null {
  const normQ = normalizeText(query);
  for (const r of rules) {
    if (!r.enabled) continue;
    const kws = r.keyword.split(',').map(normalizeText).filter(Boolean);
    if (kws.some((k) => normQ.includes(k))) return r.response;
  }
  for (const p of pairs) {
    const words = normalizeText(p.question)
      .split(/\s+/)
      .filter((w) => w.length > 3);
    if (words.some((w) => normQ.includes(w))) return p.answer;
  }
  return null;
}

function matchOption(
  node: FlowNodeItem,
  text: string,
  interactiveReplyId?: string | null,
): FlowButtonOption | null {
  const options = node.options ?? [];
  if (options.length === 0) return null;

  if (interactiveReplyId) {
    const byId = options.find((o) => o.id === interactiveReplyId);
    if (byId) return byId;
  }

  const norm = normalizeText(text);
  // Numeric selection (e.g. "1", "2", "3")
  if (/^\d+$/.test(norm)) {
    const idx = Number(norm) - 1;
    if (idx >= 0 && idx < options.length) return options[idx];
  }

  return (
    options.find((o) => {
      const nl = normalizeText(o.label);
      return nl && (norm === nl || norm.includes(nl) || nl.includes(norm));
    }) ?? null
  );
}

async function emitBotReply(params: {
  conversationId: string;
  tenantId: string | null;
  contactPhone: string | null;
  octuviaConversationId?: string | null;
  botName: string;
  body: string;
  buttons?: Array<{ id: string; title: string }>;
  listOptions?: Array<{ id: string; title: string; description?: string }>;
  cta?: { label: string; url: string } | null;
  template?: { id: string; body_parameters?: string[] } | null;
  headerImageUrl?: string | null;
  headerImageName?: string | null;
}) {
  const displayLines = [params.body];
  if (params.buttons && params.buttons.length > 0 && params.buttons.length > 3) {
    params.buttons.forEach((b, i) => displayLines.push(`${i + 1}. ${b.title}`));
  }
  const savedBody = displayLines.join('\n').trim();
  if (!savedBody && !params.template?.id) return;

  const hasButtons = Boolean(params.buttons && params.buttons.length > 0);
  const hasList = Boolean(params.listOptions && params.listOptions.length > 0);
  const hasCta = Boolean(params.cta);
  const hasTemplate = Boolean(params.template?.id);
  const metadata =
    hasButtons || hasList || hasCta || hasTemplate
      ? {
          interactive: {
            type: hasTemplate
              ? ('template' as const)
              : hasButtons
                ? ('buttons' as const)
                : hasList
                  ? ('list' as const)
                  : ('cta_url' as const),
            footer: params.botName || null,
            ...(hasButtons ? { buttons: params.buttons } : {}),
            ...(hasList
              ? { listButtonText: 'Ver opciones', listOptions: params.listOptions }
              : {}),
            ...(hasCta ? { cta: params.cta } : {}),
            ...(hasTemplate ? { template: params.template } : {}),
          },
        }
      : undefined;

  let savedMsgId: string | null = null;
  const headerImg = params.headerImageUrl?.trim() || null;
  try {
    const msg = await prisma.message.create({
      data: {
        conversationId: params.conversationId,
        senderType: 'AGENT',
        senderUserId: null,
        senderName: params.botName,
        body: savedBody || `[Plantilla: ${params.template?.id}]`,
        messageType: headerImg ? 'IMAGE' : 'TEXT',
        mediaUrl: headerImg,
        mediaName: headerImg ? params.headerImageName?.trim() || 'imagen.jpg' : null,
        isRead: true,
      },
    });
    savedMsgId = msg.id;

    if (metadata) {
      await saveMessageMetadata(msg.id, metadata);
    }

    const updatedConv = await prisma.conversation.update({
      where: { id: params.conversationId },
      data: {
        lastMessage: msg.body,
        lastMessageAt: msg.createdAt,
      },
      include: {
        customer: { select: { id: true, code: true, fullName: true, phone: true, email: true } },
      },
    });

    broadcastRealtimeEvent({
      type: 'message.created',
      tenantId: params.tenantId,
      payload: { ...msg, reactions: {}, metadata: metadata ?? null },
    });
    broadcastRealtimeEvent({
      type: 'conversation.updated',
      tenantId: params.tenantId,
      payload: updatedConv,
    });
  } catch (err) {
    console.error('[botEngine] Failed to persist bot reply in DB (still dispatching via Octuvia):', err);
  }

  if (params.contactPhone || params.octuviaConversationId) {
    // Send optional header image first so Octuvia delivers image + interactive buttons/list reliably
    if (headerImg) {
      const imgRes = await sendOctuviaMessageDetailed({
        to: params.contactPhone || '',
        body: '',
        messageType: 'IMAGE',
        mediaUrl: headerImg,
        mediaName: params.headerImageName?.trim() || 'imagen.jpg',
        octuviaConversationId: params.octuviaConversationId ?? null,
        conversationId: params.conversationId,
      });
      if (!imgRes.ok) {
        console.error('[botEngine] Octuvia rejected header image:', imgRes.error);
      }
    }

    const result = await sendOctuviaMessageDetailed({
      to: params.contactPhone || '',
      body: params.body,
      buttons: params.buttons && params.buttons.length > 0 && params.buttons.length <= 3 ? params.buttons : undefined,
      listOptions: params.listOptions,
      cta: params.cta ?? null,
      template: params.template ?? null,
      octuviaConversationId: params.octuviaConversationId ?? null,
      conversationId: params.conversationId,
      footer: params.botName,
    });

    if (savedMsgId) {
      const delivery = result.ok
        ? { status: 'queued', octuviaMessageId: result.octuviaMessageId ?? null }
        : { status: 'failed', error: result.error ?? 'Octuvia rechazó el envío.' };
      const nextMeta = { ...(metadata ?? {}), delivery };
      await saveMessageMetadata(savedMsgId, nextMeta);
      if (!result.ok) {
        console.error('[botEngine] Octuvia rejected bot reply:', result.error);
        const refreshed = await prisma.message.findUnique({ where: { id: savedMsgId } });
        if (refreshed) {
          broadcastRealtimeEvent({
            type: 'message.updated',
            tenantId: params.tenantId,
            payload: { ...refreshed, reactions: {}, metadata: nextMeta },
          });
        }
      }
    }
  }
}

export async function processInboundBotMessage(input: {
  conversationId: string;
  tenantId: string | null;
  contactPhone: string | null;
  contactName: string;
  customerId: string | null;
  text: string;
  messageType: string;
  octuviaConversationId?: string | null;
  interactiveReplyId?: string | null;
}): Promise<void> {
  try {
    // 1. Check if agent took manual control
    const conv = await prisma.conversation.findUnique({
      where: { id: input.conversationId },
      select: { id: true, botPausedBy: true, customerId: true },
    });
    if (!conv || conv.botPausedBy) return;

    // 2. Load workspace automation config
    const scopeKey = input.tenantId ?? 'global';
    const ws = await prisma.tenantWorkspaceConfig.findUnique({ where: { scopeKey } });
    const cfg = (ws?.automationConfig ?? null) as AutomationConfigShape | null;
    if (!cfg || !cfg.enabled) return;

    const botName = cfg.botName?.trim() || 'FASTLINE Bot';
    const rules = Array.isArray(cfg.rules) ? cfg.rules : [];
    const trainingPairs = Array.isArray(cfg.trainingPairs) ? cfg.trainingPairs : [];

    // 3. Build normalized list of published flows sorted by priority
    let flows: FlowDefinition[] = [];
    if (Array.isArray(cfg.flowDefinitions) && cfg.flowDefinitions.length > 0) {
      flows = cfg.flowDefinitions
        .filter((f) => f.published !== false && (f.channel === 'all' || f.channel === 'whatsapp'))
        .sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99));
    } else if (Array.isArray(cfg.flows) && cfg.flows.length > 0) {
      flows = [
        {
          id: 'legacy-main',
          name: 'Flujo principal',
          channel: 'all',
          trigger: 'first_message',
          keywords: [],
          priority: 1,
          published: true,
          nodes: cfg.flows,
        },
      ];
    }

    if (flows.length === 0) return;

    // Show typing indicator on Octuvia if thread ID is available
    if (input.octuviaConversationId) {
      void sendOctuviaTyping(input.octuviaConversationId);
    }

    // Load starting price for {{precio}} interpolation
    const cheapestService = await prisma.service.findFirst({
      where: { ...(input.tenantId ? { tenantId: input.tenantId } : {}), status: 'ACTIVE' },
      orderBy: { priceCents: 'asc' },
      select: { name: true, priceCents: true, currency: true },
    });

    const baseVars: Record<string, string> = {
      nombre: input.contactName || 'cliente',
      telefono: input.contactPhone || '',
      empresa: 'FASTLINE',
      plan: cheapestService?.name || 'Fibra Óptica',
      precio: cheapestService
        ? `${cheapestService.currency === 'PEN' ? 'S/' : '$'} ${(cheapestService.priceCents / 100).toFixed(2)}`
        : 'S/ 69.90',
    };

    const normText = normalizeText(input.text);
    const session = getSession(input.conversationId, baseVars);

    const runNode = async (flow: FlowDefinition, nodeId: string, state: SessionState, depth = 0): Promise<void> => {
      if (depth > 8) return;
      const byId = new Map(flow.nodes.map((n) => [n.id, n]));
      const node = byId.get(nodeId);
      if (!node) {
        state.waitingNodeId = null;
        return;
      }

      const bodyText = interpolate(node.body || '', state.variables).trim();

      if (node.type === 'condition') {
        let passed = true;
        if (node.conditionKind === 'schedule') {
          passed = isWithinSchedule(node.scheduleStart || '08:00', node.scheduleEnd || '20:00');
        } else if (node.conditionKind === 'customer_status') {
          passed = Boolean(conv.customerId);
        } else if (node.conditionKind === 'variable') {
          const val = state.variables[node.conditionVariable?.trim() || ''] ?? '';
          const target = node.conditionValue?.trim() || '';
          if (node.conditionOperator === 'exists') passed = Boolean(val);
          else if (node.conditionOperator === 'contains')
            passed = normalizeText(val).includes(normalizeText(target));
          else passed = normalizeText(val) === normalizeText(target);
        }
        const branch = node.options[passed ? 0 : 1];
        if (branch?.nextNodeId) {
          await runNode(flow, branch.nextNodeId, state, depth + 1);
        }
        return;
      }

      if (node.type === 'webhook') {
        const url = interpolate(node.webhookUrl || '', state.variables).trim();
        if (url && (url.startsWith('http://') || url.startsWith('https://'))) {
          try {
            const res = await fetch(url, {
              method: node.webhookMethod || 'GET',
              signal: AbortSignal.timeout(5000),
            });
            const data = await res.text();
            if (node.webhookSaveAs?.trim()) {
              state.variables[node.webhookSaveAs.trim()] = data.slice(0, 200);
            }
          } catch {
            // keep going without crashing bot
          }
        }
        if (node.nextNodeId) {
          await runNode(flow, node.nextNodeId, state, depth + 1);
        }
        return;
      }

      if (node.type === 'handoff') {
        await emitBotReply({
          conversationId: input.conversationId,
          tenantId: input.tenantId,
          contactPhone: input.contactPhone,
          octuviaConversationId: input.octuviaConversationId,
          botName,
          body: bodyText || 'Te estamos derivando con un asesor.',
        });
        if (node.pauseBot !== false) {
          await prisma.conversation.update({
            where: { id: input.conversationId },
            data: { botPausedBy: `${botName} → ${node.handoffDepartment || 'Soporte'}` },
          });
        }
        sessions.delete(input.conversationId);
        return;
      }

      if (node.type === 'ai') {
        let reply: string | null = null;
        if (node.aiUseKnowledge !== false) {
          reply = matchKnowledgeRule(input.text, rules, trainingPairs);
        }
        if (!reply) {
          const gem = await generateGeminiReply({
            systemPrompt: [
              `Eres ${botName}, asistente de FASTLINE ISP. Responde breve y cordial para WhatsApp.`,
              cfg.businessContext || '',
              node.aiPrompt || '',
            ]
              .filter(Boolean)
              .join('\n\n'),
            userPrompt: input.text,
          });
          if (gem.ok) reply = gem.text;
        }
        await emitBotReply({
          conversationId: input.conversationId,
          tenantId: input.tenantId,
          contactPhone: input.contactPhone,
          octuviaConversationId: input.octuviaConversationId,
          botName,
          body: reply || bodyText || cfg.fallbackMessage || 'En un momento un asesor te atiende.',
        });
        state.waitingNodeId = node.nextNodeId ? null : node.id;
        if (node.nextNodeId) {
          await runNode(flow, node.nextNodeId, state, depth + 1);
        }
        return;
      }

      if (node.type === 'buttons' || node.type === 'list') {
        const mapped = node.options.map((o) => ({ id: o.id, title: o.label }));
        await emitBotReply({
          conversationId: input.conversationId,
          tenantId: input.tenantId,
          contactPhone: input.contactPhone,
          octuviaConversationId: input.octuviaConversationId,
          botName,
          body: bodyText || 'Elige una opción:',
          buttons: node.type === 'buttons' ? mapped : undefined,
          listOptions: node.type === 'list' ? mapped : undefined,
          headerImageUrl: node.headerImageUrl ?? null,
          headerImageName: node.headerImageName ?? null,
        });
        state.waitingNodeId = node.id;
        sessions.set(input.conversationId, state);
        return;
      }

      if (node.type === 'cta') {
        await emitBotReply({
          conversationId: input.conversationId,
          tenantId: input.tenantId,
          contactPhone: input.contactPhone,
          octuviaConversationId: input.octuviaConversationId,
          botName,
          body: bodyText,
          cta:
            node.ctaUrl && node.ctaUrl.startsWith('http')
              ? { label: node.ctaLabel || 'Abrir enlace', url: node.ctaUrl }
              : null,
          headerImageUrl: node.headerImageUrl ?? null,
          headerImageName: node.headerImageName ?? null,
        });
        state.waitingNodeId = null;
        if (node.nextNodeId) {
          await runNode(flow, node.nextNodeId, state, depth + 1);
        }
        return;
      }

      if (node.type === 'template') {
        await emitBotReply({
          conversationId: input.conversationId,
          tenantId: input.tenantId,
          contactPhone: input.contactPhone,
          octuviaConversationId: input.octuviaConversationId,
          botName,
          body: bodyText,
          template: node.templateName?.trim() ? { id: node.templateName.trim() } : null,
        });
        state.waitingNodeId = null;
        if (node.nextNodeId) {
          await runNode(flow, node.nextNodeId, state, depth + 1);
        }
        return;
      }

      if (node.type === 'input') {
        await emitBotReply({
          conversationId: input.conversationId,
          tenantId: input.tenantId,
          contactPhone: input.contactPhone,
          octuviaConversationId: input.octuviaConversationId,
          botName,
          body: bodyText || 'Por favor, envíanos el dato solicitado:',
        });
        state.waitingNodeId = node.id;
        sessions.set(input.conversationId, state);
        return;
      }

      // start, message, keyword, fallback, delay
      // Don't send internal helper copy of keyword router nodes when they connect to a next block
      const isRouterKeyword = node.type === 'keyword' && Boolean(node.nextNodeId);
      if (bodyText && !isRouterKeyword) {
        await emitBotReply({
          conversationId: input.conversationId,
          tenantId: input.tenantId,
          contactPhone: input.contactPhone,
          octuviaConversationId: input.octuviaConversationId,
          botName,
          body: bodyText,
        });
      }
      if (node.nextNodeId) {
        await runNode(flow, node.nextNodeId, state, depth + 1);
      } else {
        state.waitingNodeId = null;
        sessions.set(input.conversationId, state);
      }
    };

    // 4. Continue active waiting node in session if any
    if (session?.waitingNodeId) {
      const activeFlow = flows.find((f) => f.id === session.flowId) ?? flows[0];
      const waitingNode = activeFlow.nodes.find((n) => n.id === session.waitingNodeId);
      if (waitingNode) {
        if (waitingNode.type === 'buttons' || waitingNode.type === 'list') {
          const picked = matchOption(waitingNode, input.text, input.interactiveReplyId);
          if (picked?.nextNodeId) {
            session.retries = 0;
            await runNode(activeFlow, picked.nextNodeId, session);
            return;
          }
          // Fall through to keyword / fallback matching if user typed something unrelated
        } else if (waitingNode.type === 'input') {
          const trimmed = input.text.trim();
          const kind = waitingNode.inputKind ?? 'text';
          let valid = Boolean(trimmed);
          if (kind === 'dni') valid = /^\d{8}(\d{3})?$/.test(trimmed.replace(/\D/g, ''));
          else if (kind === 'number') valid = /^\d+/.test(trimmed.replace(/\s/g, ''));
          else if (kind === 'media') valid = input.messageType !== 'TEXT';

          if (!valid) {
            await emitBotReply({
              conversationId: input.conversationId,
              tenantId: input.tenantId,
              contactPhone: input.contactPhone,
              octuviaConversationId: input.octuviaConversationId,
              botName,
              body:
                waitingNode.validationError ||
                'No pudimos validar el formato. Por favor, intenta nuevamente.',
            });
            return;
          }
          if (waitingNode.variableName?.trim()) {
            session.variables[waitingNode.variableName.trim()] = trimmed;
          }
          session.waitingNodeId = null;
          if (waitingNode.nextNodeId) {
            await runNode(activeFlow, waitingNode.nextNodeId, session);
          }
          return;
        }
      }
    }

    // 4b. Stateless fallback: if in-memory session was recycled (e.g. cPanel Passenger),
    // still match button/list taps by interactiveReplyId or exact option label across published flows!
    if (!session?.waitingNodeId) {
      for (const flow of flows) {
        for (const node of flow.nodes) {
          if (node.type !== 'buttons' && node.type !== 'list') continue;
          const picked = input.interactiveReplyId
            ? matchOption(node, input.text, input.interactiveReplyId)
            : (node.options ?? []).find((o) => {
                const nl = normalizeText(o.label);
                return nl && normText === nl;
              }) ?? null;
          if (picked?.nextNodeId) {
            const recoveredState: SessionState = {
              flowId: flow.id,
              waitingNodeId: null,
              variables: { ...baseVars },
              retries: 0,
              updatedAt: Date.now(),
            };
            sessions.set(input.conversationId, recoveredState);
            await runNode(flow, picked.nextNodeId, recoveredState);
            return;
          }
        }
      }
    }

    // 5. Match standalone keyword nodes inside any published flow
    for (const flow of flows) {
      const kwNode = flow.nodes.find(
        (n) =>
          n.type === 'keyword' &&
          (n.keywords ?? []).some((kw) => {
            const nk = normalizeText(kw);
            return nk && normText.includes(nk);
          }),
      );
      if (kwNode) {
        const nextState: SessionState = {
          flowId: flow.id,
          waitingNodeId: null,
          variables: { ...baseVars, ...(session?.variables ?? {}) },
          retries: 0,
          updatedAt: Date.now(),
        };
        sessions.set(input.conversationId, nextState);
        await runNode(flow, kwNode.id, nextState);
        return;
      }
    }

    // 6. Match flow triggers by priority
    // 6a. Keyword trigger flows
    const kwFlow = flows.find(
      (f) =>
        f.trigger === 'keyword' &&
        f.keywords.some((kw) => {
          const nk = normalizeText(kw);
          return nk && normText.includes(nk);
        }),
    );

    // 6b. First message trigger flow (if no session OR 1 customer message)
    const firstMsgFlow = !kwFlow
      ? flows.find((f) => f.trigger === 'first_message')
      : undefined;

    // 6c. Fallback trigger flow
    const fallbackFlow = flows.find((f) => f.trigger === 'fallback');

    const chosenFlow = kwFlow ?? (!session ? firstMsgFlow : undefined) ?? firstMsgFlow ?? fallbackFlow;
    if (chosenFlow) {
      const startNode =
        chosenFlow.nodes.find((n) => n.type === 'start') ??
        chosenFlow.nodes.find((n) => n.type === 'fallback') ??
        chosenFlow.nodes[0];
      if (startNode) {
        const nextState: SessionState = {
          flowId: chosenFlow.id,
          waitingNodeId: null,
          variables: { ...baseVars, ...(session?.variables ?? {}) },
          retries: 0,
          updatedAt: Date.now(),
        };
        sessions.set(input.conversationId, nextState);
        await runNode(chosenFlow, startNode.id, nextState);
        return;
      }
    }

    // 7. Last resort: knowledge base rules
    const kbReply = matchKnowledgeRule(input.text, rules, trainingPairs);
    if (kbReply) {
      await emitBotReply({
        conversationId: input.conversationId,
        tenantId: input.tenantId,
        contactPhone: input.contactPhone,
        octuviaConversationId: input.octuviaConversationId,
        botName,
        body: kbReply,
      });
    }
  } catch (err) {
    console.error('[botEngine] Error processing inbound message:', err);
  }
}
