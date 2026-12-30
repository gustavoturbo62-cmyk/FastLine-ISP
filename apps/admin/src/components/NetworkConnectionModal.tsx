import { useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, Plus, Router, Server, X } from 'lucide-react';
import { apiFetch } from '../lib/api.js';
import { useAuth } from '../providers/AuthProvider.js';
import { useToast } from '../providers/GlobalToastProvider.js';

type NetworkKind = 'mikrotik' | 'smartolt';

interface NetworkConnectionModalProps {
  open: boolean;
  initialKind?: NetworkKind;
  onClose: () => void;
  onCreated: (kind: NetworkKind) => void;
}

export function NetworkConnectionModal({
  open,
  initialKind = 'mikrotik',
  onClose,
  onCreated,
}: NetworkConnectionModalProps) {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [kind, setKind] = useState<NetworkKind>(initialKind);
  const [name, setName] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [apiSecret, setApiSecret] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const tenantId = user?.activeTenant?.id ?? null;
  const tenantName = user?.activeTenant?.name ?? 'Tenant actual';

  function switchKind(next: NetworkKind) {
    setKind(next);
    setError(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const cleanName = name.trim();
    const cleanUrl = baseUrl.trim();
    if (!cleanName || !cleanUrl) {
      setError('Completa el nombre y la URL / IP del equipo.');
      return;
    }

    const slugBase = cleanName
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 28);
    const slug = `${kind}-${slugBase || 'device'}-${Date.now().toString(36).slice(-4)}`;

    setSaving(true);
    try {
      const res = await apiFetch('/admin/api/v1/settings/api-connections', {
        method: 'POST',
        body: JSON.stringify({
          slug,
          name: cleanName,
          type: 'CUSTOM',
          baseUrl: cleanUrl,
          authType: kind === 'mikrotik' ? 'basic' : 'api_key',
          authHeaderName: kind === 'smartolt' ? 'X-Token' : null,
          apiKey: apiKey.trim() || undefined,
          apiSecret: kind === 'mikrotik' ? apiSecret.trim() || undefined : undefined,
          extraConfig: {
            networkKind: kind,
            ...(tenantId ? { tenantId } : {}),
          },
          isEnabled: true,
        }),
      });

      if (res.ok) {
        showToast({
          variant: 'success',
          title: kind === 'mikrotik' ? 'Router MikroTik agregado' : 'SmartOLT agregado',
          description: `${cleanName} vinculado a ${tenantName}.`,
        });
        setName('');
        setBaseUrl('');
        setApiKey('');
        setApiSecret('');
        onCreated(kind);
        onClose();
      } else {
        setError(res.error.message || 'No se pudo guardar la conexión.');
      }
    } finally {
      setSaving(false);
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm animate-md3-backdrop"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-[1.75rem] border overflow-hidden animate-md3-dialog"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--md3-elevation-3)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="px-5 py-4 border-b flex items-center justify-between gap-3"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-semibold">Agregar conexión de red</h2>
            <p className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
              Se vinculará exclusivamente al tenant <strong>{tenantName}</strong>.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full border inline-flex items-center justify-center cursor-pointer shrink-0 hover:bg-[var(--bg-subtle)]"
            style={{ borderColor: 'var(--border-subtle)' }}
            aria-label="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Kind Switcher */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => switchKind('mikrotik')}
              className="h-11 px-3 rounded-2xl border inline-flex items-center justify-center gap-2 text-xs font-semibold cursor-pointer transition-all"
              style={{
                borderColor: kind === 'mikrotik' ? 'var(--brand-accent)' : 'var(--border-subtle)',
                backgroundColor:
                  kind === 'mikrotik'
                    ? 'color-mix(in srgb, var(--brand-accent) 12%, var(--bg-surface))'
                    : 'var(--bg-canvas)',
                color: kind === 'mikrotik' ? 'var(--brand-accent)' : 'var(--text-primary)',
              }}
            >
              <Router className="w-4 h-4" />
              <span>MikroTik (RouterOS)</span>
            </button>
            <button
              type="button"
              onClick={() => switchKind('smartolt')}
              className="h-11 px-3 rounded-2xl border inline-flex items-center justify-center gap-2 text-xs font-semibold cursor-pointer transition-all"
              style={{
                borderColor: kind === 'smartolt' ? '#7c3aed' : 'var(--border-subtle)',
                backgroundColor:
                  kind === 'smartolt'
                    ? 'color-mix(in srgb, #7c3aed 12%, var(--bg-surface))'
                    : 'var(--bg-canvas)',
                color: kind === 'smartolt' ? '#7c3aed' : 'var(--text-primary)',
              }}
            >
              <Server className="w-4 h-4" />
              <span>SmartOLT (OLT)</span>
            </button>
          </div>

          {error && (
            <div
              className="rounded-xl border px-3 py-2 text-xs"
              style={{
                borderColor: 'var(--brand-danger)',
                backgroundColor: 'var(--md3-danger-container)',
                color: 'var(--brand-danger)',
              }}
            >
              {error}
            </div>
          )}

          <div className="space-y-3">
            <div className="space-y-1">
              <label className="block text-xs font-semibold">Nombre del equipo *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={
                  kind === 'mikrotik' ? 'Ej: MikroTik Nodo Principal' : 'Ej: SmartOLT Sede Norte'
                }
                className="w-full h-10 px-3.5 rounded-xl border text-xs outline-none focus:border-[var(--brand-accent)]"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold">
                {kind === 'mikrotik' ? 'Host / IP y Puerto *' : 'URL base de SmartOLT *'}
              </label>
              <input
                type="text"
                required
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder={
                  kind === 'mikrotik'
                    ? 'Ej: 192.168.88.1:8728 o https://ip/rest'
                    : 'Ej: https://tuempresa.smartolt.com'
                }
                className="w-full h-10 px-3.5 rounded-xl border text-xs font-mono outline-none focus:border-[var(--brand-accent)]"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
              />
            </div>

            {kind === 'mikrotik' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold">Usuario API</label>
                  <input
                    type="text"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder="Ej: fastline-api"
                    className="w-full h-10 px-3.5 rounded-xl border text-xs outline-none focus:border-[var(--brand-accent)]"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold">Contraseña API</label>
                  <input
                    type="password"
                    value={apiSecret}
                    onChange={(e) => setApiSecret(e.target.value)}
                    placeholder="••••••••"
                    className="w-full h-10 px-3.5 rounded-xl border text-xs outline-none focus:border-[var(--brand-accent)]"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-1">
                <label className="block text-xs font-semibold">API Key / X-Token de SmartOLT</label>
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="Pega el token API de SmartOLT..."
                  className="w-full h-10 px-3.5 rounded-xl border text-xs font-mono outline-none focus:border-[var(--brand-accent)]"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                />
              </div>
            )}
          </div>

          <div
            className="pt-3 border-t flex items-center justify-end gap-2"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-full border text-xs font-semibold cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="h-9 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              style={{
                backgroundColor: 'var(--brand-primary)',
                color: 'var(--brand-primary-foreground)',
              }}
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Plus className="w-3.5 h-3.5" />
              )}
              <span>{saving ? 'Guardando...' : 'Guardar conexión'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
