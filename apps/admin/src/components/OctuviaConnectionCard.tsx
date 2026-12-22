import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Lock,
  MessageCircle,
  RefreshCw,
  Save,
  ShieldCheck,
  Smartphone,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../lib/api.js';
import { useToast } from '../providers/GlobalToastProvider.js';
import { GlobalInputField } from './GlobalInputField.js';
import { Md3Switch } from './Md3Switch.js';

interface WhatsAppAccount {
  connected: boolean;
  name: string | null;
  phone: string | null;
  accountId: string | null;
  status: string;
  endpoint?: string | null;
  syncedAt: string;
}

interface OctuviaConfigRes {
  id: string | null;
  baseUrl: string;
  authType: 'bearer' | 'api_key' | 'custom_header';
  authHeaderName: string;
  hasApiKey: boolean;
  hasWebhookSecret: boolean;
  isEnabled: boolean;
  lastTestedAt: string | null;
  lastTestStatus: string | null;
  whatsappAccount: WhatsAppAccount | null;
  syncDetail?: string | null;
}

const OCTUVIA_DEFAULT_URL = 'https://api.octuvia.com/v1';

export function OctuviaConnectionCard() {
  const { showToast } = useToast();
  const [baseUrl, setBaseUrl] = useState(OCTUVIA_DEFAULT_URL);
  const [authType, setAuthType] = useState<'bearer' | 'api_key' | 'custom_header'>('bearer');
  const [authHeaderName, setAuthHeaderName] = useState('X-API-Key');
  const [apiKey, setApiKey] = useState('');
  const [hasToken, setHasToken] = useState(false);
  const [webhookSecret, setWebhookSecret] = useState('');
  const [hasWebhookSecret, setHasWebhookSecret] = useState(false);
  const [isEnabled, setIsEnabled] = useState(true);
  const [whatsappAccount, setWhatsappAccount] = useState<WhatsAppAccount | null>(null);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  const webhookUrl = `${window.location.origin}/admin/api/v1/public/webhooks/octuvia`;

  const load = useCallback(async () => {
    const res = await apiFetch<OctuviaConfigRes>('/admin/api/v1/settings/octuvia/config');
    if (!res.ok) return;
    setBaseUrl(res.data.baseUrl || OCTUVIA_DEFAULT_URL);
    setAuthType(res.data.authType || 'bearer');
    setAuthHeaderName(res.data.authHeaderName || 'X-API-Key');
    setHasToken(res.data.hasApiKey);
    setHasWebhookSecret(res.data.hasWebhookSecret);
    setIsEnabled(res.data.isEnabled);
    setWhatsappAccount(res.data.whatsappAccount ?? null);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!hasToken && !apiKey.trim()) {
      showToast({ variant: 'error', title: 'Ingresa el API Key / Token de Octuvia.' });
      return;
    }

    setSaving(true);
    try {
      const res = await apiFetch<OctuviaConfigRes>('/admin/api/v1/settings/octuvia/config', {
        method: 'PUT',
        body: JSON.stringify({
          baseUrl: baseUrl.trim() || OCTUVIA_DEFAULT_URL,
          authType,
          authHeaderName:
            authType === 'api_key' || authType === 'custom_header'
              ? authHeaderName.trim() || 'X-API-Key'
              : null,
          ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
          ...(webhookSecret.trim() ? { webhookSecret: webhookSecret.trim() } : {}),
          isEnabled,
          autoConnect: true,
        }),
      });

      if (!res.ok) {
        showToast({
          variant: 'error',
          title: 'Error guardando Octuvia',
          description: res.error.message,
        });
        return;
      }

      setHasToken(res.data.hasApiKey);
      setHasWebhookSecret(res.data.hasWebhookSecret);
      setWhatsappAccount(res.data.whatsappAccount ?? null);
      setApiKey('');
      setWebhookSecret('');

      showToast({
        variant: 'success',
        title: 'Conexión Octuvia guardada',
        description: res.data.syncDetail || 'Credenciales cifradas con AES-256-GCM.',
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleSyncAccount() {
    setSyncing(true);
    try {
      const res = await apiFetch<{
        reachable: boolean;
        detail: string;
        whatsappAccount: WhatsAppAccount;
      }>('/admin/api/v1/settings/octuvia/sync', { method: 'POST' });

      if (!res.ok) {
        showToast({
          variant: 'error',
          title: 'No se pudo sincronizar',
          description: res.error.message,
        });
        return;
      }

      setWhatsappAccount(res.data.whatsappAccount);
      showToast({
        variant: res.data.reachable ? 'success' : 'info',
        title: res.data.reachable ? 'Cuenta sincronizada' : 'Sin respuesta de Octuvia',
        description: res.data.detail,
      });
    } finally {
      setSyncing(false);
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
              Conecta la bandeja de Mensajes con Octuvia (auto-detección de cuenta, webhook y whsec).
            </div>
          </div>
        </div>

        <span
          className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-3 py-1 rounded-full border shrink-0"
          style={{
            backgroundColor:
              hasToken && isEnabled ? 'color-mix(in srgb, #10b981 14%, transparent)' : 'var(--bg-subtle)',
            color: hasToken && isEnabled ? '#059669' : 'var(--text-muted)',
            borderColor:
              hasToken && isEnabled ? 'color-mix(in srgb, #10b981 28%, transparent)' : 'var(--border-subtle)',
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
        {/* Connected WhatsApp Account Card */}
        <div
          className="rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-3"
          style={{
            borderColor: whatsappAccount?.connected
              ? 'color-mix(in srgb, #10b981 32%, transparent)'
              : 'var(--border-subtle)',
            backgroundColor: whatsappAccount?.connected
              ? 'color-mix(in srgb, #10b981 7%, transparent)'
              : 'var(--bg-canvas)',
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
              style={{
                backgroundColor: whatsappAccount?.connected
                  ? 'color-mix(in srgb, #10b981 18%, transparent)'
                  : 'var(--bg-subtle)',
                color: whatsappAccount?.connected ? '#059669' : 'var(--text-muted)',
              }}
            >
              <Smartphone className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-semibold truncate">
                  {whatsappAccount?.name ||
                    (whatsappAccount?.connected
                      ? 'Cuenta de WhatsApp conectada'
                      : hasToken
                        ? 'Cuenta de WhatsApp (lista para sincronizar)'
                        : 'Sin cuenta de WhatsApp conectada')}
                </span>
                {whatsappAccount?.connected && (
                  <span
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold"
                    style={{
                      backgroundColor: 'color-mix(in srgb, #10b981 16%, transparent)',
                      color: '#059669',
                    }}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    Conectada
                  </span>
                )}
              </div>
              <div className="text-[11px] mt-0.5 font-mono truncate" style={{ color: 'var(--text-muted)' }}>
                {whatsappAccount?.phone
                  ? whatsappAccount.phone
                  : whatsappAccount?.accountId
                    ? `ID: ${whatsappAccount.accountId}`
                    : hasToken
                      ? 'Pulsa «Sincronizar» o guarda tu API Key para autoconectar.'
                      : 'Ingresa tu API Key de Octuvia para detectar tu cuenta automáticamente.'}
                {whatsappAccount?.syncedAt && (
                  <span className="font-sans ml-2 opacity-75">
                    · Última sync: {new Date(whatsappAccount.syncedAt).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={!hasToken || syncing}
            onClick={() => void handleSyncAccount()}
            className="h-9 px-3.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50 hover:border-[var(--border-strong)]"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
            }}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'Sincronizando...' : 'Sincronizar'}</span>
          </button>
        </div>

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
              onChange={(e) => setAuthType(e.target.value as 'bearer' | 'api_key' | 'custom_header')}
              className="ui-select w-full h-10 rounded-full border px-3.5 text-sm outline-none"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-subtle)',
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

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <GlobalInputField
            label={hasToken ? 'Nuevo API Key / Token (vacío para conservar)' : 'API Key / Token de Octuvia'}
            type="password"
            placeholder={hasToken ? '••••••••••••••••' : 'Pega tu token de Octuvia'}
            value={apiKey}
            onChange={setApiKey}
            leadingIcon={<KeyRound className="w-4 h-4" />}
          />

          <GlobalInputField
            label={hasWebhookSecret ? 'Nuevo Webhook Secret (whsec_...)' : 'Webhook Secret (whsec_...)'}
            type="password"
            placeholder={hasWebhookSecret ? 'Configurado (vacío para conservar)' : 'whsec_...'}
            value={webhookSecret}
            onChange={setWebhookSecret}
            leadingIcon={<Lock className="w-4 h-4" />}
            hint="Se usa para verificar la firma HMAC-SHA256 de los webhooks entrantes."
          />
        </div>

        {/* Webhook URL */}
        <div
          className="rounded-2xl border p-3.5 space-y-2"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
              URL de Webhook entrante (configurar en Octuvia)
            </div>
            {hasWebhookSecret && (
              <span
                className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
                style={{
                  backgroundColor: 'color-mix(in srgb, #10b981 14%, transparent)',
                  color: '#059669',
                }}
              >
                whsec activo
              </span>
            )}
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              readOnly
              value={webhookUrl}
              onFocus={(e) => e.currentTarget.select()}
              className="flex-1 h-9 rounded-full border px-3.5 text-xs font-mono outline-none"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-primary)',
              }}
            />
            <button
              type="button"
              onClick={() => void handleCopyWebhook()}
              className="h-9 px-3.5 rounded-full border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 hover:border-[var(--border-strong)]"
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
          <Md3Switch
            label="Activar envío y recepción con Octuvia"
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
              <span>{saving ? 'Conectando...' : 'Guardar y conectar'}</span>
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
