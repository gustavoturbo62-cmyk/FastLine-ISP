import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Clock,
  ExternalLink,
  Headphones,
  MapPin,
  Paperclip,
  RotateCcw,
  Send,
  Webhook,
  X,
} from 'lucide-react';
import type { BotRuleItem, FlowNodeItem, TrainerPairItem } from '../../lib/automationTypes.js';
import { NODE_META } from './flowUtils.js';

interface SimMessage {
  id: string;
  sender: 'bot' | 'user' | 'system';
  text: string;
  node?: FlowNodeItem;
  options?: { id: string; label: string; nextNodeId: string }[];
  ctaLabel?: string;
  ctaUrl?: string;
}

interface FlowSimulatorPanelProps {
  open: boolean;
  onClose: () => void;
  nodes: FlowNodeItem[];
  rules?: BotRuleItem[];
  trainingPairs?: TrainerPairItem[];
  onActiveNodeChange?: (nodeId: string | null) => void;
}

function interpolate(text: string, vars: Record<string, string>): string {
  return text.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key: string) => {
    return vars[key] ?? `{{${key}}}`;
  });
}

function matchKnowledge(
  query: string,
  rules: BotRuleItem[],
  trainingPairs: TrainerPairItem[],
): string {
  const q = query.toLowerCase();
  for (const r of rules) {
    if (!r.enabled) continue;
    const keywords = r.keyword
      .toLowerCase()
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean);
    if (keywords.some((k) => q.includes(k))) {
      return r.response;
    }
  }
  for (const p of trainingPairs) {
    const words = p.question
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length > 3);
    if (words.some((w) => q.includes(w))) {
      return p.answer;
    }
  }
  return 'Según nuestra base de conocimiento, un asesor te confirmará ese detalle en breve.';
}

