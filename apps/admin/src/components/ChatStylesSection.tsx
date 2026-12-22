import { useEffect, useState } from 'react';
import { Check, CheckCheck, MessageSquare, Save } from 'lucide-react';
import { apiFetch } from '../lib/api.js';
import {
  CHAT_STYLE_PRESETS,
  DEFAULT_CHAT_STYLE,
  getChatBubbleStyle,
  getChatRadiusClass,
  getChatSurfaceStyle,
  type ChatBgPattern,
  type ChatBubbleRadius,
  type ChatStyleConfig,
} from '../lib/chatStyles.js';
import { useAuth } from '../providers/AuthProvider.js';
import { useSystemConfig } from '../providers/SystemConfigProvider.js';
import { useToast } from '../providers/GlobalToastProvider.js';

const PATTERNS: { id: ChatBgPattern; label: string }[] = [
  { id: 'none', label: 'Liso' },
  { id: 'dots', label: 'Puntos' },
  { id: 'grid', label: 'Cuadrícula' },
  { id: 'mesh', label: 'Gradiente' },
];

const RADII: { id: ChatBubbleRadius; label: string }[] = [
  { id: 'soft', label: 'Suave' },
  { id: 'rounded', label: 'Moderno' },
  { id: 'pill', label: 'Cápsula' },
];

