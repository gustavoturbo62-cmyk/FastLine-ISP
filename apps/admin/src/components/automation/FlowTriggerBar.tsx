import { useState, type KeyboardEvent } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  GitBranch,
  Layers,
  Plus,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import {
  FLOW_CHANNEL_LABELS,
  FLOW_TRIGGER_LABELS,
  type FlowChannel,
  type FlowDefinition,
  type FlowTriggerType,
} from '../../lib/automationTypes.js';

export type FlowViewMode = 'builder' | 'json';

function normalizeKeyword(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

const CHANNEL_SHORT: Record<FlowChannel, string> = {
  all: 'WA / FB / IG',
  whatsapp: 'WA',
  facebook: 'FB',
  instagram: 'IG',
};

interface FlowTriggerBarProps {
  flows: FlowDefinition[];
  activeFlow: FlowDefinition;
  viewMode: FlowViewMode;
  onViewModeChange: (mode: FlowViewMode) => void;
  onSelectFlow: (flowId: string) => void;
  onCreateFlow: () => void;
  onDuplicateFlow: (flowId: string) => void;
  onDeleteFlow: (flowId: string) => void;
  onUpdateFlow: (patch: Partial<FlowDefinition>) => void;
}

export function FlowTriggerBar({
  flows,
  activeFlow,
  viewMode,
  onViewModeChange,
  onSelectFlow,
  onCreateFlow,
  onDuplicateFlow,
  onDeleteFlow,
  onUpdateFlow,
}: FlowTriggerBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [triggerExpanded, setTriggerExpanded] = useState(true);
  const [kwDraft, setKwDraft] = useState('');

  function commitKeywords(rawText: string) {
    const parts = rawText
      .split(',')
      .map(normalizeKeyword)
      .filter(Boolean);
    if (parts.length === 0) return;
    const existing = new Set(activeFlow.keywords.map(normalizeKeyword));
    const merged = [...activeFlow.keywords];
    for (const p of parts) {
      if (!existing.has(p)) {
        existing.add(p);
        merged.push(p);
      }
    }
    onUpdateFlow({ keywords: merged });
    setKwDraft('');
  }

  function handleKwKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      commitKeywords(kwDraft);
    } else if (e.key === 'Backspace' && !kwDraft && activeFlow.keywords.length > 0) {
      onUpdateFlow({ keywords: activeFlow.keywords.slice(0, -1) });
    }
  }

  function removeKeyword(kw: string) {
    onUpdateFlow({ keywords: activeFlow.keywords.filter((k) => k !== kw) });
  }

  return (
    <div
      className="rounded-3xl border overflow-hidden"
      style={{
        borderColor: 'var(--border-subtle)',
        backgroundColor: 'var(--bg-surface)',
      }}
    >
      {/* Row 1: Flow Selector + Name + Builder/JSON + Status + Actions */}
      <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
          {/* Multi-flow dropdown */}
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              className="h-9 px-3 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:border-[var(--brand-accent)] transition-colors"
              style={{
                borderColor: menuOpen ? 'var(--brand-accent)' : 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
              }}
            >
              <Layers className="w-3.5 h-3.5" style={{ color: 'var(--brand-accent)' }} />
              <span>Flujos</span>
              <span
                className="px-1.5 py-0.2 rounded-full text-[10px] font-bold"
                style={{
                  backgroundColor: 'var(--md3-accent-container)',
                  color: 'var(--brand-accent)',
                }}
              >
                {flows.length}
              </span>
              <ChevronDown className="w-3.5 h-3.5 opacity-60" />
            </button>

            {menuOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
                <div
                  className="absolute left-0 mt-2 z-50 w-72 rounded-2xl border p-1.5 shadow-xl space-y-1"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-surface)',
                  }}
                >
                  <div className="max-h-60 overflow-y-auto space-y-0.5">
                    {flows.map((f) => {
                      const isActive = f.id === activeFlow.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => {
                            onSelectFlow(f.id);
                            setMenuOpen(false);
                          }}
                          className="w-full px-2.5 py-2 rounded-xl text-left flex items-center justify-between gap-2 cursor-pointer transition-colors hover:bg-[var(--bg-subtle)]"
                          style={{
                            backgroundColor: isActive ? 'var(--md3-accent-container)' : undefined,
                          }}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold truncate">{f.name}</div>
                            <div
                              className="text-[10px] truncate"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {CHANNEL_SHORT[f.channel]} · {FLOW_TRIGGER_LABELS[f.trigger]} · P
                              {f.priority}
                            </div>
                          </div>
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: f.published ? '#10b981' : '#94a3b8' }}
                            title={f.published ? 'Publicado' : 'Borrador'}
                          />
                        </button>
                      );
                    })}
                  </div>
                  <div
                    className="pt-1 border-t flex items-center gap-1"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onCreateFlow();
                        setMenuOpen(false);
                      }}
                      className="flex-1 h-8 px-2.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer hover:bg-[var(--bg-subtle)]"
                      style={{ color: 'var(--brand-accent)' }}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Nuevo flujo</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onDuplicateFlow(activeFlow.id);
                        setMenuOpen(false);
                      }}
                      title="Duplicar flujo actual"
                      className="h-8 px-2.5 rounded-xl text-xs font-medium inline-flex items-center gap-1 cursor-pointer hover:bg-[var(--bg-subtle)]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Duplicar</span>
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Editable Flow Name */}
          <input
            type="text"
            value={activeFlow.name}
            onChange={(e) => onUpdateFlow({ name: e.target.value })}
            placeholder="Nombre del flujo"
            aria-label="Nombre del flujo"
            className="h-9 min-w-[180px] flex-1 max-w-[300px] rounded-full border px-3.5 text-xs font-semibold outline-none focus:border-[var(--brand-accent)]"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-canvas)',
            }}
          />

          {/* Builder / JSON Mode Switch */}
          <div
            className="h-9 p-1 rounded-full border inline-flex items-center gap-0.5 shrink-0"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-canvas)',
            }}
          >
            <button
              type="button"
              onClick={() => onViewModeChange('builder')}
              className="h-7 px-3 rounded-full text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              style={{
                backgroundColor:
                  viewMode === 'builder' ? 'var(--md3-accent-container)' : 'transparent',
                color: viewMode === 'builder' ? 'var(--brand-accent)' : 'var(--text-muted)',
              }}
            >
              <GitBranch className="w-3.5 h-3.5" />
              <span>Builder</span>
            </button>
            <button
              type="button"
              onClick={() => onViewModeChange('json')}
              className="h-7 px-3 rounded-full text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              style={{
                backgroundColor:
                  viewMode === 'json' ? 'var(--md3-accent-container)' : 'transparent',
                color: viewMode === 'json' ? 'var(--brand-accent)' : 'var(--text-muted)',
              }}
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>JSON</span>
            </button>
          </div>
        </div>

        {/* Right: Published / Draft Status Toggle + Delete Flow */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onUpdateFlow({ published: !activeFlow.published })}
            className="h-9 px-3.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
            style={{
              borderColor: activeFlow.published
                ? 'color-mix(in srgb, #10b981 45%, transparent)'
                : 'var(--border-subtle)',
              backgroundColor: activeFlow.published
                ? 'color-mix(in srgb, #10b981 12%, transparent)'
                : 'var(--bg-canvas)',
              color: activeFlow.published ? '#059669' : 'var(--text-muted)',
            }}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{activeFlow.published ? 'Publicado' : 'Borrador'}</span>
          </button>

          <button
            type="button"
            onClick={() => onDeleteFlow(activeFlow.id)}
            disabled={flows.length <= 1}
            title={
              flows.length <= 1
                ? 'Debe existir al menos un flujo'
                : 'Eliminar este flujo'
            }
            className="w-9 h-9 rounded-full border inline-flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
            style={{
              borderColor: 'color-mix(in srgb, var(--brand-danger) 28%, transparent)',
              backgroundColor: 'var(--bg-canvas)',
              color: 'var(--brand-danger)',
            }}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Row 2: Collapsible Trigger & Channel Bar */}
      <div
        className="border-t"
        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
      >
        <button
          type="button"
          onClick={() => setTriggerExpanded((v) => !v)}
          className="w-full px-4 py-2 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[var(--bg-subtle)] transition-colors"
        >
          <div className="flex items-center gap-2 text-[11.5px] min-w-0">
            <SlidersHorizontal
              className="w-3.5 h-3.5 shrink-0"
              style={{ color: 'var(--brand-accent)' }}
            />
            <span className="font-semibold">Disparador y Canal</span>
            <span style={{ color: 'var(--text-muted)' }}>·</span>
            <span className="truncate" style={{ color: 'var(--text-muted)' }}>
              {CHANNEL_SHORT[activeFlow.channel]} · {FLOW_TRIGGER_LABELS[activeFlow.trigger]} ·
              Prioridad {activeFlow.priority}
              {activeFlow.trigger === 'keyword' && activeFlow.keywords.length > 0
                ? ` · ${activeFlow.keywords.length} palabras`
                : ''}
            </span>
          </div>
          {triggerExpanded ? (
            <ChevronUp className="w-4 h-4 shrink-0 opacity-60" />
          ) : (
            <ChevronDown className="w-4 h-4 shrink-0 opacity-60" />
          )}
        </button>

        {triggerExpanded && (
          <div className="px-4 pb-3.5 pt-1 grid grid-cols-1 md:grid-cols-12 gap-3">
            {/* Channel */}
            <div className="md:col-span-3 space-y-1">
              <label
                className="block text-[10px] font-bold uppercase tracking-wider px-1"
                style={{ color: 'var(--text-muted)' }}
              >
                Canal
              </label>
              <select
                value={activeFlow.channel}
                onChange={(e) => onUpdateFlow({ channel: e.target.value as FlowChannel })}
                className="w-full h-10 rounded-full border px-3.5 text-xs outline-none focus:border-[var(--brand-accent)]"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                {(Object.entries(FLOW_CHANNEL_LABELS) as [FlowChannel, string][]).map(
                  ([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ),
                )}
              </select>
            </div>

            {/* Trigger */}
            <div className="md:col-span-4 space-y-1">
              <label
                className="block text-[10px] font-bold uppercase tracking-wider px-1"
                style={{ color: 'var(--text-muted)' }}
              >
                Disparador
              </label>
              <select
                value={activeFlow.trigger}
                onChange={(e) => onUpdateFlow({ trigger: e.target.value as FlowTriggerType })}
                className="w-full h-10 rounded-full border px-3.5 text-xs outline-none focus:border-[var(--brand-accent)]"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                {(Object.entries(FLOW_TRIGGER_LABELS) as [FlowTriggerType, string][]).map(
                  ([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ),
                )}
              </select>
            </div>

            {/* Priority */}
            <div className="md:col-span-2 space-y-1">
              <label
                className="block text-[10px] font-bold uppercase tracking-wider px-1"
                style={{ color: 'var(--text-muted)' }}
              >
                Prioridad
              </label>
              <input
                type="number"
                min={1}
                max={99}
                value={activeFlow.priority}
                onChange={(e) =>
                  onUpdateFlow({
                    priority: Math.max(1, Math.min(99, Number(e.target.value) || 1)),
                  })
                }
                title="1 = mayor prioridad si dos flujos coinciden"
                className="w-full h-10 rounded-full border px-3.5 text-xs outline-none focus:border-[var(--brand-accent)]"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              />
            </div>

            {/* Conditional Keyword Chips (ONLY when trigger === 'keyword') */}
            {activeFlow.trigger === 'keyword' ? (
              <div className="md:col-span-3 space-y-1">
                <label
                  className="block text-[10px] font-bold uppercase tracking-wider px-1"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Agregar palabra clave
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={kwDraft}
                    onChange={(e) => setKwDraft(e.target.value)}
                    onKeyDown={handleKwKeyDown}
                    onBlur={() => {
                      if (kwDraft.trim()) commitKeywords(kwDraft);
                    }}
                    placeholder="Ej: internet, pago, Enter"
                    className="flex-1 h-10 rounded-full border px-3.5 text-xs outline-none focus:border-[var(--brand-accent)]"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-surface)',
                    }}
                  />
                </div>
              </div>
            ) : (
              <div className="md:col-span-3 flex items-end pb-2">
                <p className="text-[11px] leading-snug" style={{ color: 'var(--text-muted)' }}>
                  Las palabras clave solo aplican cuando el disparador es{' '}
                  <strong>Palabras clave</strong>.
                </p>
              </div>
            )}

            {/* Normalized Keyword Chips Row */}
            {activeFlow.trigger === 'keyword' && (
              <div className="md:col-span-12 flex flex-wrap items-center gap-1.5 pt-0.5">
                {activeFlow.keywords.length === 0 ? (
                  <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    Escribe palabras o frases y pulsa Enter o coma. Se normalizan en minúsculas y
                    sin duplicados.
                  </span>
                ) : (
                  activeFlow.keywords.map((kw) => (
                    <span
                      key={kw}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium border"
                      style={{
                        borderColor: 'color-mix(in srgb, var(--brand-accent) 35%, transparent)',
                        backgroundColor: 'var(--md3-accent-container)',
                        color: 'var(--brand-accent)',
                      }}
                    >
                      <span>{kw}</span>
                      <button
                        type="button"
                        onClick={() => removeKeyword(kw)}
                        aria-label={`Quitar ${kw}`}
                        className="hover:opacity-70 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
