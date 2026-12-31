import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Bot,
  Check,
  ChevronDown,
  CornerUpLeft,
  ExternalLink,
  List,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { ServiceItem } from '@fastline/shared';
import { apiFetch } from '../../lib/api.js';
import type {
  AutomationBotConfig,
  FlowButtonOption,
  FlowDefinition,
  FlowNodeItem,
  TrainerPairItem,
} from '../../lib/automationTypes.js';
import { AgenticComposer, AgenticThinkingLoader } from '../boardui/BoardAgenticUI.js';

interface SimMsg {
  id: string;
  role: 'user' | 'bot';
  text: string;
  source?: string;
  /** Customer query that triggered this bot message (used by "Corregir") */
  triggerQuery?: string;
  interactiveReplyLabel?: string;
  interactive?: {
    type: 'buttons' | 'list' | 'cta_url' | 'template';
    nodeId?: string;
    footer?: string;
    buttons?: FlowButtonOption[];
    listButtonText?: string;
    listOptions?: FlowButtonOption[];
    cta?: { label: string; url: string };
    templateName?: string;
  };
}

function normalizeText(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function formatMoney(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat('es-PE', {
      style: 'currency',
      currency: currency || 'PEN',
      minimumFractionDigits: 2,
    }).format(cents / 100);
  } catch {
    return `${currency} ${(cents / 100).toFixed(2)}`;
  }
}

function interpolateVars(text: string, vars: Record<string, string>): string {
  return text.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key: string) => vars[key] ?? '');
}

interface BotTrainerTabProps {
  config: AutomationBotConfig;
  services: ServiceItem[];
  onTrainingPairsChange: (pairs: TrainerPairItem[]) => void;
}

