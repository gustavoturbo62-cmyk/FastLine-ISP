import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle2,
  ChevronDown,
  Loader2,
  Plus,
  RefreshCw,
  Server,
  Signature,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type { MailAccountItem, MailPreferenceItem } from '@fastline/shared';
import { apiFetch } from '../../lib/api.js';
import {
  DEFAULT_SIGNATURE_DATA,
  MAIL_SIGNATURE_STYLES,
  decodeMailSignature,
  encodeMailSignature,
  renderMailSignatureHtml,
  type MailSignatureData,
} from '../../lib/mailSignatures.js';
import { NO_AUTOFILL_INPUT_PROPS, NO_AUTOFILL_SECRET_PROPS } from '../../lib/noAutofill.js';
import { useAuth } from '../../providers/AuthProvider.js';
import { useToast } from '../../providers/GlobalToastProvider.js';
import { useConfirm } from '../../providers/ConfirmModalProvider.js';
import { GlobalTabs, type GlobalTabItem } from '../GlobalTabs.js';
import { Md3Switch } from '../Md3Switch.js';

type SettingsTab = 'accounts' | 'preferences';

const TABS: ReadonlyArray<GlobalTabItem<SettingsTab>> = [
  { id: 'accounts', label: 'Cuentas SMTP / IMAP', icon: Server },
  { id: 'preferences', label: 'Firma y preferencias', icon: Signature },
];

const PROVIDER_PRESETS = {
  GMAIL: { smtpHost: 'smtp.gmail.com', smtpPort: 465, smtpSecure: true, imapHost: 'imap.gmail.com', imapPort: 993, imapSecure: true },
  OUTLOOK: { smtpHost: 'smtp.office365.com', smtpPort: 587, smtpSecure: false, imapHost: 'outlook.office365.com', imapPort: 993, imapSecure: true },
  SMTP_IMAP: { smtpHost: '', smtpPort: 465, smtpSecure: true, imapHost: '', imapPort: 993, imapSecure: true },
  CUSTOM: { smtpHost: '', smtpPort: 587, smtpSecure: false, imapHost: '', imapPort: 993, imapSecure: true },
} as const;

interface MailSettingsModalProps {
  open: boolean;
  onClose: () => void;
  accounts: MailAccountItem[];
  preference: MailPreferenceItem;
  onChanged: () => void;
}

const EMPTY_FORM = {
  label: '',
  emailAddress: '',
  senderName: '',
  provider: 'SMTP_IMAP' as 'SMTP_IMAP' | 'GMAIL' | 'OUTLOOK' | 'CUSTOM',
  isDefault: false,
  isEnabled: true,
  smtpHost: '',
  smtpPort: 465,
  smtpSecure: true,
  smtpUser: '',
  smtpPassword: '',
  imapEnabled: true,
  imapHost: '',
  imapPort: 993,
  imapSecure: true,
  imapUser: '',
  imapPassword: '',
  signatureHtml: '',
};

function getEmailDomain(email: string): string {
  const parts = email.trim().toLowerCase().split('@');
  return parts.length === 2 && parts[1].includes('.') ? parts[1] : '';
}

function getDefaultLabel(email: string): string {
  const local = email.trim().split('@')[0]?.replace(/[._-]+/g, ' ').trim() || '';
  return local ? local.charAt(0).toUpperCase() + local.slice(1) : '';
}

