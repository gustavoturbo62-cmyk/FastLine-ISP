import { BookOpen, Plus, RefreshCw, RotateCcw, Trash2, Wifi } from 'lucide-react';
import type { ServiceItem } from '@fastline/shared';
import { DEFAULT_BOT_RULES, type BotRuleItem } from '../../lib/automationTypes.js';
import { Md3Switch } from '../Md3Switch.js';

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

interface KnowledgeBaseTabProps {
  services: ServiceItem[];
  onRefreshServices: () => void;
  disabledServiceIds: string[];
  onToggleService: (id: string) => void;
  businessContext: string;
  onBusinessContextChange: (val: string) => void;
  rules: BotRuleItem[];
  onRulesChange: (rules: BotRuleItem[]) => void;
}

export function KnowledgeBaseTab({
  services,
  onRefreshServices,
  disabledServiceIds,
  onToggleService,
  businessContext,
  onBusinessContextChange,
  rules,
  onRulesChange,
}: KnowledgeBaseTabProps) {
  function addRule() {
    onRulesChange([
      ...rules,
      {
        id: `r-${Date.now()}`,
        keyword: 'hola, info',
        response: '¡Hola! ¿Qué información necesitas sobre nuestros servicios?',
        enabled: true,
      },
    ]);
  }

  return (
    <div className="space-y-5">
      {/* Live Services Synced from Catalog */}
      <section
        className="rounded-3xl border p-5 sm:p-6 space-y-4"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
          boxShadow: 'var(--md3-elevation-1)',
        }}
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2.5">
            <span
              className="w-9 h-9 rounded-2xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: 'var(--md3-accent-container)', color: 'var(--brand-accent)' }}
            >
              <Wifi className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-sm font-semibold">Servicios conectados ({services.length})</h2>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                El chatbot usa automáticamente tus planes activos, velocidades y tarifas actuales.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRefreshServices}
            className="h-9 px-3.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:border-[var(--brand-accent)]"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Sincronizar</span>
          </button>
        </div>

        {services.length === 0 ? (
          <p className="text-xs py-4 text-center" style={{ color: 'var(--text-muted)' }}>
            Aún no hay servicios en el catálogo.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {services.map((srv) => {
              const enabled = !disabledServiceIds.includes(srv.id);
              return (
                <div
                  key={srv.id}
                  className={`rounded-2xl border p-3.5 space-y-2 transition-opacity ${
                    enabled ? 'opacity-100' : 'opacity-50'
                  }`}
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{srv.name}</div>
                      <div className="text-[11px] font-mono" style={{ color: 'var(--brand-accent)' }}>
                        {formatMoney(srv.priceCents, srv.currency)}
                        {srv.downloadMbps ? ` · ${srv.downloadMbps} Mbps` : ''}
                      </div>
                    </div>
                  </div>
                  {srv.description && (
                    <p className="text-[11px] line-clamp-2" style={{ color: 'var(--text-muted)' }}>
                      {srv.description}
                    </p>
                  )}
                  <div className="pt-1 flex justify-end">
                    <Md3Switch
                      label={enabled ? 'Incluido' : 'Omitido'}
                      checked={enabled}
                      onChange={() => onToggleService(srv.id)}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* General Business Context */}
      <section
        className="rounded-3xl border p-5 sm:p-6 space-y-3"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
          boxShadow: 'var(--md3-elevation-1)',
        }}
      >
        <div className="flex items-center gap-2 text-sm font-semibold">
          <BookOpen className="w-4 h-4" style={{ color: 'var(--brand-accent)' }} />
          <span>Contexto general del negocio</span>
        </div>
        <textarea
          rows={3}
          value={businessContext}
          onChange={(e) => onBusinessContextChange(e.target.value)}
          placeholder="Horarios, medios de pago, cobertura, políticas de soporte..."
          className="w-full rounded-2xl border px-3.5 py-2.5 text-xs outline-none resize-y"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-canvas)',
            color: 'var(--text-primary)',
          }}
        />
      </section>

      {/* Keyword Rules */}
      <section
        className="rounded-3xl border p-5 sm:p-6 space-y-4"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
          boxShadow: 'var(--md3-elevation-1)',
        }}
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h2 className="text-sm font-semibold">Reglas por palabra clave</h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Separa múltiples palabras clave con comas.
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onRulesChange(DEFAULT_BOT_RULES.map((r) => ({ ...r })))}
              className="h-8 px-3 rounded-full border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <RotateCcw className="w-3 h-3" />
              Restablecer
            </button>
            <button
              type="button"
              onClick={addRule}
              className="h-8 px-3 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              style={{
                backgroundColor: 'var(--md3-accent-container)',
                color: 'var(--brand-accent)',
              }}
            >
              <Plus className="w-3.5 h-3.5" />
              Agregar regla
            </button>
          </div>
        </div>

        <div className="space-y-3">
          {rules.map((rule) => (
            <div
              key={rule.id}
              className={`rounded-2xl border p-3.5 space-y-2.5 transition-opacity ${
                rule.enabled ? 'opacity-100' : 'opacity-55'
              }`}
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
              }}
            >
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={rule.keyword}
                  onChange={(e) =>
                    onRulesChange(
                      rules.map((r) => (r.id === rule.id ? { ...r, keyword: e.target.value } : r)),
                    )
                  }
                  placeholder="precio, plan, tarifa"
                  className="flex-1 h-8 rounded-full border px-3 text-xs font-mono outline-none"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--brand-accent)',
                  }}
                />
                <button
                  type="button"
                  onClick={() => onRulesChange(rules.filter((r) => r.id !== rule.id))}
                  className="w-8 h-8 rounded-full border inline-flex items-center justify-center cursor-pointer shrink-0"
                  style={{
                    borderColor: 'color-mix(in srgb, var(--brand-danger) 25%, transparent)',
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--brand-danger)',
                  }}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <textarea
                rows={2}
                value={rule.response}
                onChange={(e) =>
                  onRulesChange(
                    rules.map((r) => (r.id === rule.id ? { ...r, response: e.target.value } : r)),
                  )
                }
                className="w-full rounded-xl border px-3 py-2 text-xs outline-none resize-y"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                }}
              />
              <div className="flex justify-end">
                <Md3Switch
                  label={rule.enabled ? 'Regla activa' : 'Pausada'}
                  checked={rule.enabled}
                  onChange={(v) =>
                    onRulesChange(
                      rules.map((r) => (r.id === rule.id ? { ...r, enabled: v } : r)),
                    )
                  }
                />
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
