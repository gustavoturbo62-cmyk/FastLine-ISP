import { useCallback, useEffect, useState } from 'react';
import { Copy, Loader2, Save, ShieldAlert, Terminal } from 'lucide-react';
import type { NetworkSuspensionPolicyItem } from '@fastline/shared';
import { apiFetch } from '../../lib/api.js';
import { useAuth } from '../../providers/AuthProvider.js';
import { useToast } from '../../providers/GlobalToastProvider.js';
import { GlobalContentModal } from '../GlobalContentModal.js';
import { GlobalInputField } from '../GlobalInputField.js';
import { GlobalNumberField } from '../GlobalNumberField.js';
import { Md3Switch } from '../Md3Switch.js';

const DEFAULT_POLICY: NetworkSuspensionPolicyItem = {
  uploadLimitKbps: 64,
  downloadLimitKbps: 64,
  redirectUrl: null,
  pageTitleHtml: 'Servicio Suspendido',
  pageMessageHtml:
    'Tu servicio se encuentra temporalmente suspendido por saldo pendiente. Realiza tu pago y envía tu comprobante para reconectar de inmediato.',
  autoSuspendEnabled: false,
  graceDays: 3,
  qosControlEnabled: false,
  speedtestSpeedtest: false,
  speedtestNperf: false,
  speedtestFast: false,
};