export function ChatStylesSection() {
  const { user } = useAuth();
  const { isDark } = useSystemConfig();
  const { showToast } = useToast();

  const storageKey = `fastline.chat_style.${user?.activeTenant?.id ?? 'default'}`;
  const [config, setConfig] = useState<ChatStyleConfig>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) return { ...DEFAULT_CHAT_STYLE, ...(JSON.parse(raw) as Partial<ChatStyleConfig>) };
    } catch {
      // ignore
    }
    return DEFAULT_CHAT_STYLE;
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void apiFetch<{ chatStyle?: Partial<ChatStyleConfig> | null }>(
      '/admin/api/v1/settings/workspace-config',
    ).then((res) => {
      if (cancelled) return;
      if (res.ok && res.data?.chatStyle && typeof res.data.chatStyle === 'object') {
        const merged = { ...DEFAULT_CHAT_STYLE, ...res.data.chatStyle };
        setConfig(merged);
        try {
          localStorage.setItem(storageKey, JSON.stringify(merged));
        } catch {
          // ignore
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [storageKey]);

  async function handleSave() {
    setSaving(true);
    try {
      try {
        localStorage.setItem(storageKey, JSON.stringify(config));
      } catch {
        // ignore
      }
      const res = await apiFetch('/admin/api/v1/settings/workspace-config', {
        method: 'PUT',
        body: JSON.stringify({ chatStyle: config }),
      });
      if (res.ok) {
        showToast({
          variant: 'success',
          title: 'Estilo de chat guardado',
          description: 'Se aplicará en toda la bandeja de Mensajes.',
        });
      } else {
        showToast({
          variant: 'error',
          title: 'No se pudo guardar el estilo',
          description: res.error.message,
        });
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6 min-w-0">
      {/* Header */}
      <div
        className="rounded-3xl border p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
          boxShadow: 'var(--md3-elevation-1)',
        }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <span
            className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
            style={{
              backgroundColor: 'var(--md3-accent-container)',
              color: 'var(--brand-accent)',
            }}
          >
            <MessageSquare className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-semibold tracking-tight">Estilos de chat</h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Elige uno de los 4 estilos modernos para las burbujas, el fondo y la apariencia de Mensajes.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={saving}
          className="h-10 px-5 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-opacity hover:opacity-90 disabled:opacity-50 shrink-0"
          style={{
            backgroundColor: 'var(--brand-primary)',
            color: 'var(--brand-primary-foreground)',
          }}
        >
          <Save className="w-4 h-4" />
          <span>{saving ? 'Guardando...' : 'Guardar estilo'}</span>
        </button>
      </div>

      {/* 4 Style Preset Cards with Live Preview */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {CHAT_STYLE_PRESETS.map((preset) => {
          const isSelected = config.preset === preset.id;
          const previewConfig: ChatStyleConfig = {
            preset: preset.id,
            pattern: isSelected ? config.pattern : preset.defaultPattern,
            radius: isSelected ? config.radius : preset.defaultRadius,
          };

          return (
            <button
              key={preset.id}
              type="button"
              onClick={() =>
                setConfig({
                  preset: preset.id,
                  pattern: preset.defaultPattern,
                  radius: preset.defaultRadius,
                })
              }
              className="text-left rounded-3xl border overflow-hidden cursor-pointer transition-all duration-150 hover:border-[var(--brand-accent)]"
              style={{
                borderColor: isSelected ? 'var(--brand-accent)' : 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
                boxShadow: isSelected
                  ? '0 0 0 2px color-mix(in srgb, var(--brand-accent) 25%, transparent)'
                  : 'var(--md3-elevation-1)',
              }}
            >
              {/* Live Mini Chat Preview */}
              <div
                className="p-4 space-y-2.5 border-b min-h-[146px] flex flex-col justify-center"
                style={{
                  borderColor: 'var(--border-subtle)',
                  ...getChatSurfaceStyle(previewConfig, isDark),
                }}
              >
                <div className="flex justify-start">
                  <div
                    className={`max-w-[78%] px-3.5 py-2 text-xs leading-snug ${getChatRadiusClass(previewConfig.radius, false)}`}
                    style={getChatBubbleStyle(previewConfig, false, isDark)}
                  >
                    Hola, ¿ya está activo mi plan de fibra?
                    <div className="text-[9.5px] opacity-60 mt-0.5">18:10</div>
                  </div>
                </div>
                <div className="flex justify-end">
                  <div
                    className={`max-w-[78%] px-3.5 py-2 text-xs leading-snug ${getChatRadiusClass(previewConfig.radius, true)}`}
                    style={getChatBubbleStyle(previewConfig, true, isDark)}
                  >
                    ¡Sí! Ya quedó instalado con excelente señal.
                    <div className="text-[9.5px] opacity-70 mt-0.5 flex items-center justify-end gap-1">
                      <span>18:11</span>
                      <CheckCheck className="w-3 h-3" />
                    </div>
                  </div>
                </div>
              </div>

              {/* Card Meta */}
              <div className="p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">{preset.name}</div>
                  <p className="text-xs mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>
                    {preset.description}
                  </p>
                </div>
                <span
                  className="w-7 h-7 rounded-full border flex items-center justify-center shrink-0 transition-colors"
                  style={{
                    borderColor: isSelected ? 'var(--brand-accent)' : 'var(--border-subtle)',
                    backgroundColor: isSelected ? 'var(--brand-accent)' : 'transparent',
                    color: '#FFFFFF',
                  }}
                >
                  {isSelected && <Check className="w-4 h-4 stroke-[2.5]" />}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Fine-Tuning: Background Pattern & Bubble Radius */}
      <div
        className="rounded-3xl border p-5 sm:p-6 grid grid-cols-1 md:grid-cols-2 gap-6"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
          boxShadow: 'var(--md3-elevation-1)',
        }}
      >
        <div className="space-y-2.5">
          <div className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
            Patrón de fondo del chat
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {PATTERNS.map((p) => {
              const active = config.pattern === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setConfig((prev) => ({ ...prev, pattern: p.id }))}
                  className="h-9 rounded-full border text-xs font-semibold cursor-pointer transition-all active:scale-95"
                  style={{
                    borderColor: active ? 'var(--brand-accent)' : 'var(--border-subtle)',
                    backgroundColor: active ? 'var(--md3-accent-container)' : 'var(--bg-canvas)',
                    color: active ? 'var(--brand-accent)' : 'var(--text-primary)',
                  }}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2.5">
          <div className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
            Redondeo de burbujas
          </div>
          <div className="grid grid-cols-3 gap-2">
            {RADII.map((r) => {
              const active = config.radius === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setConfig((prev) => ({ ...prev, radius: r.id }))}
                  className="h-9 rounded-full border text-xs font-semibold cursor-pointer transition-all active:scale-95"
                  style={{
                    borderColor: active ? 'var(--brand-accent)' : 'var(--border-subtle)',
                    backgroundColor: active ? 'var(--md3-accent-container)' : 'var(--bg-canvas)',
                    color: active ? 'var(--brand-accent)' : 'var(--text-primary)',
                  }}
                >
                  {r.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
