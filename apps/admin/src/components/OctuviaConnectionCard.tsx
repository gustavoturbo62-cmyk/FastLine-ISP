import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  MessageCircle,
  Save,
  ShieldCheck,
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
  baseUrl: string;
  authType: 'bearer' | 'api_key' | 'basic' | 'custom_header' | 'none';
  authHeaderName: string | null;
  hasApiKey: boolean;
  isEnabled: boolean;
  lastTestedAt: string | null;
  lastTestStatus: string | null;
}

const OCTUVIA_SLUG = 'octuvia';
const OCTUVIA_DEFAULT_URL = 'https://api.octuvia.com/v1';

export function OctuviaConnectionCard() {
  const { showToast } = useToast();
  const [connId, setConnId] = useState<string | null>(null);
  const [baseUrl, setBaseUrl] = useState(OCTUVIA_DEFAULT_URL);
  const [authType, setAuthType] = useState<ConnRow['authType']>('bearer');
  const [authHeaderName, setAuthHeaderName] = useState('X-API-Key');
  const [apiKey, setApiKey] = useState('');
  const [hasToken, setHasToken] = useState(false);
  const [isEnabled, setIsEnabled] = useState(true);
  const [saving, setSaving] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  const webhookUrl = `${window.location.origin}/admin/api/v1/public/webhooks/octuvia`;

  const load = useCallback(async () => {
    const res = await apiFetch<ConnRow[]>('/admin/api/v1/settings/api-connections');
    if (!res.ok) return;
    const found = res.data.find((c) => c.slug === OCTUVIA_SLUG);
    if (found) {
      setConnId(found.id);
      setBaseUrl(found.baseUrl || OCTUVIA_DEFAULT_URL);
      setAuthType(found.authType || 'bearer');
      setAuthHeaderName(found.authHeaderName || 'X-API-Key');
      setHasToken(found.hasApiKey);
      setIsEnabled(found.isEnabled);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!connId && !apiKey.trim()) {
      showToast({ variant: 'error', title: 'Ingresa el API Key / Token de Octuvia.' });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: 'Octuvia — Mensajes y WhatsApp',
        slug: OCTUVIA_SLUG,
        type: 'WEBHOOK',
        baseUrl: baseUrl.trim() || OCTUVIA_DEFAULT_URL,
        authType,
        authHeaderName: authType === 'api_key' || authType === 'custom_header' ? authHeaderName.trim() : null,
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
          title: 'Error guardando Octuvia',
          description: res.error.message,
        });
        return;
      }

      setConnId(res.data.id);
      setHasToken(res.data.hasApiKey);
      setApiKey('');
      showToast({
        variant: 'success',
        title: 'Conexión Octuvia guardada',
        description: 'Las credenciales se cifraron con AES-256-GCM.',
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleCopyWebhook() {
    try {
      await navigator.clipboard.writeText(webhookUrl);
      setCopiedWebhook(true);
      showToast({ variant: 'success', title: 'URL de Webhook copiada' });
      setTimeout(() => setCopiedWebhook(false), 1800);
    } catch {
      showToast({ variant: 'info', title: 'Copia la URL manualmente.' });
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
              backgroundColor: 'color-mix(in srgb, #10b981 14%, transparent)',
              color: '#059669',
            }}
          >
            <MessageCircle className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <div className="text-sm font-semibold truncate">Octuvia — API de Mensajes y WhatsApp</div>
            <div className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
              Conecta la bandeja de Mensajes con Octuvia (envío saliente y webhook entrante).
            </div>
          </div>
        </div>

        <span
          className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-3 py-1 rounded-full border shrink-0"
          style={{
            backgroundColor: hasToken && isEnabled ? 'color-mix(in srgb, #10b981 14%, transparent)' : 'var(--bg-subtle)',
            color: hasToken && isEnabled ? '#059669' : 'var(--text-muted)',
            borderColor: hasToken && isEnabled ? 'color-mix(in srgb, #10b981 28%, transparent)' : 'var(--border-subtle)',
          }}
        >
          {hasToken ? (
            isEnabled ? (
              <CheckCircle2 className="w-3.5 h-3.5" />
            ) : (
              <XCircle className="w-3.5 h-3.5" />
            )
          ) : null}
          {hasToken ? (isEnabled ? 'Configurada' : 'Deshabilitada') : 'Pendiente de token'}
        </span>
      </div>

      <div className="p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <GlobalInputField
            label="URL base de API Octuvia"
            placeholder="https://api.octuvia.com/v1"
            value={baseUrl}
            onChange={setBaseUrl}
          />
          <div className="space-y-1">
            <label className="text-xs font-medium block">Método de autenticación</label>
            <select
              value={authType}
              onChange={(e) => setAuthType(e.target.value as ConnRow['authType'])}
              className="w-full h-10 rounded-xl border px-3 text-sm outline-none"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="bearer">Bearer Token (Authorization)</option>
              <option value="api_key">API Key (Header)</option>
              <option value="custom_header">Header personalizado</option>
            </select>
          </div>
        </div>

        {(authType === 'api_key' || authType === 'custom_header') && (
          <GlobalInputField
            label="Nombre del header"
            placeholder="X-API-Key"
            value={authHeaderName}
            onChange={setAuthHeaderName}
          />
        )}

        <GlobalInputField
          label={hasToken ? 'Nuevo API Key / Token (dejar vacío para conservar)' : 'API Key / Token de Octuvia'}
          type="password"
          placeholder={hasToken ? '••••••••••••••••' : 'Pega tu token de Octuvia'}
          value={apiKey}
          onChange={setApiKey}
          leadingIcon={<KeyRound className="w-4 h-4" />}
        />

        {/* Webhook URL */}
        <div
          className="rounded-2xl border p-3.5 space-y-2"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
        >
          <div className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
            URL de Webhook entrante (configurar en Octuvia)
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              readOnly
              value={webhookUrl}
              onFocus={(e) => e.currentTarget.select()}
              className="flex-1 h-9 rounded-xl border px-3 text-xs font-mono outline-none"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-primary)',
              }}
            />
            <button
              type="button"
              onClick={() => void handleCopyWebhook()}
              className="h-9 px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 hover:border-[var(--border-strong)]"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
              }}
            >
              {copiedWebhook ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedWebhook ? 'Copiado' : 'Copiar'}</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-3">
            <Md3Switch
              label="Activar envío y recepción con Octuvia"
              checked={isEnabled}
              onChange={setIsEnabled}
            />
          </div>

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
              <span>{saving ? 'Guardando...' : 'Guardar Octuvia'}</span>
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