export function SuspensionPolicyModal({
  open,
  onClose,
  selectedRouterId,
}: {
  open: boolean;
  onClose: () => void;
  selectedRouterId?: string;
}) {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [policy, setPolicy] = useState<NetworkSuspensionPolicyItem>(DEFAULT_POLICY);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [applying, setApplying] = useState(false);
  const [script, setScript] = useState('');

  const tenantSlug = user?.activeTenant?.slug || 'default';
  const defaultPortalUrl = `${window.location.origin}/admin/corte/${tenantSlug}`;

  const load = useCallback(async () => {
    setLoading(true);
    const res = await apiFetch<{ policy: NetworkSuspensionPolicyItem }>(
      '/admin/api/v1/network/suspension-policy',
    );
    if (res.ok) setPolicy(res.data.policy);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (open) {
      setScript('');
      void load();
    }
  }, [open, load]);

  async function handleSave() {
    setSaving(true);
    try {
      const res = await apiFetch<{ policy: NetworkSuspensionPolicyItem }>(
        '/admin/api/v1/network/suspension-policy',
        {
          method: 'PUT',
          body: JSON.stringify(policy),
        },
      );
      if (res.ok) {
        setPolicy(res.data.policy);
        showToast({ variant: 'success', title: 'Política de suspensión y QoS guardada' });
      } else {
        showToast({ variant: 'error', title: 'Error', description: res.error.message });
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleRouterAction(mode: 'script' | 'apply') {
    if (!selectedRouterId) {
      showToast({ variant: 'error', title: 'Selecciona un router MikroTik primero' });
      return;
    }
    setApplying(true);
    try {
      const res = await apiFetch<{ script: string; message?: string }>(
        `/admin/api/v1/network/suspension-policy/apply-router/${selectedRouterId}`,
        {
          method: 'POST',
          body: JSON.stringify({ mode }),
        },
      );
      if (res.ok) {
        setScript(res.data.script);
        showToast({
          variant: 'success',
          title: mode === 'apply' ? 'Perfil FASTLINE_CORTE aplicado' : 'Script generado',
          description: res.data.message,
        });
      } else {
        showToast({ variant: 'error', title: 'Error MikroTik', description: res.error.message });
      }
    } finally {
      setApplying(false);
    }
  }

  return (
    <GlobalContentModal
      open={open}
      onClose={onClose}
      title="Política de Suspensión, Portal Cautivo y QoS"
    >
      {loading ? (
        <div className="py-8 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
          Cargando configuración...
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <GlobalNumberField
              label="Subida corte (Kbps)"
              value={policy.uploadLimitKbps}
              min={1}
              max={100000}
              onChange={(v) => setPolicy((p) => ({ ...p, uploadLimitKbps: v }))}
            />
            <GlobalNumberField
              label="Bajada corte (Kbps)"
              value={policy.downloadLimitKbps}
              min={1}
              max={100000}
              onChange={(v) => setPolicy((p) => ({ ...p, downloadLimitKbps: v }))}
            />
            <GlobalNumberField
              label="Días de gracia"
              value={policy.graceDays}
              min={0}
              max={90}
              onChange={(v) => setPolicy((p) => ({ ...p, graceDays: v }))}
            />
          </div>

          <GlobalInputField
            label="URL de portal de suspensión (opcional)"
            value={policy.redirectUrl || ''}
            onChange={(v) => setPolicy((p) => ({ ...p, redirectUrl: v || null }))}
            placeholder={defaultPortalUrl}
          />
          <div className="flex items-center justify-between gap-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
            <span className="truncate">Portal incluido: {defaultPortalUrl}</span>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(defaultPortalUrl);
                showToast({ variant: 'success', title: 'URL del portal copiada' });
              }}
              className="inline-flex items-center gap-1 font-semibold shrink-0 cursor-pointer"
              style={{ color: 'var(--brand-accent)' }}
            >
              <Copy className="w-3 h-3" /> Copiar
            </button>
          </div>

          <GlobalInputField
            label="Título de aviso (HTML simple)"
            value={policy.pageTitleHtml}
            onChange={(v) => setPolicy((p) => ({ ...p, pageTitleHtml: v }))}
          />

          <div>
            <label className="block text-xs font-medium mb-1">Mensaje al cliente suspendido</label>
            <textarea
              rows={3}
              value={policy.pageMessageHtml}
              onChange={(e) => setPolicy((p) => ({ ...p, pageMessageHtml: e.target.value }))}
              className="w-full p-3 rounded-xl border text-xs"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          {/* QoS global */}
          <div
            className="rounded-2xl border p-3.5 space-y-2.5"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
          >
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5" style={{ color: 'var(--brand-accent)' }} />
                Calidad de servicio (QoS) — Pruebas de velocidad
              </div>
              <Md3Switch
                label="Control QoS de speedtests"
                checked={policy.qosControlEnabled}
                onChange={(v) => setPolicy((p) => ({ ...p, qosControlEnabled: v }))}
              />
            </div>
            {policy.qosControlEnabled && (
              <div className="grid grid-cols-3 gap-2 pt-1 text-xs">
                {[
                  { key: 'speedtestSpeedtest', label: 'Speedtest' },
                  { key: 'speedtestNperf', label: 'nPerf' },
                  { key: 'speedtestFast', label: 'Fast / Netflix' },
                ].map((item) => (
                  <label key={item.key} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean((policy as any)[item.key])}
                      onChange={(e) =>
                        setPolicy((p) => ({ ...p, [item.key]: e.target.checked }))
                      }
                    />
                    {item.label}
                  </label>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs font-semibold">Corte automático por morosidad</div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Aplica al vencer el recibo + días de gracia.
              </div>
            </div>
            <Md3Switch
              label="Corte automático por morosidad"
              checked={policy.autoSuspendEnabled}
              onChange={(v) => setPolicy((p) => ({ ...p, autoSuspendEnabled: v }))}
            />
          </div>

          {script && (
            <pre
              className="p-3 rounded-2xl border text-[11px] font-mono overflow-x-auto max-h-40"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
            >
              {script}
            </pre>
          )}

          <div className="flex flex-wrap justify-between gap-2 pt-2">
            <div className="flex gap-2">
              <button
                type="button"
                disabled={applying}
                onClick={() => void handleRouterAction('script')}
                className="h-10 px-3.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <Terminal className="w-3.5 h-3.5" />
                Ver Script
              </button>
              <button
                type="button"
                disabled={applying || !selectedRouterId}
                onClick={() => void handleRouterAction('apply')}
                className="h-10 px-3.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                style={{ borderColor: 'var(--brand-accent)', color: 'var(--brand-accent)' }}
              >
                {applying && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Aplicar en MikroTik
              </button>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="h-10 px-5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              style={{ backgroundColor: 'var(--brand-primary)', color: 'var(--brand-primary-foreground)' }}
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              Guardar Política
            </button>
          </div>
        </div>
      )}
    </GlobalContentModal>
  );
}
