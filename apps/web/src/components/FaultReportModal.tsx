import { useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, CheckCircle2, Loader2, Send, Wrench, X } from 'lucide-react';
import { useBranding } from '../providers/BrandingProvider.js';
import { useLockBodyScroll } from '../lib/useLockBodyScroll.js';
import { trackEvent } from '../lib/analytics.js';

interface FaultReportModalProps {
  open: boolean;
  onClose: () => void;
}

const ISSUE_TYPES = [
  'Sin conexión a internet',
  'Internet lento o intermitente',
  'Luz roja (LOS) en router',
  'Problemas con WiFi',
  'Otro inconveniente',
];

export function FaultReportModal({ open, onClose }: FaultReportModalProps) {
  const { catalog, tenantSlug } = useBranding();
  useLockBodyScroll(open);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [dni, setDni] = useState('');
  const [zone, setZone] = useState('');
  const [issueType, setIssueType] = useState(ISSUE_TYPES[0]);
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ticket, setTicket] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const res = await fetch('/admin/api/v1/public/faults', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: fullName.trim(),
          phone: phone.trim(),
          dni: dni.trim() || undefined,
          zone: zone.trim() || undefined,
          issueType,
          description: description.trim(),
          tenantSlug: tenantSlug || undefined,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setError(json?.error?.message || 'No se pudo enviar el reporte.');
        return;
      }
      setTicket(json.data?.ticket || 'AVR-OK');
      trackEvent('report_fault', { issue_type: issueType });
    } catch {
      setError('No se pudo conectar con el servidor. Intenta nuevamente.');
    } finally {
      setLoading(false);
    }
  };

  const resetAndClose = () => {
    setFullName('');
    setPhone('');
    setDni('');
    setZone('');
    setDescription('');
    setTicket(null);
    setError(null);
    onClose();
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="fault-modal-title"
    >
      <div
        className="consulta-modal-backdrop fixed inset-0 bg-black/50 backdrop-blur-sm"
        onClick={resetAndClose}
        aria-hidden="true"
      />

      <div
        className="consulta-modal-panel relative z-10 w-full max-w-lg max-h-[88dvh] flex flex-col rounded-[2rem] border overflow-hidden"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
          boxShadow: 'var(--md3-elevation-3)',
        }}
      >
        <div
          className="px-6 py-5 border-b flex items-center justify-between gap-4 shrink-0"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0"
              style={{
                backgroundColor: 'var(--md3-accent-container)',
                color: 'var(--brand-accent)',
              }}
            >
              <Wrench className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 id="fault-modal-title" className="text-lg font-semibold tracking-tight truncate">
                Reportar avería rápida
              </h2>
              <p className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                El equipo técnico recibirá tu contexto al instante.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={resetAndClose}
            aria-label="Cerrar modal"
            className="h-9 w-9 aspect-square rounded-full border inline-flex items-center justify-center hover:bg-[var(--bg-subtle)] cursor-pointer shrink-0"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto modal-scroll">
          {ticket ? (
            <div className="py-6 text-center space-y-4">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 inline-flex items-center justify-center">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <div>
                <p className="text-xs font-mono-label uppercase tracking-wider" style={{ color: 'var(--brand-accent)' }}>
                  Ticket registrado
                </p>
                <h3 className="text-2xl font-semibold tracking-tight mt-1 font-mono-label tabular-nums">
                  {ticket}
                </h3>
                <p className="text-sm mt-2 max-w-sm mx-auto" style={{ color: 'var(--text-muted)' }}>
                  Tu reporte ya está en nuestra bandeja de soporte técnico. Te contactaremos al{' '}
                  <strong>{phone}</strong> para ayudarte lo antes posible.
                </p>
              </div>
              <button
                type="button"
                onClick={resetAndClose}
                className="h-10 px-6 rounded-full text-sm font-medium pill-cta cursor-pointer"
              >
                Listo
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4" autoComplete="off">
              {error && (
                <div
                  role="alert"
                  className="p-3.5 rounded-2xl border flex items-start gap-2.5 text-sm"
                  style={{
                    borderColor: 'color-mix(in srgb, var(--brand-danger) 30%, transparent)',
                    backgroundColor: 'var(--md3-danger-container)',
                    color: 'var(--brand-danger)',
                  }}
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <label className="block space-y-1">
                  <span className="text-xs font-medium">Nombre completo *</span>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full min-w-0 h-10 px-3.5 rounded-xl border text-sm outline-none focus:border-[var(--brand-accent)]"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium">Teléfono / WhatsApp *</span>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full min-w-0 h-10 px-3.5 rounded-xl border text-sm outline-none focus:border-[var(--brand-accent)]"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium">DNI (opcional)</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={dni}
                    onChange={(e) => setDni(e.target.value)}
                    className="w-full min-w-0 h-10 px-3.5 rounded-xl border text-sm outline-none focus:border-[var(--brand-accent)]"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium">Zona (opcional)</span>
                  <select
                    value={zone}
                    onChange={(e) => setZone(e.target.value)}
                    className="w-full min-w-0 h-10 px-3.5 rounded-xl border text-sm outline-none focus:border-[var(--brand-accent)]"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
                  >
                    <option value="">Seleccionar</option>
                    {catalog.zones.map((z) => (
                      <option key={z} value={z}>
                        {z}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-medium">Tipo de avería</span>
                <select
                  value={issueType}
                  onChange={(e) => setIssueType(e.target.value)}
                  className="w-full min-w-0 h-10 px-3.5 rounded-xl border text-sm outline-none focus:border-[var(--brand-accent)]"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
                >
                  {ISSUE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium">Descripción breve *</span>
                <textarea
                  required
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Cuéntanos qué sucede (luces del router, desde cuándo ocurre, etc.)..."
                  className="w-full min-w-0 p-3.5 rounded-xl border text-sm outline-none resize-none focus:border-[var(--brand-accent)]"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                />
              </label>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-11 rounded-full inline-flex items-center justify-center gap-2 text-sm font-medium pill-cta transition-all disabled:opacity-65 cursor-pointer"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                {loading ? 'Enviando reporte...' : 'Enviar reporte de avería'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
