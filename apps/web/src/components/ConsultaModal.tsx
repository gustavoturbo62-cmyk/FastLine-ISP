import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Orb } from 'orb-ui';
import {
  AlertCircle,
  ClipboardCheck,
  ExternalLink,
  FileSignature,
  IdCard,
  Loader2,
  Receipt,
  Search,
  X,
} from 'lucide-react';
import {
  formatBillingCycle,
  formatMoney,
  formatShortDate,
  getAdminBaseUrl,
  type ConsultaResult,
} from '../lib/types.js';
import { useLockBodyScroll } from '../lib/useLockBodyScroll.js';

export type ConsultaTabMode = 'receipts' | 'contract' | 'installations';

const RECEIPT_BADGES: Record<string, { label: string; color: string; bg: string }> = {
  PAID: { label: 'Pagado', color: '#059669', bg: 'color-mix(in srgb, #059669 14%, transparent)' },
  PENDING: { label: 'Pendiente', color: '#d97706', bg: 'color-mix(in srgb, #d97706 14%, transparent)' },
  OVERDUE: { label: 'Vencido', color: '#dc2626', bg: 'color-mix(in srgb, #dc2626 14%, transparent)' },
  CANCELLED: { label: 'Anulado', color: '#64748b', bg: 'color-mix(in srgb, #64748b 14%, transparent)' },
};

const INSTALL_BADGES: Record<string, { label: string; color: string; bg: string }> = {
  COMPLETED: { label: 'Completada', color: '#059669', bg: 'color-mix(in srgb, #059669 14%, transparent)' },
  SIGNED: { label: 'Firmada', color: '#059669', bg: 'color-mix(in srgb, #059669 14%, transparent)' },
  IN_PROGRESS: { label: 'En proceso', color: '#2563eb', bg: 'color-mix(in srgb, #2563eb 14%, transparent)' },
  SCHEDULED: { label: 'Programada', color: '#d97706', bg: 'color-mix(in srgb, #d97706 14%, transparent)' },
  CANCELLED: { label: 'Cancelada', color: '#64748b', bg: 'color-mix(in srgb, #64748b 14%, transparent)' },
};

interface ConsultaModalProps {
  open: boolean;
  initialMode?: ConsultaTabMode;
  onClose: () => void;
}