export function FlowSimulatorPanel({
  open,
  onClose,
  nodes,
  rules = [],
  trainingPairs = [],
  onActiveNodeChange,
}: FlowSimulatorPanelProps) {
  const [messages, setMessages] = useState<SimMessage[]>([]);
  const [currentNodeId, setCurrentNodeId] = useState<string | null>(null);
  const [inputText, setInputText] = useState('');
  const [vars, setVars] = useState<Record<string, string>>({
    nombre: 'Carlos',
    precio: 'S/ 69.90',
    plan: 'Fibra 200 Mbps',
    telefono: '+51 999 888 777',
    empresa: 'FASTLINE',
    deuda: 'S/ 69.90',
  });
  const [botPaused, setBotPaused] = useState(false);

  const endRef = useRef<HTMLDivElement | null>(null);
  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const currentNode = currentNodeId ? byId.get(currentNodeId) ?? null : null;

  function pushNode(nodeId: string, currentVars: Record<string, string>, depth = 0) {
    if (depth > 8) return;
    const node = byId.get(nodeId);
    if (!node) {
      setMessages((m) => [
        ...m,
        { id: `sys-${Date.now()}-${depth}`, sender: 'system', text: 'Fin del flujo (sin destino).' },
      ]);
      setCurrentNodeId(null);
      onActiveNodeChange?.(null);
      return;
    }

    setCurrentNodeId(node.id);
    onActiveNodeChange?.(node.id);

    const renderedBody = interpolate(node.body, currentVars);

    if (node.type === 'handoff') {
      setMessages((m) => [
        ...m,
        {
          id: `b-${Date.now()}-${depth}`,
          sender: 'bot',
          text: renderedBody,
          node,
        },
        {
          id: `sys-${Date.now()}-${depth}`,
          sender: 'system',
          text: `Derivado a ${node.handoffDepartment || 'Soporte'}${node.handoffTag ? ` · #${node.handoffTag}` : ''}${node.pauseBot !== false ? ' (bot pausado)' : ''}`,
        },
      ]);
      if (node.pauseBot !== false) setBotPaused(true);
      return;
    }

    if (node.type === 'webhook') {
      const saveKey = node.webhookSaveAs?.trim() || 'respuesta_api';
      const nextVars = { ...currentVars, [saveKey]: 'ACTIVO (sin deuda)' };
      setVars(nextVars);
      setMessages((m) => [
        ...m,
        {
          id: `sys-${Date.now()}-${depth}`,
          sender: 'system',
          text: `${node.webhookMethod || 'GET'} ${interpolate(node.webhookUrl || 'https://api/...', currentVars)} → 200 OK (${saveKey})`,
        },
      ]);
      if (node.nextNodeId) {
        pushNode(node.nextNodeId, nextVars, depth + 1);
      }
      return;
    }

    if (node.type === 'condition') {
      setMessages((m) => [
        ...m,
        {
          id: `b-${Date.now()}-${depth}`,
          sender: 'bot',
          text: renderedBody,
          node,
          options: node.options,
        },
      ]);
      return;
    }

    if (node.type === 'delay') {
      setMessages((m) => [
        ...m,
        {
          id: `b-${Date.now()}-${depth}`,
          sender: 'system',
          text: `Espera configurada: ${node.delayValue ?? 15} ${node.delayUnit ?? 'minutos'}. Elige qué simular:`,
          node,
          options: node.options,
        },
      ]);
      return;
    }

    if (node.type === 'ai') {
      setMessages((m) => [
        ...m,
        {
          id: `b-${Date.now()}-${depth}`,
          sender: 'bot',
          text: renderedBody,
          node,
        },
      ]);
      return;
    }

    setMessages((m) => [
      ...m,
      {
        id: `b-${Date.now()}-${depth}`,
        sender: 'bot',
        text: renderedBody,
        node,
        options: node.options.length > 0 ? node.options : undefined,
        ctaLabel: node.type === 'cta' ? node.ctaLabel || 'Abrir enlace' : undefined,
        ctaUrl: node.type === 'cta' ? node.ctaUrl : undefined,
      },
    ]);

    // Auto-advance for non-blocking nodes that have nextNodeId
    if (
      (node.type === 'start' ||
        node.type === 'keyword' ||
        node.type === 'message' ||
        node.type === 'template') &&
      node.nextNodeId
    ) {
      pushNode(node.nextNodeId, currentVars, depth + 1);
    }
  }

  function resetSim() {
    const startVars: Record<string, string> = {
      nombre: 'Carlos',
      precio: 'S/ 69.90',
      plan: 'Fibra 200 Mbps',
      telefono: '+51 999 888 777',
      empresa: 'FASTLINE',
      deuda: 'S/ 69.90',
    };
    setVars(startVars);
    setBotPaused(false);
    setMessages([]);
    const startNode = nodes.find((n) => n.type === 'start') ?? nodes[0];
    if (!startNode) {
      setCurrentNodeId(null);
      onActiveNodeChange?.(null);
      return;
    }
    pushNode(startNode.id, startVars);
  }

  useEffect(() => {
    if (open) {
      resetSim();
    } else {
      onActiveNodeChange?.(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  function handleOptionClick(opt: { id: string; label: string; nextNodeId: string }) {
    if (botPaused) return;
    setMessages((m) => [...m, { id: `u-${Date.now()}`, sender: 'user', text: opt.label }]);
    if (!opt.nextNodeId) {
      setMessages((m) => [
        ...m,
        {
          id: `sys-${Date.now()}`,
          sender: 'system',
          text: `La opción "${opt.label}" no tiene bloque destino conectado.`,
        },
      ]);
      return;
    }
    pushNode(opt.nextNodeId, vars);
  }

  function handleSendText(customText?: string) {
    const text = (customText ?? inputText).trim();
    if (!text) return;
    setInputText('');
    setMessages((m) => [...m, { id: `u-${Date.now()}`, sender: 'user', text }]);
    if (botPaused) {
      setMessages((m) => [
        ...m,
        { id: `sys-${Date.now()}`, sender: 'system', text: 'Bot pausado: respondería un agente humano.' },
      ]);
      return;
    }

    if (!currentNode) return;

    // Input capture node
    if (currentNode.type === 'input') {
      const key = currentNode.variableName?.trim() || 'respuesta';
      const nextVars = { ...vars, [key]: text };
      setVars(nextVars);
      setMessages((m) => [
        ...m,
        {
          id: `sys-${Date.now()}`,
          sender: 'system',
          text: `Guardado en {{${key}}} = "${text}"`,
        },
      ]);
      if (currentNode.nextNodeId) {
        pushNode(currentNode.nextNodeId, nextVars);
      } else {
        setMessages((m) => [
          ...m,
          { id: `sys2-${Date.now()}`, sender: 'system', text: 'Fin del flujo (sin destino).' },
        ]);
      }
      return;
    }

    // AI / Knowledge base node
    if (currentNode.type === 'ai') {
      const reply = matchKnowledge(text, rules, trainingPairs);
      setMessages((m) => [
        ...m,
        { id: `ai-${Date.now()}`, sender: 'bot', text: reply, node: currentNode },
      ]);
      if (currentNode.nextNodeId) {
        pushNode(currentNode.nextNodeId, vars);
      }
      return;
    }

    // Match option label if user typed a button/list option
    const matchedOpt = currentNode.options.find(
      (o) => o.label.toLowerCase() === text.toLowerCase() || o.label.toLowerCase().includes(text.toLowerCase()),
    );
    if (matchedOpt) {
      handleOptionClick(matchedOpt);
      return;
    }

    // Match keyword node if available
    const normalizedInput = text
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    const matchedKeywordNode = nodes.find(
      (n) =>
        n.type === 'keyword' &&
        (n.keywords ?? []).some((kw) => {
          const normKw = kw
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '');
          return normKw && normalizedInput.includes(normKw);
        }),
    );
    if (matchedKeywordNode) {
      setMessages((m) => [
        ...m,
        {
          id: `sys-${Date.now()}`,
          sender: 'system',
          text: `Coincidencia de palabra clave → ${matchedKeywordNode.title}`,
        },
      ]);
      pushNode(matchedKeywordNode.id, vars);
      return;
    }

    // Fallback node if available
    const fallbackNode = nodes.find((n) => n.type === 'fallback');
    if (fallbackNode) {
      setMessages((m) => [
        ...m,
        {
          id: `sys-${Date.now()}`,
          sender: 'system',
          text: 'Entrada no reconocida → Activando nodo Fallback',
        },
      ]);
      pushNode(fallbackNode.id, vars);
      return;
    }

    setMessages((m) => [
      ...m,
      {
        id: `sys-${Date.now()}`,
        sender: 'system',
        text: 'Entrada fuera de menú. Agrega un nodo "Fallback / No entendí" para manejar texto libre.',
      },
    ]);
  }

  if (!open) return null;

  return (
    <aside
      className="fixed right-4 top-20 bottom-6 z-40 w-[340px] max-w-[calc(100vw-2rem)] rounded-3xl border shadow-2xl flex flex-col overflow-hidden backdrop-blur-md"
      style={{
        borderColor: 'var(--border-subtle)',
        backgroundColor: 'var(--bg-surface)',
      }}
    >
      {/* Header */}
      <div
        className="px-4 py-3 border-b flex items-center justify-between gap-2 shrink-0"
        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
      >
        <div className="min-w-0">
          <div className="text-xs font-bold flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            <span>Simulador de flujo</span>
          </div>
          <div className="text-[10.5px] truncate" style={{ color: 'var(--text-muted)' }}>
            {currentNode ? `Nodo: ${currentNode.title}` : 'Prueba interactiva'}
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={resetSim}
            title="Reiniciar simulación"
            className="w-7 h-7 rounded-full border inline-flex items-center justify-center cursor-pointer hover:bg-[var(--bg-subtle)]"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Cerrar simulador"
            className="w-7 h-7 rounded-full border inline-flex items-center justify-center cursor-pointer hover:bg-[var(--bg-subtle)]"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Live variables strip */}
      <div
        className="px-3 py-1.5 border-b flex items-center gap-1.5 overflow-x-auto text-[10px] shrink-0"
        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-subtle)' }}
      >
        {Object.entries(vars)
          .slice(0, 5)
          .map(([k, v]) => (
            <span
              key={k}
              className="px-2 py-0.5 rounded-full border whitespace-nowrap font-mono"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-muted)',
              }}
            >
              {k}={v}
            </span>
          ))}
      </div>

      {/* Chat Messages */}
      <div
        className="flex-1 overflow-y-auto p-3 space-y-2.5"
        style={{ backgroundColor: 'var(--bg-canvas)' }}
      >
        {messages.map((msg) => {
          if (msg.sender === 'system') {
            return (
              <div key={msg.id} className="text-center space-y-1.5">
                <span
                  className="inline-block px-2.5 py-1 rounded-full text-[10px] font-medium"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    color: 'var(--text-muted)',
                  }}
                >
                  {msg.text}
                </span>
                {msg.options && msg.options.length > 0 && (
                  <div className="flex flex-wrap justify-center gap-1.5">
                    {msg.options.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleOptionClick(opt)}
                        className="px-3 py-1 rounded-full text-[11px] font-semibold border cursor-pointer hover:border-[var(--brand-accent)]"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'var(--bg-surface)',
                          color: 'var(--brand-accent)',
                        }}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          }

          const isUser = msg.sender === 'user';
          const meta = msg.node ? NODE_META[msg.node.type] : null;

          return (
            <div
              key={msg.id}
              className={`flex flex-col ${isUser ? 'items-end' : 'items-start'} gap-1`}
            >
              <div
                className="max-w-[88%] rounded-2xl px-3 py-2 text-xs leading-relaxed shadow-sm border"
                style={{
                  borderColor: isUser ? 'transparent' : 'var(--border-subtle)',
                  backgroundColor: isUser ? 'var(--brand-primary)' : 'var(--bg-surface)',
                  color: isUser ? 'var(--brand-primary-foreground)' : 'var(--text-primary)',
                }}
              >
                {!isUser && meta && (
                  <div
                    className="text-[9.5px] font-semibold mb-0.5 flex items-center gap-1"
                    style={{ color: meta.color }}
                  >
                    {msg.node?.type === 'ai' && <Bot className="w-2.5 h-2.5" />}
                    {msg.node?.type === 'handoff' && <Headphones className="w-2.5 h-2.5" />}
                    {msg.node?.type === 'webhook' && <Webhook className="w-2.5 h-2.5" />}
                    {msg.node?.type === 'delay' && <Clock className="w-2.5 h-2.5" />}
                    <span>{meta.label}</span>
                  </div>
                )}
                <div className="whitespace-pre-wrap">{msg.text}</div>
                {msg.ctaLabel && (
                  <div
                    className="mt-2 rounded-xl border px-2.5 py-1.5 flex items-center justify-center gap-1.5 text-[11px] font-semibold"
                    style={{
                      borderColor: 'color-mix(in srgb, #10B981 40%, transparent)',
                      color: '#059669',
                    }}
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>{msg.ctaLabel}</span>
                  </div>
                )}
              </div>

              {!isUser && msg.options && msg.options.length > 0 && (
                <div className="flex flex-col gap-1 w-full max-w-[88%]">
                  {msg.options.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleOptionClick(opt)}
                      className="w-full px-3 py-1.5 rounded-xl border text-[11px] font-semibold text-left cursor-pointer transition-colors hover:border-[var(--brand-accent)]"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-surface)',
                        color: 'var(--brand-accent)',
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      {/* Quick simulation helpers for Input nodes */}
      {currentNode?.type === 'input' && (
        <div
          className="px-3 py-1.5 border-t flex items-center gap-1.5 flex-wrap shrink-0"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-subtle)' }}
        >
          <button
            type="button"
            onClick={() => handleSendText('45891234')}
            className="px-2 py-0.5 rounded-full border text-[10px] font-medium cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            DNI demo
          </button>
          <button
            type="button"
            onClick={() => handleSendText('📍 -12.0464, -77.0428')}
            className="px-2 py-0.5 rounded-full border text-[10px] font-medium inline-flex items-center gap-1 cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            <MapPin className="w-2.5 h-2.5" /> GPS
          </button>
          <button
            type="button"
            onClick={() => handleSendText('📎 comprobante_yape.jpg')}
            className="px-2 py-0.5 rounded-full border text-[10px] font-medium inline-flex items-center gap-1 cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            <Paperclip className="w-2.5 h-2.5" /> Comprobante
          </button>
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSendText();
        }}
        className="p-2.5 border-t flex items-center gap-2 shrink-0"
        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
      >
        <input
          type="text"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          placeholder={botPaused ? 'Bot pausado...' : 'Escribe como cliente...'}
          disabled={botPaused}
          className="flex-1 h-9 rounded-full border px-3.5 text-xs outline-none disabled:opacity-50"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
        />
        <button
          type="submit"
          disabled={botPaused || !inputText.trim()}
          className="w-9 h-9 rounded-full inline-flex items-center justify-center cursor-pointer disabled:opacity-40 shrink-0"
          style={{
            backgroundColor: 'var(--brand-primary)',
            color: 'var(--brand-primary-foreground)',
          }}
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </form>
    </aside>
  );
}
