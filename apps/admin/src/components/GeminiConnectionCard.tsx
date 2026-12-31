import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  KeyRound,
  Save,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../lib/api.js';
import { useToast } from '../providers/GlobalToastProvider.js';
import { GlobalInputField } from './GlobalInputField.js';
import { Md3Switch } from './Md3Switch.js';

interface ConnRow {
  id: string;
  slug: string;
  name: string;
  type: string;
  baseUrl: string;
  authType: string;
  hasApiKey: boolean;
  isEnabled: boolean;
  extraConfig?: { model?: string } | null;
}

const GEMINI_SLUG = 'gemini-ai';
const GEMINI_MODELS = [
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite (Recomendado - Rápido y estable)' },
  { id: 'gemini-3.5-flash', label: 'Gemini 3.5 Flash' },
  { id: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash Lite' },
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
  { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro (Máxima calidad)' },
] as const;

export function GeminiConnectionCard() {
  const { showToast } = useToast();
  const [connId, setConnId] = useState<string | null>(null);
  const [model, setModel] = useState<string>('gemini-3.5-flash-lite');
  const [apiKey, setApiKey] = useState('');
  const [hasToken, setHasToken] = useState(false);
  const [isEnabled, setIsEnabled] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const res = await apiFetch<ConnRow[]>('/admin/api/v1/settings/api-connections');
    if (!res.ok) return;
    const found = res.data.find((c) => c.slug === GEMINI_SLUG || c.type === 'AI_PROVIDER');
    if (found) {
      setConnId(found.id);
      setHasToken(found.hasApiKey);
      setIsEnabled(found.isEnabled);
      if (found.extraConfig?.model) setModel(found.extraConfig.model);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!connId && !apiKey.trim()) {
      showToast({ variant: 'error', title: 'Ingresa tu API Key de Gemini.' });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: 'Gemini AI — Asistente Inteligente',
        slug: GEMINI_SLUG,
        type: 'AI_PROVIDER',
        baseUrl: 'https://generativelanguage.googleapis.com',
        authType: 'api_key',
        authHeaderName: 'x-goog-api-key',
        extraConfig: { model },
        ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
        isEnabled,
      };

      const res = connId
        ? await apiFetch<ConnRow>(`/admin/api/v1/settings/api-connections/${connId}`, {
            method: 'PUT',
            body: JSON.stringify(payload),
          })
        : await apiFetch<ConnRow>('/admin/api/v1/settings/api-connections', {
            method: 'POST',
            body: JSON.stringify(payload),
          });

      if (!res.ok) {
        showToast({
          variant: 'error',
          title: 'Error guardando Gemini AI',
          description: res.error.message,
        });
        return;
      }

      setConnId(res.data.id);
      setHasToken(res.data.hasApiKey);
      setApiKey('');
      showToast({
        variant: 'success',
        title: 'Gemini AI configurado',
        description: `Modelo activo: ${model}. Ya disponible en Automatización y Mensajes.`,
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      autoComplete="off"
      onSubmit={(e) => void handleSave(e)}
      className="rounded-3xl border overflow-hidden min-w-0"
      style={{
        borderColor: 'var(--border-subtle)',
        backgroundColor: 'var(--bg-surface)',
        boxShadow: 'var(--md3-elevation-1)',
      }}
    >
      <div
        className="px-5 py-4 border-b flex flex-wrap items-center justify-between gap-3"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <span
            className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
            style={{
              backgroundColor: 'color-mix(in srgb, #7C3AED 14%, transparent)',
              color: '#7C3AED',
            }}
          >
            <Sparkles className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <div className="text-sm font-semibold truncate">Gemini API — Inteligencia Artificial</div>
            <div className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
              Impulsa el Entrenador del chatbot y las sugerencias de respuesta en Mensajes.
            </div>
          </div>
        </div>

        <span
          className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-3 py-1 rounded-full border shrink-0"
          style={{
            backgroundColor: hasToken && isEnabled ? 'color-mix(in srgb, #7C3AED 14%, transparent)' : 'var(--bg-subtle)',
            color: hasToken && isEnabled ? '#7C3AED' : 'var(--text-muted)',
            borderColor: hasToken && isEnabled ? 'color-mix(in srgb, #7C3AED 28%, transparent)' : 'var(--border-subtle)',
          }}
        >
          {hasToken ? (
            isEnabled ? (
              <CheckCircle2 className="w-3.5 h-3.5" />
            ) : (
              <XCircle className="w-3.5 h-3.5" />
            )
          ) : null}
          {hasToken ? (isEnabled ? 'Configurada' : 'Deshabilitada') : 'Pendiente de key'}
        </span>
      </div>

      <div className="p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <GlobalInputField
            label={hasToken ? 'Nueva API Key de Gemini (vacío para conservar)' : 'API Key de Gemini'}
            type="password"
            placeholder={hasToken ? '••••••••••••••••' : 'AIzaSy...'}
            value={apiKey}
            onChange={setApiKey}
            leadingIcon={<KeyRound className="w-4 h-4" />}
          />

          <div className="space-y-1">
            <label className="text-xs font-medium block">Modelo de Gemini</label>
            <select
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="w-full h-10 rounded-xl border px-3 text-sm outline-none"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
                color: 'var(--text-primary)',
              }}
            >
              {GEMINI_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <Md3Switch
            label="Activar Gemini en Automatización y Mensajes"
            checked={isEnabled}
            onChange={setIsEnabled}
          />

          <div className="flex items-center gap-2">
            <span className="hidden sm:inline-flex items-center gap-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
              <ShieldCheck className="w-3.5 h-3.5" />
              Cifrado AES-256-GCM
            </span>
            <button
              type="submit"
              disabled={saving}
              className="h-9 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              style={{
                backgroundColor: 'var(--brand-primary)',
                color: 'var(--brand-primary-foreground)',
              }}
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Guardando...' : 'Guardar Gemini'}</span>
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