export function ConsultaModal({ open, initialMode = 'receipts', onClose }: ConsultaModalProps) {
  const [dni, setDni] = useState('');
  const [mode, setMode] = useState<ConsultaTabMode>(initialMode);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ConsultaResult | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const adminUrl = getAdminBaseUrl();

  useLockBodyScroll(open);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
    }
  }, [open, initialMode]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 60);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = dni.trim();
    if (cleaned.length < 6) {
      setError('Ingresa un número de DNI válido (mínimo 6 caracteres).');
      return;
    }

    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const [res] = await Promise.all([
        fetch(`/admin/api/v1/public/consulta?dni=${encodeURIComponent(cleaned)}`),
        new Promise((resolve) => setTimeout(resolve, 650)),
      ]);
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setError(json?.error?.message || 'No encontramos un cliente activo con ese DNI.');
        return;
      }
      setResult(json.data as ConsultaResult);
    } catch {
      setError('No se pudo conectar con el servidor. Intenta nuevamente en unos segundos.');
    } finally {
      setLoading(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="consulta-modal-title"
    >
      {/* Dimmed blur backdrop */}
      <div
        className="consulta-modal-backdrop fixed inset-0 bg-black/50 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Rounded 4-sided modal panel */}
      <div
        className="consulta-modal-panel relative z-10 w-full max-w-2xl max-h-[88dvh] flex flex-col rounded-[2rem] border overflow-hidden"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
          boxShadow: 'var(--md3-elevation-3)',
        }}
      >
        {/* Header */}
        <div
          className="px-6 py-5 border-b flex items-center justify-between gap-4 shrink-0"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="min-w-0">
            <h2 id="consulta-modal-title" className="text-lg sm:text-xl font-semibold tracking-tight">
              Consultar mi servicio
            </h2>
            <p className="text-xs sm:text-sm mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>
              Ingresa tu DNI para ver tu contrato, recibos y actas de instalación.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar modal"
            className="h-9 w-9 aspect-square rounded-full border inline-flex items-center justify-center hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer shrink-0"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="p-6 overflow-y-auto modal-scroll space-y-6">
          {/* Search form */}
          <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3" autoComplete="off">
            <div className="relative flex-1 min-w-0">
              <IdCard
                className="w-5 h-5 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: 'var(--text-muted)' }}
              />
              <input
                ref={inputRef}
                type="text"
                inputMode="numeric"
                value={dni}
                onChange={(e) => setDni(e.target.value)}
                placeholder="Ej. 71234567"
                aria-label="Número de DNI"
                maxLength={20}
                className="w-full min-w-0 h-12 pl-12 pr-4 rounded-full border text-sm sm:text-base outline-none transition-colors focus:border-[var(--brand-accent)]"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="h-12 px-7 rounded-full inline-flex items-center justify-center gap-2 text-sm font-medium pill-cta transition-all disabled:opacity-65 cursor-pointer shrink-0"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              Buscar
            </button>
          </form>

          {/* Animated loading state */}
          {loading && (
            <div className="py-8 flex flex-col items-center justify-center gap-4 text-center">
              <Orb
                theme="cloud"
                size={96}
                interactive={false}
                aria-label="Buscando información del servicio"
                signal={{
                  state: 'thinking',
                  inputVolume: 0.25,
                  outputVolume: 0.5,
                }}
              />
              <div>
                <p className="text-sm font-medium">Buscando tu información...</p>
                <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
                  Verificando contrato, recibos y actas asociadas a tu DNI.
                </p>
              </div>
              <div className="w-full max-w-md space-y-2.5 pt-2">
                <div className="h-3.5 w-2/3 mx-auto rounded-full animate-pulse" style={{ backgroundColor: 'var(--bg-subtle)' }} />
                <div className="h-14 w-full rounded-2xl animate-pulse" style={{ backgroundColor: 'var(--bg-subtle)' }} />
                <div className="h-14 w-full rounded-2xl animate-pulse" style={{ backgroundColor: 'var(--bg-subtle)' }} />
              </div>
            </div>
          )}

          {/* Error alert */}
          {!loading && error && (
            <div
              role="alert"
              className="p-4 rounded-2xl border flex items-start gap-3 text-sm"
              style={{
                borderColor: 'color-mix(in srgb, var(--brand-danger) 30%, transparent)',
                backgroundColor: 'var(--md3-danger-container)',
                color: 'var(--brand-danger)',
              }}
            >
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Quick links before searching */}
          {!loading && !result && !error && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                {
                  icon: FileSignature,
                  title: 'Mi contrato',
                  desc: 'Plan y datos del titular',
                  href: `${adminUrl}/consulta/contrato`,
                },
                {
                  icon: Receipt,
                  title: 'Mis recibos',
                  desc: 'Pagos y pendientes',
                  href: `${adminUrl}/consulta/recibos`,
                },
                {
                  icon: ClipboardCheck,
                  title: 'Actas',
                  desc: 'Documentos firmados',
                  href: `${adminUrl}/consulta/actas`,
                },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <a
                    key={item.title}
                    href={item.href}
                    className="rounded-2xl border p-4 flex items-start gap-3 transition-colors hover:bg-[var(--bg-subtle)]"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <div
                      className="w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: 'var(--md3-accent-container)',
                        color: 'var(--brand-accent)',
                      }}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold">{item.title}</div>
                      <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                        {item.desc}
                      </p>
                    </div>
                  </a>
                );
              })}
            </div>
          )}

          {/* Results */}
          {!loading && result && (
            <div className="space-y-5 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-mono-label uppercase tracking-wider" style={{ color: 'var(--brand-accent)' }}>
                    {result.customer.documentType}: {result.customer.documentNumber}
                  </p>
                  <h3 className="text-lg font-semibold tracking-tight truncate mt-0.5">
                    {result.customer.fullName}
                  </h3>
                  {result.customer.address && (
                    <p className="text-xs truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                      {result.customer.address}
                      {result.customer.city ? `, ${result.customer.city}` : ''}
                    </p>
                  )}
                </div>

                <div
                  className="inline-flex items-center gap-1 p-1 rounded-full border overflow-x-auto scrollbar-none max-w-full"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-subtle)',
                  }}
                  role="tablist"
                >
                  {(
                    [
                      { id: 'receipts', label: `Recibos (${result.receipts.length})` },
                      { id: 'contract', label: 'Contrato' },
                      { id: 'installations', label: `Actas (${result.installations.length})` },
                    ] as const
                  ).map((t) => {
                    const active = mode === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setMode(t.id)}
                        className="px-3.5 h-8 rounded-full text-xs font-medium whitespace-nowrap transition-all cursor-pointer shrink-0 tabular-nums"
                        style={
                          active
                            ? {
                                backgroundColor: 'var(--brand-primary)',
                                color: 'var(--brand-primary-foreground)',
                              }
                            : { color: 'var(--text-muted)' }
                        }
                      >
                        {t.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {mode === 'contract' && (
                <div
                  className="rounded-2xl border p-5 grid grid-cols-2 gap-4"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-canvas)',
                  }}
                >
                  <div>
                    <p className="text-xs" style={{ color: 'var(--text-muted)' }}>Plan contratado</p>
                    <p className="text-sm font-semibold mt-1">{result.service?.name || 'Sin plan asignado'}</p>
                  </div>
                  <div>
                    <p className="text-xs" style={{ color: 'var(--text-muted)' }}>Tarifa</p>
                    <p className="text-sm font-semibold mt-1 tabular-nums">
                      {result.service
                        ? `${formatMoney(result.service.priceCents, result.service.currency)}${formatBillingCycle(result.service.billingCycle)}`
                        : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs" style={{ color: 'var(--text-muted)' }}>Velocidad</p>
                    <p className="text-sm font-semibold mt-1 tabular-nums">
                      {result.service?.downloadMbps
                        ? `${result.service.downloadMbps} / ${result.service.uploadMbps ?? result.service.downloadMbps} Mbps`
                        : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs" style={{ color: 'var(--text-muted)' }}>Estado</p>
                    <p className="text-sm font-semibold mt-1 text-emerald-600 dark:text-emerald-400">
                      {result.customer.status === 'ACTIVE' ? 'Activo' : result.customer.status}
                    </p>
                  </div>
                </div>
              )}

              {mode === 'receipts' && (
                <div className="space-y-2.5">
                  {result.receipts.length === 0 ? (
                    <p className="text-sm py-6 text-center" style={{ color: 'var(--text-muted)' }}>
                      No hay recibos registrados todavía.
                    </p>
                  ) : (
                    result.receipts.map((rec) => {
                      const badge = RECEIPT_BADGES[rec.status] || {
                        label: rec.status,
                        color: 'var(--text-muted)',
                        bg: 'var(--bg-subtle)',
                      };
                      return (
                        <div
                          key={rec.id}
                          className="rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          style={{
                            borderColor: 'var(--border-subtle)',
                            backgroundColor: 'var(--bg-canvas)',
                          }}
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono-label text-sm font-semibold tabular-nums">
                                {rec.number}
                              </span>
                              <span
                                className="px-2.5 py-0.5 rounded-full text-[11px] font-medium"
                                style={{ color: badge.color, backgroundColor: badge.bg }}
                              >
                                {badge.label}
                              </span>
                            </div>
                            <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
                              {rec.periodLabel || 'Periodo de servicio'} · {formatShortDate(rec.issuedAt)}
                            </p>
                          </div>

                          <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                            <span className="text-base font-semibold tabular-nums">
                              {formatMoney(rec.amountCents, rec.currency)}
                            </span>
                            {rec.shareToken && (
                              <a
                                href={`${adminUrl}/recibos/${rec.shareToken}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="h-9 px-3.5 rounded-full border inline-flex items-center gap-1.5 text-xs font-medium hover:bg-[var(--bg-subtle)] transition-colors"
                                style={{ borderColor: 'var(--border-subtle)' }}
                              >
                                Ver
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {mode === 'installations' && (
                <div className="space-y-2.5">
                  {result.installations.length === 0 ? (
                    <p className="text-sm py-6 text-center" style={{ color: 'var(--text-muted)' }}>
                      No hay actas de instalación registradas todavía.
                    </p>
                  ) : (
                    result.installations.map((inst) => {
                      const badge = INSTALL_BADGES[inst.status] || {
                        label: inst.status,
                        color: 'var(--text-muted)',
                        bg: 'var(--bg-subtle)',
                      };
                      return (
                        <div
                          key={inst.id}
                          className="rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          style={{
                            borderColor: 'var(--border-subtle)',
                            backgroundColor: 'var(--bg-canvas)',
                          }}
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono-label text-sm font-semibold">
                                {inst.code || 'Acta técnica'}
                              </span>
                              <span
                                className="px-2.5 py-0.5 rounded-full text-[11px] font-medium"
                                style={{ color: badge.color, backgroundColor: badge.bg }}
                              >
                                {badge.label}
                              </span>
                            </div>
                            <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
                              {formatShortDate(inst.installedAt)}
                              {inst.routerModel ? ` · Equipo: ${inst.routerModel}` : ''}
                            </p>
                          </div>

                          {inst.shareToken && (
                            <a
                              href={`${adminUrl}/actas/${inst.shareToken}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="h-9 px-3.5 rounded-full border inline-flex items-center justify-center gap-1.5 text-xs font-medium hover:bg-[var(--bg-subtle)] transition-colors shrink-0"
                              style={{ borderColor: 'var(--border-subtle)' }}
                            >
                              Ver acta
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