export function BotTrainerTab({ config, services, onTrainingPairsChange }: BotTrainerTabProps) {
  const [simMessages, setSimMessages] = useState<SimMsg[]>([
    {
      id: 'init',
      role: 'bot',
      text: config.welcomeMessage,
      source: 'Mensaje de bienvenida',
    },
  ]);
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const [aiStatus, setAiStatus] = useState<{ enabled: boolean; model?: string }>({ enabled: false });
  const [waitingNode, setWaitingNode] = useState<{ flowId: string; nodeId: string } | null>(null);
  const [expandedListMsgId, setExpandedListMsgId] = useState<string | null>(null);

  // Right-side training & correction state
  const [newQ, setNewQ] = useState('');
  const [newA, setNewA] = useState('');
  const [editingPairId, setEditingPairId] = useState<string | null>(null);
  const [correctingFrom, setCorrectingFrom] = useState<{ query: string; oldReply: string } | null>(
    null,
  );

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const answerInputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    void apiFetch<{ enabled: boolean; model?: string }>('/admin/api/v1/messages/ai/status').then(
      (res) => {
        if (res.ok) setAiStatus({ enabled: Boolean(res.data.enabled), model: res.data.model });
      },
    );
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [simMessages, thinking]);

  const publishedFlows = useMemo<FlowDefinition[]>(() => {
    if (Array.isArray(config.flowDefinitions) && config.flowDefinitions.length > 0) {
      return config.flowDefinitions
        .filter((f) => f.published !== false)
        .sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99));
    }
    if (Array.isArray(config.flows) && config.flows.length > 0) {
      return [
        {
          id: 'legacy-main',
          name: 'Flujo principal',
          channel: 'all',
          trigger: 'first_message',
          keywords: [],
          priority: 1,
          published: true,
          nodes: config.flows,
        },
      ];
    }
    return [];
  }, [config.flowDefinitions, config.flows]);

  const baseVars = useMemo<Record<string, string>>(() => {
    const activeServices = services.filter((s) => !config.disabledServiceIds.includes(s.id));
    const cheapest = [...activeServices].sort((a, b) => a.priceCents - b.priceCents)[0];
    return {
      nombre: 'Cliente Demo',
      telefono: '+51999888777',
      empresa: 'FASTLINE',
      plan: cheapest?.name || 'Fibra Óptica',
      precio: cheapest ? formatMoney(cheapest.priceCents, cheapest.currency) : 'S/ 69.90',
    };
  }, [services, config.disabledServiceIds]);

  function runFlowFromNode(
    flow: FlowDefinition,
    startNodeId: string,
    triggerQuery: string,
  ): { messages: SimMsg[]; nextWaiting: { flowId: string; nodeId: string } | null } {
    const byId = new Map<string, FlowNodeItem>(flow.nodes.map((n) => [n.id, n]));
    const out: SimMsg[] = [];
    let currentId: string | null = startNodeId;
    let nextWaiting: { flowId: string; nodeId: string } | null = null;
    let guard = 0;

    while (currentId && guard < 8) {
      guard += 1;
      const node = byId.get(currentId);
      if (!node) break;
      const bodyText = interpolateVars(node.body || '', baseVars).trim();

      if (node.type === 'buttons' || node.type === 'list') {
        out.push({
          id: `b-${Date.now()}-${guard}`,
          role: 'bot',
          text: bodyText || 'Elige una opción:',
          source: `Flujo · ${node.title}`,
          triggerQuery,
          interactive:
            node.type === 'buttons'
              ? {
                  type: 'buttons',
                  nodeId: node.id,
                  footer: config.botName,
                  buttons: node.options,
                }
              : {
                  type: 'list',
                  nodeId: node.id,
                  footer: config.botName,
                  listButtonText: 'Ver opciones',
                  listOptions: node.options,
                },
        });
        nextWaiting = { flowId: flow.id, nodeId: node.id };
        break;
      }

      if (node.type === 'cta') {
        out.push({
          id: `b-${Date.now()}-${guard}`,
          role: 'bot',
          text: bodyText || 'Toca el enlace para continuar:',
          source: `Flujo · ${node.title}`,
          triggerQuery,
          interactive:
            node.ctaUrl && node.ctaUrl.startsWith('http')
              ? {
                  type: 'cta_url',
                  footer: config.botName,
                  cta: { label: node.ctaLabel || 'Abrir enlace', url: node.ctaUrl },
                }
              : undefined,
        });
        currentId = node.nextNodeId || null;
        continue;
      }

      if (node.type === 'template') {
        out.push({
          id: `b-${Date.now()}-${guard}`,
          role: 'bot',
          text: bodyText || `[Plantilla: ${node.templateName || 'sin nombre'}]`,
          source: `Flujo · Plantilla`,
          triggerQuery,
          interactive: {
            type: 'template',
            templateName: node.templateName || 'plantilla',
          },
        });
        currentId = node.nextNodeId || null;
        continue;
      }

      if (node.type === 'input') {
        out.push({
          id: `b-${Date.now()}-${guard}`,
          role: 'bot',
          text: bodyText || 'Por favor, envíanos el dato solicitado:',
          source: `Flujo · Captura (${node.variableName || 'dato'})`,
          triggerQuery,
        });
        nextWaiting = { flowId: flow.id, nodeId: node.id };
        break;
      }

      if (node.type === 'handoff') {
        out.push({
          id: `b-${Date.now()}-${guard}`,
          role: 'bot',
          text: bodyText || `Te derivamos con un asesor de ${node.handoffDepartment || 'Soporte'}.`,
          source: `Derivación → ${node.handoffDepartment || 'Soporte'}`,
          triggerQuery,
        });
        nextWaiting = null;
        break;
      }

      // start, message, keyword, fallback, delay
      const isRouterKeyword = node.type === 'keyword' && Boolean(node.nextNodeId);
      if (bodyText && !isRouterKeyword) {
        out.push({
          id: `b-${Date.now()}-${guard}`,
          role: 'bot',
          text: bodyText,
          source: `Flujo · ${node.title}`,
          triggerQuery,
        });
      }
      currentId = node.nextNodeId || null;
    }

    return { messages: out, nextWaiting };
  }

  function computeKnowledgeReply(query: string): { text: string; source: string } | null {
    const q = normalizeText(query);

    // 1. Trained Q&A pairs (highest priority so corrections take effect immediately!)
    for (const pair of config.trainingPairs) {
      const pq = normalizeText(pair.question).replace(/[¿?¡!]/g, '');
      if (!pq) continue;
      const words = pq.split(/\s+/).filter((w) => w.length > 3);
      if (q === pq || q.includes(pq) || (words.length > 0 && words.every((w) => q.includes(w)))) {
        return { text: pair.answer, source: 'Entrenamiento Q&A' };
      }
    }

    // 2. Partial match on training pairs
    for (const pair of config.trainingPairs) {
      const pq = normalizeText(pair.question).replace(/[¿?¡!]/g, '');
      const words = pq.split(/\s+/).filter((w) => w.length > 3);
      if (words.some((w) => q.includes(w))) {
        return { text: pair.answer, source: 'Entrenamiento Q&A' };
      }
    }

    // 3. Live Services knowledge base
    const activeServices = services.filter((s) => !config.disabledServiceIds.includes(s.id));
    if (
      activeServices.length > 0 &&
      (q.includes('plan') || q.includes('precio') || q.includes('velocidad') || q.includes('mega'))
    ) {
      const list = activeServices
        .slice(0, 4)
        .map(
          (s) =>
            `• ${s.name}: ${formatMoney(s.priceCents, s.currency)}${s.downloadMbps ? ` (${s.downloadMbps} Mbps)` : ''}`,
        )
        .join('\n');
      return {
        text: `Estos son nuestros planes disponibles:\n${list}\n¿Deseas programar tu instalación?`,
        source: 'Base de conocimiento · Servicios',
      };
    }

    // 4. Keyword rules
    for (const rule of config.rules) {
      if (!rule.enabled) continue;
      const keywords = rule.keyword
        .split(',')
        .map((k) => normalizeText(k))
        .filter(Boolean);
      if (keywords.some((kw) => q.includes(kw))) {
        return { text: rule.response, source: `Regla: ${rule.keyword}` };
      }
    }

    return null;
  }

  async function processSimulatorInput(
    text: string,
    interactivePick?: { option: FlowButtonOption; fromType: 'buttons' | 'list' },
  ) {
    if (!text.trim() || thinking) return;
    const cleanText = text.trim();
    const norm = normalizeText(cleanText);

    setSimMessages((prev) => [
      ...prev,
      {
        id: `u-${Date.now()}`,
        role: 'user',
        text: cleanText,
        interactiveReplyLabel: interactivePick
          ? interactivePick.fromType === 'list'
            ? 'Seleccionó una opción'
            : 'Seleccionó un botón'
          : undefined,
      },
    ]);

    // 1. If user tapped a button or list row directly, follow its nextNodeId
    if (interactivePick) {
      setExpandedListMsgId(null);
      if (interactivePick.option.nextNodeId) {
        for (const flow of publishedFlows) {
          if (flow.nodes.some((n) => n.id === interactivePick.option.nextNodeId)) {
            const { messages: flowMsgs, nextWaiting } = runFlowFromNode(
              flow,
              interactivePick.option.nextNodeId,
              cleanText,
            );
            setWaitingNode(nextWaiting);
            if (flowMsgs.length > 0) {
              setSimMessages((prev) => [...prev, ...flowMsgs]);
              return;
            }
          }
        }
      }
      setSimMessages((prev) => [
        ...prev,
        {
          id: `b-${Date.now() + 1}`,
          role: 'bot',
          text: `Recibimos tu selección: "${interactivePick.option.label}". (Esta opción aún no tiene un bloque conectado en el flujo).`,
          source: 'Flujo · Sin destino conectado',
          triggerQuery: cleanText,
        },
      ]);
      return;
    }

    // 2. Check trained Q&A pairs first so newly trained corrections respond right away
    const exactTrained = config.trainingPairs.find((p) => {
      const pq = normalizeText(p.question).replace(/[¿?¡!]/g, '');
      return pq && (norm === pq || norm.includes(pq));
    });
    if (exactTrained) {
      setSimMessages((prev) => [
        ...prev,
        {
          id: `b-${Date.now() + 1}`,
          role: 'bot',
          text: exactTrained.answer,
          source: 'Entrenamiento Q&A',
          triggerQuery: cleanText,
        },
      ]);
      return;
    }

    // 3. Continue waiting flow node (buttons / list / input)
    if (waitingNode) {
      const flow = publishedFlows.find((f) => f.id === waitingNode.flowId);
      const node = flow?.nodes.find((n) => n.id === waitingNode.nodeId);
      if (flow && node) {
        if (node.type === 'buttons' || node.type === 'list') {
          const picked = node.options.find((o) => {
            const nl = normalizeText(o.label);
            return nl && (norm === nl || norm.includes(nl) || nl.includes(norm));
          });
          if (picked?.nextNodeId) {
            const { messages: flowMsgs, nextWaiting } = runFlowFromNode(
              flow,
              picked.nextNodeId,
              cleanText,
            );
            setWaitingNode(nextWaiting);
            if (flowMsgs.length > 0) {
              setSimMessages((prev) => [...prev, ...flowMsgs]);
              return;
            }
          }
        } else if (node.type === 'input' && node.nextNodeId) {
          const { messages: flowMsgs, nextWaiting } = runFlowFromNode(
            flow,
            node.nextNodeId,
            cleanText,
          );
          setWaitingNode(nextWaiting);
          if (flowMsgs.length > 0) {
            setSimMessages((prev) => [...prev, ...flowMsgs]);
            return;
          }
        }
      }
    }

    // 4. Match published flow triggers (keyword or first_message greeting)
    if (publishedFlows.length > 0) {
      const kwFlow = publishedFlows.find(
        (f) =>
          f.trigger === 'keyword' &&
          f.keywords.some((kw) => {
            const nk = normalizeText(kw);
            return nk && norm.includes(nk);
          }),
      );
      const isGreeting = /^(hola|buenas|buenos dias|buenas tardes|buenas noches|hey|menu|inicio|hi)\b/.test(
        norm,
      );
      const firstFlow =
        !kwFlow && (isGreeting || !waitingNode)
          ? publishedFlows.find((f) => f.trigger === 'first_message')
          : undefined;
      const chosen = kwFlow ?? (isGreeting ? firstFlow : undefined);
      if (chosen) {
        const startNode =
          chosen.nodes.find((n) => n.type === 'start') ?? chosen.nodes[0];
        if (startNode) {
          const { messages: flowMsgs, nextWaiting } = runFlowFromNode(
            chosen,
            startNode.id,
            cleanText,
          );
          setWaitingNode(nextWaiting);
          if (flowMsgs.length > 0) {
            setSimMessages((prev) => [...prev, ...flowMsgs]);
            return;
          }
        }
      }
    }

    // 5. Try live Gemini AI if enabled
    if (aiStatus.enabled) {
      setThinking(true);
      try {
        const res = await apiFetch<{ reply: string; model: string }>(
          '/admin/api/v1/messages/ai/suggest',
          {
            method: 'POST',
            body: JSON.stringify({ customerMessage: cleanText }),
          },
        );
        if (res.ok) {
          setSimMessages((prev) => [
            ...prev,
            {
              id: `b-${Date.now() + 1}`,
              role: 'bot',
              text: res.data.reply,
              source: `Gemini AI (${res.data.model})`,
              triggerQuery: cleanText,
            },
          ]);
          return;
        }
        const kb = computeKnowledgeReply(cleanText) ?? {
          text: config.fallbackMessage,
          source: 'Mensaje de respaldo',
        };
        setSimMessages((prev) => [
          ...prev,
          {
            id: `b-${Date.now() + 1}`,
            role: 'bot',
            text: kb.text,
            source: `${kb.source} · Gemini: ${res.error.message}`,
            triggerQuery: cleanText,
          },
        ]);
        return;
      } finally {
        setThinking(false);
      }
    }

    // 6. Local knowledge base / fallback
    const kb = computeKnowledgeReply(cleanText) ?? {
      text: config.fallbackMessage,
      source: 'Mensaje de respaldo',
    };
    setSimMessages((prev) => [
      ...prev,
      {
        id: `b-${Date.now() + 1}`,
        role: 'bot',
        text: kb.text,
        source: kb.source,
        triggerQuery: cleanText,
      },
    ]);
  }

  async function handleSimSend() {
    if (!input.trim() || thinking) return;
    const text = input.trim();
    setInput('');
    await processSimulatorInput(text);
  }

  function startCorrectMessage(msg: SimMsg) {
    const query = msg.triggerQuery?.trim() || 'Consulta del cliente';
    const existing = config.trainingPairs.find(
      (p) => normalizeText(p.question) === normalizeText(query),
    );
    setCorrectingFrom({ query, oldReply: msg.text });
    setEditingPairId(existing ? existing.id : null);
    setNewQ(existing ? existing.question : query);
    setNewA(existing ? existing.answer : msg.text);
    setTimeout(() => answerInputRef.current?.focus(), 40);
  }

  function startEditPair(pair: TrainerPairItem) {
    setCorrectingFrom(null);
    setEditingPairId(pair.id);
    setNewQ(pair.question);
    setNewA(pair.answer);
    setTimeout(() => answerInputRef.current?.focus(), 40);
  }

  function cancelEditing() {
    setEditingPairId(null);
    setCorrectingFrom(null);
    setNewQ('');
    setNewA('');
  }

  function handleSavePair(e: FormEvent) {
    e.preventDefault();
    if (!newQ.trim() || !newA.trim()) return;
    if (editingPairId) {
      onTrainingPairsChange(
        config.trainingPairs.map((p) =>
          p.id === editingPairId ? { ...p, question: newQ.trim(), answer: newA.trim() } : p,
        ),
      );
    } else {
      onTrainingPairsChange([
        { id: `tr-${Date.now()}`, question: newQ.trim(), answer: newA.trim() },
        ...config.trainingPairs,
      ]);
    }
    cancelEditing();
  }

  function handleResetSimulator() {
    setWaitingNode(null);
    setExpandedListMsgId(null);
    setSimMessages([
      {
        id: `init-${Date.now()}`,
        role: 'bot',
        text: config.welcomeMessage,
        source: 'Mensaje de bienvenida',
      },
    ]);
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left: Live Interactive Bot Simulator */}
      <div
        className="lg:col-span-6 rounded-3xl border overflow-hidden flex flex-col h-[580px] min-w-0"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
          boxShadow: 'var(--md3-elevation-1)',
        }}
      >
        <div
          className="px-4 py-3 border-b flex items-center justify-between gap-2 shrink-0"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-8 h-8 rounded-full flex items-center justify-center shrink-0"
              style={{
                backgroundColor: 'var(--md3-accent-container)',
                color: 'var(--brand-accent)',
              }}
            >
              <Bot className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="text-xs font-semibold truncate flex items-center gap-1.5">
                <span>Simulador · {config.botName}</span>
                {aiStatus.enabled && (
                  <span
                    className="px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold"
                    style={{
                      backgroundColor: 'color-mix(in srgb, #7C3AED 14%, transparent)',
                      color: '#7C3AED',
                    }}
                  >
                    Gemini AI
                  </span>
                )}
              </div>
              <div className="text-[10.5px] truncate" style={{ color: 'var(--text-muted)' }}>
                {aiStatus.enabled
                  ? `Flujos interactivos + ${aiStatus.model ?? 'Gemini'}`
                  : 'Flujos interactivos y entrenamiento local'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleResetSimulator}
            className="h-8 px-3 rounded-full border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer shrink-0 transition-transform active:scale-[0.98]"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
          >
            <RotateCcw className="w-3 h-3" />
            Reiniciar
          </button>
        </div>

        <div
          className="flex-1 overflow-y-auto p-4 space-y-3"
          style={{ backgroundColor: 'var(--bg-canvas)' }}
        >
          {simMessages.map((m) => {
            const isListOpen = expandedListMsgId === m.id;
            return (
              <div
                key={m.id}
                className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[88%] rounded-[20px] px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                    m.role === 'user' ? 'rounded-br-[6px]' : 'rounded-bl-[6px] border'
                  }`}
                  style={
                    m.role === 'user'
                      ? {
                          backgroundColor: 'var(--brand-primary)',
                          color: 'var(--brand-primary-foreground)',
                        }
                      : {
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)',
                          boxShadow: 'var(--md3-elevation-1)',
                        }
                  }
                >
                  {m.interactiveReplyLabel && (
                    <div className="inline-flex items-center gap-1 text-[10px] opacity-80 mb-1">
                      <Sparkles className="w-2.5 h-2.5" />
                      <span>{m.interactiveReplyLabel}</span>
                    </div>
                  )}
                  <div>{m.text}</div>
                  {m.interactive?.footer && (
                    <div
                      className="text-[10px] mt-1.5 opacity-65"
                      style={m.role === 'bot' ? { color: 'var(--text-muted)' } : undefined}
                    >
                      {m.interactive.footer}
                    </div>
                  )}
                </div>

                {/* Interactive Buttons (clickable in simulator!) */}
                {m.interactive?.type === 'buttons' &&
                  m.interactive.buttons &&
                  m.interactive.buttons.length > 0 && (
                    <div className="w-full max-w-[88%] mt-1.5 flex flex-col gap-1.5">
                      {m.interactive.buttons.map((btn, idx) => (
                        <button
                          key={btn.id || idx}
                          type="button"
                          disabled={thinking}
                          onClick={() =>
                            void processSimulatorInput(btn.label, {
                              option: btn,
                              fromType: 'buttons',
                            })
                          }
                          className="w-full rounded-2xl border px-3.5 py-2 text-xs font-semibold flex items-center justify-center gap-2 shadow-sm cursor-pointer transition-all hover:border-[var(--brand-accent)] active:scale-[0.98]"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            borderColor:
                              'color-mix(in srgb, var(--brand-accent) 28%, var(--border-subtle))',
                            color: 'var(--brand-accent)',
                            boxShadow: 'var(--md3-elevation-1)',
                          }}
                        >
                          <CornerUpLeft className="w-3.5 h-3.5 shrink-0 opacity-85" />
                          <span className="truncate">{btn.label}</span>
                        </button>
                      ))}
                    </div>
                  )}

                {/* Interactive List (expandable & clickable in simulator!) */}
                {m.interactive?.type === 'list' &&
                  m.interactive.listOptions &&
                  m.interactive.listOptions.length > 0 && (
                    <div className="w-full max-w-[88%] mt-1.5 space-y-1.5">
                      <button
                        type="button"
                        onClick={() => setExpandedListMsgId(isListOpen ? null : m.id)}
                        className="w-full rounded-2xl border px-3.5 py-2 text-xs font-semibold flex items-center justify-center gap-2 shadow-sm cursor-pointer transition-colors hover:border-[var(--brand-accent)]"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor:
                            'color-mix(in srgb, var(--brand-accent) 28%, var(--border-subtle))',
                          color: 'var(--brand-accent)',
                          boxShadow: 'var(--md3-elevation-1)',
                        }}
                      >
                        <List className="w-3.5 h-3.5 shrink-0" />
                        <span>{m.interactive.listButtonText || 'Ver opciones'}</span>
                        <ChevronDown
                          className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                            isListOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                      {isListOpen && (
                        <div
                          className="w-full rounded-2xl border divide-y overflow-hidden shadow-sm"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            borderColor: 'var(--border-subtle)',
                          }}
                        >
                          {m.interactive.listOptions.map((opt, idx) => (
                            <button
                              key={opt.id || idx}
                              type="button"
                              disabled={thinking}
                              onClick={() =>
                                void processSimulatorInput(opt.label, {
                                  option: opt,
                                  fromType: 'list',
                                })
                              }
                              className="w-full px-3.5 py-2 text-left hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer flex items-center justify-between gap-2"
                              style={{ borderColor: 'var(--border-subtle)' }}
                            >
                              <span
                                className="text-xs font-semibold truncate"
                                style={{ color: 'var(--text-primary)' }}
                              >
                                {opt.label}
                              </span>
                              <CornerUpLeft
                                className="w-3 h-3 shrink-0 opacity-60"
                                style={{ color: 'var(--brand-accent)' }}
                              />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                {/* CTA URL */}
                {m.interactive?.type === 'cta_url' && m.interactive.cta && (
                  <a
                    href={m.interactive.cta.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full max-w-[88%] mt-1.5 rounded-2xl border px-3.5 py-2 text-xs font-semibold flex items-center justify-center gap-2 shadow-sm transition-colors hover:border-[var(--brand-accent)]"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor:
                        'color-mix(in srgb, var(--brand-accent) 28%, var(--border-subtle))',
                      color: 'var(--brand-accent)',
                    }}
                  >
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{m.interactive.cta.label}</span>
                  </a>
                )}

                {/* Source + Quick "Corregir" action */}
                {m.role === 'bot' && (
                  <div className="mt-1 px-1 flex items-center flex-wrap gap-2">
                    {m.source && (
                      <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                        Fuente: {m.source}
                      </span>
                    )}
                    {m.triggerQuery && (
                      <button
                        type="button"
                        onClick={() => startCorrectMessage(m)}
                        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold border cursor-pointer transition-colors hover:border-[var(--brand-accent)]"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'var(--bg-surface)',
                          color: 'var(--brand-accent)',
                        }}
                      >
                        <Pencil className="w-2.5 h-2.5" />
                        Corregir
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          {thinking ? (
            <div className="flex items-start">
              <AgenticThinkingLoader
                label={
                  aiStatus.enabled
                    ? `Consultando ${aiStatus.model ?? 'Gemini'} y base de conocimiento…`
                    : 'Evaluando flujos y base de conocimiento…'
                }
              />
            </div>
          ) : null}
          <div ref={chatEndRef} />
        </div>

        <div
          className="p-2.5 border-t shrink-0"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-subtle)' }}
        >
          <AgenticComposer
            value={input}
            onChange={setInput}
            onSubmit={() => void handleSimSend()}
            disabled={thinking}
            placeholder="Escribe 'hola' o cualquier duda para probar flujos e IA..."
            hint={
              thinking
                ? 'Generando respuesta…'
                : 'Enter para probar · toca los botones o listas del bot'
            }
          />
        </div>
      </div>

      {/* Right: Training & Correction Card */}
      <div
        className="lg:col-span-6 rounded-3xl border p-5 sm:p-6 space-y-4 min-w-0"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
          boxShadow: 'var(--md3-elevation-1)',
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="w-4 h-4 shrink-0" style={{ color: 'var(--brand-accent)' }} />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold truncate">
                {correctingFrom
                  ? 'Corregir respuesta del simulador'
                  : editingPairId
                    ? 'Editar entrenamiento'
                    : 'Entrenar y corregir respuestas'}
              </h2>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Toca «Corregir» en cualquier burbuja del simulador o agrega nuevas respuestas.
              </p>
            </div>
          </div>
          <span
            className="px-2.5 py-1 rounded-full text-[10.5px] font-semibold tabular-nums shrink-0"
            style={{
              backgroundColor: 'var(--md3-accent-container)',
              color: 'var(--brand-accent)',
            }}
          >
            {config.trainingPairs.length} entrenadas
          </span>
        </div>

        {correctingFrom && (
          <div
            className="rounded-2xl border px-3.5 py-2.5 text-[11px] space-y-1"
            style={{
              borderColor: 'color-mix(in srgb, var(--brand-accent) 32%, transparent)',
              backgroundColor: 'var(--md3-accent-container)',
              color: 'var(--text-primary)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold" style={{ color: 'var(--brand-accent)' }}>
                Corrigiendo respuesta para: “{correctingFrom.query}”
              </span>
              <button
                type="button"
                onClick={cancelEditing}
                className="w-5 h-5 rounded-full inline-flex items-center justify-center cursor-pointer hover:bg-black/10"
                aria-label="Cancelar corrección"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
            <p className="line-clamp-2 opacity-80">Respuesta actual: {correctingFrom.oldReply}</p>
          </div>
        )}

        <form
          autoComplete="off"
          onSubmit={handleSavePair}
          className="rounded-2xl border p-3.5 space-y-2.5"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
        >
          <input
            type="text"
            required
            value={newQ}
            onChange={(e) => setNewQ(e.target.value)}
            placeholder="Pregunta del cliente (ej. ¿Aceptan Yape?)"
            className="w-full min-w-0 h-9 rounded-full border px-3.5 text-xs outline-none"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          />
          <textarea
            ref={answerInputRef}
            rows={3}
            required
            value={newA}
            onChange={(e) => setNewA(e.target.value)}
            placeholder="Respuesta ideal que debe dar el bot..."
            className="w-full min-w-0 rounded-2xl border px-3.5 py-2 text-xs outline-none resize-y"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          />
          <div className="flex items-center justify-end gap-2">
            {(editingPairId || correctingFrom) && (
              <button
                type="button"
                onClick={cancelEditing}
                className="h-8 px-3.5 rounded-full border text-xs font-medium cursor-pointer"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                Cancelar
              </button>
            )}
            <button
              type="submit"
              className="h-8 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-transform active:scale-[0.98]"
              style={{
                backgroundColor: 'var(--brand-primary)',
                color: 'var(--brand-primary-foreground)',
              }}
            >
              {editingPairId || correctingFrom ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  Guardar corrección
                </>
              ) : (
                <>
                  <Plus className="w-3.5 h-3.5" />
                  Entrenar
                </>
              )}
            </button>
          </div>
        </form>

        <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
          {config.trainingPairs.map((pair) => {
            const isEditingThis = editingPairId === pair.id;
            return (
              <div
                key={pair.id}
                className="rounded-2xl border p-3.5 flex items-start justify-between gap-2.5 transition-colors"
                style={{
                  borderColor: isEditingThis ? 'var(--brand-accent)' : 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                }}
              >
                <div className="min-w-0 space-y-1 flex-1">
                  <div className="text-xs font-semibold">{pair.question}</div>
                  <p className="text-[11px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                    {pair.answer}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    title="Editar o corregir"
                    onClick={() => startEditPair(pair)}
                    className="w-7 h-7 rounded-full border inline-flex items-center justify-center cursor-pointer hover:border-[var(--brand-accent)]"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--brand-accent)',
                    }}
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    title="Eliminar"
                    onClick={() => {
                      if (editingPairId === pair.id) cancelEditing();
                      onTrainingPairsChange(config.trainingPairs.filter((p) => p.id !== pair.id));
                    }}
                    className="w-7 h-7 rounded-full border inline-flex items-center justify-center cursor-pointer"
                    style={{
                      borderColor: 'color-mix(in srgb, var(--brand-danger) 25%, transparent)',
                      color: 'var(--brand-danger)',
                    }}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
