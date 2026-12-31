import { useEffect, useState, type FormEvent } from 'react';
import { Bot, Plus, RotateCcw, Sparkles, Trash2 } from 'lucide-react';
import type { ServiceItem } from '@fastline/shared';
import { apiFetch } from '../../lib/api.js';
import type { AutomationBotConfig, TrainerPairItem } from '../../lib/automationTypes.js';
import { AgenticComposer, AgenticThinkingLoader } from '../boardui/BoardAgenticUI.js';

interface SimMsg {
  id: string;
  role: 'user' | 'bot';
  text: string;
  source?: string;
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
  const [newQ, setNewQ] = useState('');
  const [newA, setNewA] = useState('');

  useEffect(() => {
    void apiFetch<{ enabled: boolean; model?: string }>('/admin/api/v1/messages/ai/status').then(
      (res) => {
        if (res.ok) setAiStatus({ enabled: Boolean(res.data.enabled), model: res.data.model });
      },
    );
  }, []);

  function computeBotReply(query: string): { text: string; source: string } {
    const q = query.toLowerCase().trim();

    // 1. Check exact/partial training pairs
    for (const pair of config.trainingPairs) {
      const pq = pair.question.toLowerCase().replace(/[¿?]/g, '');
      const words = pq.split(/\s+/).filter((w) => w.length > 3);
      if (words.some((w) => q.includes(w)) || q.includes(pq)) {
        return { text: pair.answer, source: 'Entrenamiento Q&A' };
      }
    }

    // 2. Check live Services knowledge base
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

    // 3. Check keyword rules
    for (const rule of config.rules) {
      if (!rule.enabled) continue;
      const keywords = rule.keyword
        .split(',')
        .map((k) => k.trim().toLowerCase())
        .filter(Boolean);
      if (keywords.some((kw) => q.includes(kw))) {
        return { text: rule.response, source: `Regla: ${rule.keyword}` };
      }
    }

    return { text: config.fallbackMessage, source: 'Mensaje de respaldo' };
  }

  async function handleSimSend() {
    if (!input.trim() || thinking) return;
    const text = input.trim();
    setInput('');
    setSimMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: 'user', text }]);

    if (aiStatus.enabled) {
      setThinking(true);
      try {
        const res = await apiFetch<{ reply: string; model: string }>(
          '/admin/api/v1/messages/ai/suggest',
          {
            method: 'POST',
            body: JSON.stringify({ customerMessage: text }),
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
            },
          ]);
          return;
        }
        const fallback = computeBotReply(text);
        setSimMessages((prev) => [
          ...prev,
          {
            id: `b-${Date.now() + 1}`,
            role: 'bot',
            text: fallback.text,
            source: `${fallback.source} · Gemini: ${res.error.message}`,
          },
        ]);
        return;
      } finally {
        setThinking(false);
      }
    }

    const reply = computeBotReply(text);
    setSimMessages((prev) => [
      ...prev,
      { id: `b-${Date.now() + 1}`, role: 'bot', text: reply.text, source: reply.source },
    ]);
  }

  function handleAddPair(e: FormEvent) {
    e.preventDefault();
    if (!newQ.trim() || !newA.trim()) return;
    onTrainingPairsChange([
      { id: `tr-${Date.now()}`, question: newQ.trim(), answer: newA.trim() },
      ...config.trainingPairs,
    ]);
    setNewQ('');
    setNewA('');
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left: Live Bot Simulator */}
      <div
        className="lg:col-span-6 rounded-3xl border overflow-hidden flex flex-col h-[540px]"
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
              style={{ backgroundColor: 'var(--md3-accent-container)', color: 'var(--brand-accent)' }}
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
              <div className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                {aiStatus.enabled
                  ? `Respondiendo en vivo con ${aiStatus.model ?? 'Gemini'}`
                  : 'Modo local (conecta Gemini en Conexiones API para IA real)'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              setSimMessages([
                {
                  id: `init-${Date.now()}`,
                  role: 'bot',
                  text: config.welcomeMessage,
                  source: 'Mensaje de bienvenida',
                },
              ])
            }
            className="h-8 px-3 rounded-full border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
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
          {simMessages.map((m) => (
            <div
              key={m.id}
              className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[85%] rounded-[20px] px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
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
                      }
                }
              >
                {m.text}
              </div>
              {m.source && (
                <span className="text-[10px] mt-1 px-1" style={{ color: 'var(--text-muted)' }}>
                  Fuente: {m.source}
                </span>
              )}
            </div>
          ))}
          {thinking ? (
            <div className="flex items-start">
              <AgenticThinkingLoader
                label={
                  aiStatus.enabled
                    ? `Consultando ${aiStatus.model ?? 'Gemini'} y base de conocimiento…`
                    : 'Evaluando reglas y base de conocimiento…'
                }
              />
            </div>
          ) : null}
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
            placeholder="Escribe como si fueras un cliente..."
            hint={thinking ? 'Generando respuesta…' : 'Enter para probar respuesta'}
          />
        </div>
      </div>

      {/* Right: Q&A Training Pairs */}
      <div
        className="lg:col-span-6 rounded-3xl border p-5 sm:p-6 space-y-4"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
          boxShadow: 'var(--md3-elevation-1)',
        }}
      >
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4" style={{ color: 'var(--brand-accent)' }} />
          <div>
            <h2 className="text-sm font-semibold">Entrenar preguntas y respuestas</h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Enseña respuestas exactas a dudas frecuentes de tus clientes.
            </p>
          </div>
        </div>

        <form
          onSubmit={handleAddPair}
          className="rounded-2xl border p-3.5 space-y-2.5"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
        >
          <input
            type="text"
            required
            value={newQ}
            onChange={(e) => setNewQ(e.target.value)}
            placeholder="Pregunta del cliente (ej. ¿Aceptan Yape?)"
            className="w-full h-9 rounded-full border px-3.5 text-xs outline-none"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          />
          <textarea
            rows={2}
            required
            value={newA}
            onChange={(e) => setNewA(e.target.value)}
            placeholder="Respuesta ideal que debe dar el bot..."
            className="w-full rounded-2xl border px-3.5 py-2 text-xs outline-none resize-y"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          />
          <div className="flex justify-end">
            <button
              type="submit"
              className="h-8 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              style={{
                backgroundColor: 'var(--brand-primary)',
                color: 'var(--brand-primary-foreground)',
              }}
            >
              <Plus className="w-3.5 h-3.5" />
              Entrenar
            </button>
          </div>
        </form>

        <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
          {config.trainingPairs.map((pair) => (
            <div
              key={pair.id}
              className="rounded-2xl border p-3.5 flex items-start justify-between gap-2.5"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
            >
              <div className="min-w-0 space-y-1">
                <div className="text-xs font-semibold">{pair.question}</div>
                <p className="text-[11px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  {pair.answer}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onTrainingPairsChange(config.trainingPairs.filter((p) => p.id !== pair.id))
                }
                className="w-7 h-7 rounded-full border inline-flex items-center justify-center shrink-0 cursor-pointer"
                style={{
                  borderColor: 'color-mix(in srgb, var(--brand-danger) 25%, transparent)',
                  color: 'var(--brand-danger)',
                }}
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