export function MailSettingsModal({
  open,
  onClose,
  accounts,
  preference,
  onChanged,
}: MailSettingsModalProps) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const { confirm } = useConfirm();

  const [tab, setTab] = useState<SettingsTab>('accounts');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);

  const [prefForm, setPrefForm] = useState<MailPreferenceItem>(preference);
  const [sigData, setSigData] = useState<MailSignatureData>(DEFAULT_SIGNATURE_DATA);
  const [savingPref, setSavingPref] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPrefForm(preference);
    const decoded = decodeMailSignature(preference.internalSignature, {
      fullName: preference.displayName || user?.fullName || '',
      role: user?.role?.name || '',
      company: user?.activeTenant?.name || 'FASTLINE',
      email: user?.email || '',
    });
    setSigData(decoded.data);
    setShowForm(false);
    setEditingId(null);
  }, [open, preference, user]);

  if (!open) return null;

  function applyPreset(provider: keyof typeof PROVIDER_PRESETS) {
    const p = PROVIDER_PRESETS[provider];
    const domain = getEmailDomain(form.emailAddress);
    const email = form.emailAddress.trim();
    const autoHost = provider === 'SMTP_IMAP' ? domain : p.smtpHost;
    setForm((prev) => ({
      ...prev,
      provider,
      smtpHost: autoHost || prev.smtpHost,
      smtpPort: p.smtpPort,
      smtpSecure: p.smtpSecure,
      smtpUser: prev.smtpUser || email,
      imapEnabled: provider !== 'CUSTOM' ? true : prev.imapEnabled,
      imapHost: (provider === 'SMTP_IMAP' ? domain : p.imapHost) || prev.imapHost,
      imapPort: p.imapPort,
      imapSecure: p.imapSecure,
      imapUser: prev.imapUser || email,
    }));
    if (provider === 'CUSTOM') setShowAdvanced(true);
  }

  function handleEmailChange(value: string) {
    const domain = getEmailDomain(value);
    const suggestedLabel = getDefaultLabel(value);
    setForm((prev) => {
      const next = { ...prev, emailAddress: value };
      const prevDomain = getEmailDomain(prev.emailAddress);
      const prevSuggestedLabel = getDefaultLabel(prev.emailAddress);

      if (!prev.label || prev.label === prevSuggestedLabel) {
        next.label = suggestedLabel;
      }
      if (!prev.smtpUser || prev.smtpUser === prev.emailAddress) {
        next.smtpUser = value.trim();
      }
      if (!prev.imapUser || prev.imapUser === prev.emailAddress) {
        next.imapUser = value.trim();
      }

      if (domain === 'gmail.com' || domain === 'googlemail.com') {
        Object.assign(next, PROVIDER_PRESETS.GMAIL, { provider: 'GMAIL', imapEnabled: true });
      } else if (['outlook.com', 'hotmail.com', 'live.com', 'office365.com'].includes(domain)) {
        Object.assign(next, PROVIDER_PRESETS.OUTLOOK, { provider: 'OUTLOOK', imapEnabled: true });
      } else if (domain && prev.provider === 'SMTP_IMAP') {
        if (!prev.smtpHost || prev.smtpHost === prevDomain) next.smtpHost = domain;
        if (!prev.imapHost || prev.imapHost === prevDomain) next.imapHost = domain;
        next.imapEnabled = true;
      }
      return next;
    });
  }

  function startNew() {
    setEditingId(null);
    setForm({ ...EMPTY_FORM, isDefault: accounts.length === 0 });
    setShowAdvanced(false);
    setShowForm(true);
  }

  function startEdit(acc: MailAccountItem) {
    setEditingId(acc.id);
    setForm({
      label: acc.label,
      emailAddress: acc.emailAddress,
      senderName: acc.senderName ?? '',
      provider: acc.provider === 'INTERNAL' ? 'CUSTOM' : acc.provider,
      isDefault: acc.isDefault,
      isEnabled: acc.isEnabled,
      smtpHost: acc.smtpHost,
      smtpPort: acc.smtpPort,
      smtpSecure: acc.smtpSecure,
      smtpUser: acc.smtpUser,
      smtpPassword: '',
      imapEnabled: acc.imapEnabled,
      imapHost: acc.imapHost ?? '',
      imapPort: acc.imapPort ?? 993,
      imapSecure: acc.imapSecure ?? true,
      imapUser: acc.imapUser ?? '',
      imapPassword: '',
      signatureHtml: acc.signatureHtml ?? '',
    });
    setShowAdvanced(acc.provider === 'CUSTOM');
    setShowForm(true);
  }

  async function saveAccount() {
    setSaving(true);
    const cleanEmail = form.emailAddress.trim();
    const domain = getEmailDomain(cleanEmail);
    const smtpHost = form.smtpHost.trim() || domain;
    const imapHost = form.imapHost.trim() || smtpHost;
    const smtpUser = form.smtpUser.trim() || cleanEmail;
    const imapUser = form.imapUser.trim() || smtpUser;
    const payload = {
      ...form,
      label: form.label.trim() || getDefaultLabel(cleanEmail) || cleanEmail,
      emailAddress: cleanEmail,
      smtpHost,
      smtpPort: Number(form.smtpPort) || 465,
      smtpUser,
      imapHost,
      imapPort: Number(form.imapPort) || 993,
      imapUser,
      smtpPassword: form.smtpPassword || undefined,
      imapPassword: form.imapPassword || undefined,
    };

    const res = editingId
      ? await apiFetch<MailAccountItem>(`/admin/api/v1/mail/accounts/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        })
      : await apiFetch<MailAccountItem>('/admin/api/v1/mail/accounts', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
    setSaving(false);

    if (res.ok) {
      const savedId = res.data?.id || editingId;
      showToast({
        variant: 'success',
        title: editingId ? 'Cuenta actualizada' : 'Cuenta agregada',
        description: savedId ? 'Probando conexión SMTP/IMAP...' : undefined,
      });
      setShowForm(false);
      setEditingId(null);
      onChanged();
      if (savedId) {
        setTestingId(savedId);
        const testRes = await apiFetch<{ ok: boolean; smtp: { ok: boolean; error?: string }; imap: { ok: boolean; error?: string } | null }>(
          `/admin/api/v1/mail/accounts/${savedId}/test`,
          { method: 'POST' },
        );
        setTestingId(null);
        if (testRes.ok && testRes.data.ok) {
          showToast({ variant: 'success', title: 'Conexión exitosa', description: 'Lista para enviar y recibir correos.' });
        } else {
          const msg = testRes.ok
            ? [
                !testRes.data.smtp.ok ? `SMTP: ${testRes.data.smtp.error}` : null,
                testRes.data.imap && !testRes.data.imap.ok ? `IMAP: ${testRes.data.imap.error}` : null,
              ]
                .filter(Boolean)
                .join(' · ')
            : testRes.error?.message;
          showToast({ variant: 'error', title: 'Revisar conexión', description: msg });
        }
        onChanged();
      }
    } else {
      showToast({
        variant: 'error',
        title: 'No se pudo guardar la cuenta',
        description: res.error?.message,
      });
    }
  }

  async function deleteAccount(acc: MailAccountItem) {
    const ok = await confirm({
      title: 'Eliminar cuenta de correo',
      description: `Se eliminará "${acc.label}" (${acc.emailAddress}) y sus credenciales cifradas.`,
      confirmLabel: 'Eliminar',
      destructive: true,
    });
    if (!ok) return;
    const res = await apiFetch(`/admin/api/v1/mail/accounts/${acc.id}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      showToast({ variant: 'success', title: 'Cuenta eliminada' });
      onChanged();
    } else {
      showToast({ variant: 'error', title: 'Error al eliminar', description: res.error?.message });
    }
  }

  async function testAccount(acc: MailAccountItem) {
    setTestingId(acc.id);
    const res = await apiFetch<{ ok: boolean; smtp: { ok: boolean; error?: string }; imap: { ok: boolean; error?: string } | null }>(
      `/admin/api/v1/mail/accounts/${acc.id}/test`,
      { method: 'POST' },
    );
    setTestingId(null);
    if (res.ok && res.data.ok) {
      showToast({ variant: 'success', title: 'Conexión exitosa', description: 'SMTP e IMAP responden correctamente.' });
    } else {
      const msg = res.ok
        ? [
            !res.data.smtp.ok ? `SMTP: ${res.data.smtp.error}` : null,
            res.data.imap && !res.data.imap.ok ? `IMAP: ${res.data.imap.error}` : null,
          ]
            .filter(Boolean)
            .join(' · ')
        : res.error?.message;
      showToast({ variant: 'error', title: 'Error de conexión', description: msg });
    }
    onChanged();
  }

  async function syncAccount(acc: MailAccountItem) {
    setSyncingId(acc.id);
    const res = await apiFetch<{ imported: number; totalChecked: number }>(
      `/admin/api/v1/mail/accounts/${acc.id}/sync`,
      { method: 'POST' },
    );
    setSyncingId(null);
    if (res.ok) {
      showToast({
        variant: 'success',
        title: 'Sincronización completa',
        description: `${res.data.imported} correo(s) nuevo(s) importado(s).`,
      });
      onChanged();
    } else {
      showToast({ variant: 'error', title: 'Error al sincronizar', description: res.error?.message });
    }
  }

  async function savePreferences() {
    setSavingPref(true);
    const encodedSig = encodeMailSignature(sigData);
    const res = await apiFetch('/admin/api/v1/mail/preferences', {
      method: 'PUT',
      body: JSON.stringify({
        ...prefForm,
        internalSignature: encodedSig,
      }),
    });
    setSavingPref(false);
    if (res.ok) {
      showToast({ variant: 'success', title: 'Firma y preferencias guardadas' });
      onChanged();
    } else {
      showToast({ variant: 'error', title: 'Error al guardar', description: res.error?.message });
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[999] flex items-end sm:items-center justify-center sm:p-4 bg-black/50 backdrop-blur-sm animate-md3-backdrop"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Configuración de correos"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-3xl max-h-[90dvh] flex flex-col rounded-t-3xl sm:rounded-3xl border overflow-hidden animate-md3-dialog"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
          boxShadow: 'var(--md3-elevation-3)',
        }}
      >
        <div
          className="px-5 py-4 border-b flex items-center justify-between gap-3 shrink-0"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="min-w-0">
            <h2 className="text-sm font-semibold">Configuración de tu buzón</h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              Aislada por tu usuario y tenant activo. Las contraseñas se cifran con AES-256-GCM.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-full inline-flex items-center justify-center hover:bg-[var(--bg-subtle)] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 pt-3 shrink-0">
          <GlobalTabs tabs={TABS} activeTab={tab} onChange={setTab} ariaLabel="Opciones de correo" />
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {tab === 'accounts' && !showForm && (
            <>
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                  {accounts.length} cuenta(s) externa(s) vinculada(s)
                </span>
                <button
                  type="button"
                  onClick={startNew}
                  className="h-9 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--brand-primary)',
                    color: 'var(--brand-primary-foreground)',
                  }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Vincular cuenta</span>
                </button>
              </div>

              {accounts.length === 0 ? (
                <div
                  className="rounded-2xl border p-8 text-center"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                >
                  <Server className="w-8 h-8 mx-auto mb-2 opacity-40" />
                  <p className="text-sm font-medium">Solo buzón interno activo</p>
                  <p className="text-xs mt-1 max-w-sm mx-auto" style={{ color: 'var(--text-muted)' }}>
                    Conecta tu Gmail, Outlook o servidor SMTP/IMAP corporativo para enviar y recibir correos externos desde este mismo módulo.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {accounts.map((acc) => (
                    <div
                      key={acc.id}
                      className="rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold truncate">{acc.label}</span>
                          {acc.isDefault && (
                            <span
                              className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
                              style={{ backgroundColor: 'var(--md3-accent-container)', color: 'var(--brand-accent)' }}
                            >
                              Predeterminada
                            </span>
                          )}
                          {acc.lastTestOk === true && (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          )}
                          {acc.lastTestOk === false && (
                            <XCircle className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--brand-danger)' }} />
                          )}
                        </div>
                        <div className="text-xs mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>
                          {acc.emailAddress} · SMTP {acc.smtpHost}:{acc.smtpPort}
                          {acc.imapEnabled ? ` · IMAP ${acc.imapHost}` : ''}
                        </div>
                        {(acc.lastTestError || acc.lastSyncError) && (
                          <div className="text-[11px] mt-1 leading-snug break-words" style={{ color: 'var(--brand-danger)' }}>
                            {acc.lastTestError || acc.lastSyncError}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                        <button
                          type="button"
                          onClick={() => void testAccount(acc)}
                          disabled={testingId === acc.id}
                          className="h-8 px-3 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer hover:bg-[var(--bg-surface)]"
                          style={{ borderColor: 'var(--border-subtle)' }}
                        >
                          {testingId === acc.id && <Loader2 className="w-3 h-3 animate-spin" />}
                          <span>Probar</span>
                        </button>
                        {acc.imapEnabled && (
                          <button
                            type="button"
                            onClick={() => void syncAccount(acc)}
                            disabled={syncingId === acc.id}
                            className="h-8 px-3 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer hover:bg-[var(--bg-surface)]"
                            style={{ borderColor: 'var(--border-subtle)' }}
                          >
                            <RefreshCw className={`w-3 h-3 ${syncingId === acc.id ? 'animate-spin' : ''}`} />
                            <span>Sincronizar</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => startEdit(acc)}
                          className="h-8 px-3 rounded-full border text-xs font-medium cursor-pointer hover:bg-[var(--bg-surface)]"
                          style={{ borderColor: 'var(--border-subtle)' }}
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteAccount(acc)}
                          aria-label="Eliminar cuenta"
                          className="h-8 w-8 rounded-full inline-flex items-center justify-center hover:bg-[var(--md3-danger-container)] cursor-pointer"
                          style={{ color: 'var(--brand-danger)' }}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {tab === 'accounts' && showForm && (
            <form
              autoComplete="off"
              onSubmit={(e) => {
                e.preventDefault();
                void saveAccount();
              }}
              className="space-y-4"
            >
              <div className="flex flex-wrap gap-2">
                {(['GMAIL', 'OUTLOOK', 'SMTP_IMAP', 'CUSTOM'] as const).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className="h-8 px-3.5 rounded-full text-xs font-medium border cursor-pointer transition-colors"
                    style={{
                      backgroundColor: form.provider === preset ? 'var(--md3-accent-container)' : 'transparent',
                      borderColor: form.provider === preset ? 'var(--brand-accent)' : 'var(--border-subtle)',
                      color: form.provider === preset ? 'var(--brand-accent)' : 'var(--text-muted)',
                    }}
                  >
                    {preset === 'GMAIL' ? 'Gmail' : preset === 'OUTLOOK' ? 'Outlook / 365' : preset === 'SMTP_IMAP' ? 'cPanel / SSL' : 'Personalizado'}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1 min-w-0">
                  <label className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>Correo electrónico</label>
                  <input
                    type="email"
                    required
                    {...NO_AUTOFILL_INPUT_PROPS}
                    value={form.emailAddress}
                    onChange={(e) => handleEmailChange(e.target.value)}
                    placeholder="contabilidad@fastline.pe"
                    className="ui-input w-full h-10 px-3 rounded-xl border text-sm"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                  />
                </div>
                <div className="space-y-1 min-w-0">
                  <label className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                    {form.provider === 'GMAIL' ? 'Contraseña de aplicación' : 'Contraseña del correo'}
                  </label>
                  <input
                    type="password"
                    {...NO_AUTOFILL_SECRET_PROPS}
                    required={!editingId}
                    value={form.smtpPassword}
                    onChange={(e) => setForm((p) => ({ ...p, smtpPassword: e.target.value }))}
                    placeholder={editingId ? 'Dejar vacío para conservar' : '••••••••'}
                    className="ui-input w-full h-10 px-3 rounded-xl border text-sm"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                  />
                </div>
              </div>

              <div className="space-y-1 min-w-0">
                <label className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>Nombre o etiqueta (opcional)</label>
                <input
                  type="text"
                  {...NO_AUTOFILL_INPUT_PROPS}
                  value={form.label}
                  onChange={(e) => setForm((p) => ({ ...p, label: e.target.value }))}
                  placeholder="Ej. Contabilidad"
                  className="ui-input w-full h-10 px-3 rounded-xl border text-sm"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                />
              </div>

              <div
                className="rounded-2xl border px-4 py-3 text-xs flex items-center justify-between gap-3 cursor-pointer"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                onClick={() => setShowAdvanced((v) => !v)}
              >
                <div className="min-w-0">
                  <span className="font-semibold">Servidor detectado automáticamente</span>
                  <span className="ml-2" style={{ color: 'var(--text-muted)' }}>
                    {form.smtpHost || getEmailDomain(form.emailAddress) || 'Escribe tu correo'} · SMTP {form.smtpPort}
                    {form.imapEnabled ? ` · IMAP ${form.imapPort}` : ''}
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 shrink-0 font-medium" style={{ color: 'var(--brand-accent)' }}>
                  <span>{showAdvanced ? 'Ocultar' : 'Avanzado'}</span>
                  <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showAdvanced ? 'rotate-180' : ''}`} />
                </span>
              </div>

              {showAdvanced && (
                <>
                  <div className="rounded-2xl border p-4 space-y-3" style={{ borderColor: 'var(--border-subtle)' }}>
                    <div className="text-xs font-semibold">Servidor de salida (SMTP)</div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <input
                        type="text"
                        required
                        {...NO_AUTOFILL_INPUT_PROPS}
                        value={form.smtpHost}
                        onChange={(e) => setForm((p) => ({ ...p, smtpHost: e.target.value }))}
                        placeholder="fastline.pe"
                        className="sm:col-span-2 w-full h-10 px-3 rounded-xl border text-sm"
                        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                      />
                      <input
                        type="number"
                        required
                        value={form.smtpPort}
                        onChange={(e) => {
                          const port = Number(e.target.value);
                          setForm((p) => ({
                            ...p,
                            smtpPort: port,
                            smtpSecure: port === 465 ? true : port === 587 || port === 25 ? false : p.smtpSecure,
                          }));
                        }}
                        placeholder="465"
                        className="w-full h-10 px-3 rounded-xl border text-sm tabular-nums"
                        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                      />
                    </div>
                    <input
                      type="text"
                      required
                      {...NO_AUTOFILL_INPUT_PROPS}
                      value={form.smtpUser}
                      onChange={(e) => setForm((p) => ({ ...p, smtpUser: e.target.value }))}
                      placeholder="Usuario SMTP (por defecto tu correo)"
                      className="w-full h-10 px-3 rounded-xl border text-sm"
                      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                    />
                    <Md3Switch
                      checked={form.smtpSecure}
                      onChange={(v) => setForm((p) => ({ ...p, smtpSecure: v }))}
                      label="SSL/TLS directo (puerto 465)"
                    />
                  </div>

                  <div className="rounded-2xl border p-4 space-y-3" style={{ borderColor: 'var(--border-subtle)' }}>
                    <Md3Switch
                      checked={form.imapEnabled}
                      onChange={(v) => setForm((p) => ({ ...p, imapEnabled: v }))}
                      label="Sincronización de entrada (IMAP)"
                    />
                    {form.imapEnabled && (
                      <>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <input
                            type="text"
                            {...NO_AUTOFILL_INPUT_PROPS}
                            value={form.imapHost}
                            onChange={(e) => setForm((p) => ({ ...p, imapHost: e.target.value }))}
                            placeholder="fastline.pe"
                            className="sm:col-span-2 w-full h-10 px-3 rounded-xl border text-sm"
                            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                          />
                          <input
                            type="number"
                            value={form.imapPort}
                            onChange={(e) => setForm((p) => ({ ...p, imapPort: Number(e.target.value) }))}
                            placeholder="993"
                            className="w-full h-10 px-3 rounded-xl border text-sm tabular-nums"
                            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                          />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <input
                            type="text"
                            {...NO_AUTOFILL_INPUT_PROPS}
                            value={form.imapUser}
                            onChange={(e) => setForm((p) => ({ ...p, imapUser: e.target.value }))}
                            placeholder="Usuario IMAP (por defecto tu correo)"
                            className="w-full h-10 px-3 rounded-xl border text-sm"
                            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                          />
                          <input
                            type="password"
                            {...NO_AUTOFILL_SECRET_PROPS}
                            value={form.imapPassword}
                            onChange={(e) => setForm((p) => ({ ...p, imapPassword: e.target.value }))}
                            placeholder="Vacío = usa misma clave SMTP"
                            className="w-full h-10 px-3 rounded-xl border text-sm"
                            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                          />
                        </div>
                      </>
                    )}
                  </div>
                </>
              )}

              <div className="space-y-1">
                <label className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>Firma de esta cuenta</label>
                <textarea
                  rows={3}
                  value={form.signatureHtml}
                  onChange={(e) => setForm((p) => ({ ...p, signatureHtml: e.target.value }))}
                  placeholder="Saludos cordiales,&#10;Tu Nombre — Área de Soporte"
                  className="w-full px-3 py-2 rounded-xl border text-sm outline-none"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                />
              </div>

              <Md3Switch
                checked={form.isDefault}
                onChange={(v) => setForm((p) => ({ ...p, isDefault: v }))}
                label="Usar como cuenta predeterminada al redactar"
              />

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="h-9 px-4 rounded-full border text-xs font-medium cursor-pointer"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-9 px-5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  style={{ backgroundColor: 'var(--brand-primary)', color: 'var(--brand-primary-foreground)' }}
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{editingId ? 'Guardar cambios' : 'Agregar cuenta'}</span>
                </button>
              </div>
            </form>
          )}

          {tab === 'preferences' && (
            <div className="space-y-5">
              {/* General settings */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1 min-w-0">
                  <label className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                    Nombre visible en correos internos
                  </label>
                  <input
                    type="text"
                    {...NO_AUTOFILL_INPUT_PROPS}
                    value={prefForm.displayName ?? ''}
                    onChange={(e) => setPrefForm((p) => ({ ...p, displayName: e.target.value }))}
                    placeholder="Tu nombre"
                    className="w-full h-10 px-3 rounded-xl border text-sm min-w-0"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                  />
                </div>
                <div className="flex items-end min-w-0">
                  <div className="w-full">
                    <Md3Switch
                      checked={prefForm.autoMarkRead}
                      onChange={(v) => setPrefForm((p) => ({ ...p, autoMarkRead: v }))}
                      label="Marcar como leído al abrir"
                    />
                  </div>
                </div>
              </div>

              {/* 6 Signature Style Picker */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold">Elige un estilo de firma (6 plantillas)</span>
                  <div className="flex items-center gap-1.5">
                    {['#0070F3', '#059669', '#6D28D9', '#B45309', '#BE123C', '#0F172A'].map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setSigData((p) => ({ ...p, accentColor: hex }))}
                        aria-label={`Color ${hex}`}
                        className={`w-5 h-5 rounded-full cursor-pointer transition-transform ${
                          sigData.accentColor === hex ? 'scale-115 ring-2 ring-offset-1 ring-[var(--brand-accent)]' : 'opacity-80 hover:opacity-100'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                    <input
                      type="color"
                      value={sigData.accentColor}
                      onChange={(e) => setSigData((p) => ({ ...p, accentColor: e.target.value }))}
                      className="w-6 h-6 rounded-full cursor-pointer border-0 bg-transparent p-0"
                      title="Color personalizado"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {MAIL_SIGNATURE_STYLES.map((st, idx) => {
                    const active = sigData.style === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setSigData((p) => ({ ...p, style: st.id }))}
                        className="rounded-2xl border p-3 text-left transition-all cursor-pointer active:scale-[0.98]"
                        style={{
                          borderColor: active ? 'var(--brand-accent)' : 'var(--border-subtle)',
                          backgroundColor: active ? 'var(--md3-accent-container)' : 'var(--bg-canvas)',
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold truncate">{idx + 1}. {st.name}</span>
                          {active && (
                            <span
                              className="w-4 h-4 rounded-full inline-flex items-center justify-center text-[10px] font-bold shrink-0"
                              style={{ backgroundColor: 'var(--brand-accent)', color: '#fff' }}
                            >
                              ✓
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] mt-1 leading-snug" style={{ color: 'var(--text-muted)' }}>
                          {st.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Editable signature fields */}
              <div className="rounded-2xl border p-4 space-y-3" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}>
                <div className="text-xs font-semibold">Datos de tu firma</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    {...NO_AUTOFILL_INPUT_PROPS}
                    value={sigData.fullName}
                    onChange={(e) => setSigData((p) => ({ ...p, fullName: e.target.value }))}
                    placeholder="Nombre completo"
                    className="w-full h-10 px-3 rounded-xl border text-sm min-w-0"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                  />
                  <input
                    type="text"
                    {...NO_AUTOFILL_INPUT_PROPS}
                    value={sigData.role}
                    onChange={(e) => setSigData((p) => ({ ...p, role: e.target.value }))}
                    placeholder="Cargo o área (ej. Soporte Técnico)"
                    className="w-full h-10 px-3 rounded-xl border text-sm min-w-0"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                  />
                  <input
                    type="text"
                    {...NO_AUTOFILL_INPUT_PROPS}
                    value={sigData.company}
                    onChange={(e) => setSigData((p) => ({ ...p, company: e.target.value }))}
                    placeholder="Empresa / Tenant"
                    className="w-full h-10 px-3 rounded-xl border text-sm min-w-0"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                  />
                  <input
                    type="text"
                    inputMode="email"
                    {...NO_AUTOFILL_SECRET_PROPS}
                    value={sigData.email}
                    onChange={(e) => setSigData((p) => ({ ...p, email: e.target.value }))}
                    placeholder="Correo visible en firma"
                    className="w-full h-10 px-3 rounded-xl border text-sm min-w-0"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                  />
                  <input
                    type="text"
                    {...NO_AUTOFILL_INPUT_PROPS}
                    value={sigData.phone}
                    onChange={(e) => setSigData((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="Teléfono / WhatsApp"
                    className="w-full h-10 px-3 rounded-xl border text-sm min-w-0"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                  />
                  <input
                    type="text"
                    {...NO_AUTOFILL_INPUT_PROPS}
                    value={sigData.website}
                    onChange={(e) => setSigData((p) => ({ ...p, website: e.target.value }))}
                    placeholder="Sitio web (ej. fastline.com)"
                    className="w-full h-10 px-3 rounded-xl border text-sm min-w-0"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                  />
                  <input
                    type="text"
                    {...NO_AUTOFILL_INPUT_PROPS}
                    value={sigData.address}
                    onChange={(e) => setSigData((p) => ({ ...p, address: e.target.value }))}
                    placeholder="Dirección o ciudad (opcional)"
                    className="sm:col-span-2 w-full h-10 px-3 rounded-xl border text-sm min-w-0"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                  />
                  <input
                    type="text"
                    {...NO_AUTOFILL_INPUT_PROPS}
                    value={sigData.note}
                    onChange={(e) => setSigData((p) => ({ ...p, note: e.target.value }))}
                    placeholder="Nota legal o despedida (opcional)"
                    className="sm:col-span-2 w-full h-10 px-3 rounded-xl border text-sm min-w-0"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
                  />
                </div>
              </div>

              {/* Live Preview */}
              <div className="space-y-2">
                <div className="text-xs font-semibold">Vista previa en tiempo real</div>
                <div
                  className="rounded-2xl border p-4 bg-white overflow-x-auto"
                  style={{ borderColor: 'var(--border-subtle)' }}
                  dangerouslySetInnerHTML={{ __html: renderMailSignatureHtml(sigData) }}
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => void savePreferences()}
                  disabled={savingPref}
                  className="h-10 px-5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  style={{ backgroundColor: 'var(--brand-primary)', color: 'var(--brand-primary-foreground)' }}
                >
                  {savingPref && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Guardar firma y preferencias</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
