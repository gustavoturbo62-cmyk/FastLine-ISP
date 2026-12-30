import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ClipboardCheck,
  ExternalLink,
  FileSignature,
  IdCard,
  Loader2,
  MessageCircle,
  Phone,
  Receipt,
  Search,
  Wrench,
} from 'lucide-react';
import { useBranding } from '../providers/BrandingProvider.js';
import {
  buildWhatsAppUrl,
  formatBillingCycle,
  formatMoney,
  formatShortDate,
  getAdminBaseUrl,
  type ConsultaResult,
} from '../lib/types.js';

type TabMode = 'contract' | 'receipts' | 'installations';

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

interface SelfServiceSectionProps {
  onOpenFault?: () => void;
}

export function SelfServiceSection({ onOpenFault }: SelfServiceSectionProps) {
  const { company } = useBranding();
  const [dni, setDni] = useState('');
  const [mode, setMode] = useState<TabMode>('receipts');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ConsultaResult | null>(null);
  const adminUrl = getAdminBaseUrl();

  const waUrl = buildWhatsAppUrl(
    company.phone,
    `Hola ${company.tradeName}, quiero información para contratar un plan de fibra óptica.`,
  );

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
      const res = await fetch(`/admin/api/v1/public/consulta?dni=${encodeURIComponent(cleaned)}`);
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

  return (
    <section
      id="autoatencion"
      className="relative overflow-hidden isp-band-soft py-16 md:py-24"
    >
      <div className="absolute inset-0 isp-fiber-lines opacity-55 pointer-events-none" aria-hidden="true" />

      <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-10">
        {/* Top Row: "Contrata ahora" */}
        <div className="text-center max-w-2xl mx-auto mb-10">
          <h2 className="font-display font-extrabold text-3xl sm:text-4xl lg:text-[2.75rem] tracking-tight text-white">
            Contrata <span style={{ color: 'var(--isp-glow)' }}>ahora</span>
          </h2>
          <p className="mt-2 text-sm sm:text-base text-white/80">
            Atención rápida para nuevas instalaciones, migraciones o soporte técnico directo.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-3xl mx-auto mb-14 pb-12 border-b border-white/15">
          {waUrl ? (
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="group rounded-2xl border border-white/20 bg-white/10 hover:bg-white/15 backdrop-blur-md px-5 py-4 flex items-center gap-4 transition-all hover:-translate-y-0.5"
            >
              <span className="w-12 h-12 rounded-2xl isp-highlight-badge inline-flex items-center justify-center shrink-0 shadow-md">
                <MessageCircle className="w-6 h-6" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--isp-soft-text)' }}>
                  Escríbenos por
                </p>
                <p className="font-display font-bold text-lg text-white">
                  WhatsApp directo
                </p>
              </div>
            </a>
          ) : (
            <a
              href="#planes"
              className="group rounded-2xl border border-white/20 bg-white/10 hover:bg-white/15 backdrop-blur-md px-5 py-4 flex items-center gap-4 transition-all hover:-translate-y-0.5"
            >
              <span className="w-12 h-12 rounded-2xl isp-highlight-badge inline-flex items-center justify-center shrink-0 shadow-md">
                <MessageCircle className="w-6 h-6" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--isp-soft-text)' }}>
                  Nuevas instalaciones
                </p>
                <p className="font-display font-bold text-lg text-white">
                  Ver planes disponibles
                </p>
              </div>
            </a>
          )}

          <a
            href={company.phone ? `tel:${company.phone.replace(/\s+/g, '')}` : '#cobertura'}
            className="group rounded-2xl border border-white/20 bg-white/10 hover:bg-white/15 backdrop-blur-md px-5 py-4 flex items-center gap-4 transition-all hover:-translate-y-0.5"
          >
            <span className="w-12 h-12 rounded-2xl bg-white/15 border border-white/30 text-white inline-flex items-center justify-center shrink-0">
              <Phone className="w-6 h-6" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--isp-soft-text)' }}>
                Llámanos ahora
              </p>
              <p className="font-display font-bold text-lg text-white tabular-nums truncate">
                {company.phone || 'Consulta cobertura'}
              </p>
            </div>
          </a>
        </div>

        {/* Bottom Row: "Autoatención para clientes" */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center mb-10">
          <div className="lg:col-span-4">
            <h3 className="font-display font-extrabold text-2xl sm:text-3xl leading-tight text-white">
              Autoatención <span style={{ color: 'var(--isp-glow)' }}>para clientes</span>
            </h3>
            <p className="mt-2 text-sm text-white/80 leading-relaxed">
              Con pocos clics resuelves lo que necesitas: contrato, recibos, actas digitales o
              reporte técnico.
            </p>
          </div>

          <div className="lg:col-span-8 grid grid-cols-2 sm:grid-cols-4 gap-3.5">
            {[
              {
                icon: FileSignature,
                label: 'Mi contrato',
                href: `${adminUrl}/consulta/contrato`,
              },
              {
                icon: Receipt,
                label: 'Mis recibos',
                href: `${adminUrl}/consulta/recibos`,
              },
              {
                icon: ClipboardCheck,
                label: 'Actas técnicas',
                href: `${adminUrl}/consulta/actas`,
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <a
                  key={item.label}
                  href={item.href}
                  className="rounded-2xl p-4 sm:p-5 flex flex-col items-center justify-center text-center gap-2.5 min-h-[116px] isp-cta-btn"
                >
                  <Icon className="w-6 h-6" />
                  <span className="text-xs sm:text-[13px] font-extrabold leading-tight">
                    {item.label}
                  </span>
                </a>
              );
            })}

            <button
              type="button"
              onClick={() => onOpenFault?.()}
              className="rounded-2xl p-4 sm:p-5 flex flex-col items-center justify-center text-center gap-2.5 min-h-[116px] isp-cta-btn cursor-pointer"
            >
              <Wrench className="w-6 h-6" />
              <span className="text-xs sm:text-[13px] font-extrabold leading-tight">
                Reportar avería
              </span>
            </button>
          </div>
        </div>

        {/* Inline DNI Lookup Card */}
        <div
          className="rounded-3xl border p-6 sm:p-8"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
            color: 'var(--text-primary)',
            boxShadow: 'var(--md3-elevation-3)',
          }}
        >
          <div className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h4 className="font-display font-bold text-lg">
                Consulta rápida con tu DNI
              </h4>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Accede al instante a tu estado de cuenta y documentos sin contraseña.
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3" autoComplete="off">
            <div className="relative flex-1 min-w-0">
              <IdCard
                className="w-5 h-5 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: 'var(--text-muted)' }}
              />
              <input
                type="text"
                inputMode="numeric"
                value={dni}
                onChange={(e) => setDni(e.target.value)}
                placeholder="Ingresa tu número de DNI"
                aria-label="Número de DNI"
                maxLength={20}
                className="ui-field w-full min-w-0 h-12 pl-12 pr-4 text-sm sm:text-base"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="h-12 px-7 rounded-full inline-flex items-center justify-center gap-2 text-sm font-bold pill-cta transition-all cursor-pointer shrink-0 disabled:opacity-60"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              Consultar
            </button>
          </form>

          {error && (
            <div
              role="alert"
              className="mt-5 p-4 rounded-2xl border flex items-start gap-3 text-sm"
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

          {result && (
            <div className="mt-7 pt-6 border-t space-y-6" style={{ borderColor: 'var(--border-subtle)' }}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                    Titular verificado · {result.customer.documentType}: {result.customer.documentNumber}
                  </p>
                  <h3 className="text-lg sm:text-xl font-bold tracking-tight truncate">
                    {result.customer.fullName}
                  </h3>
                  {result.customer.address && (
                    <p className="text-xs sm:text-sm truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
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
                        className="px-3.5 h-9 rounded-full text-xs font-bold whitespace-nowrap transition-all cursor-pointer shrink-0 tabular-nums"
                        style={
                          active
                            ? {
                                backgroundColor: 'var(--brand-accent)',
                                color: 'var(--brand-accent-foreground)',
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
                  className="rounded-2xl border p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-canvas)',
                  }}
                >
                  <div>
                    <p className="text-xs" style={{ color: 'var(--text-muted)' }}>Plan contratado</p>
                    <p className="text-sm font-bold mt-1">{result.service?.name || 'Sin plan asignado'}</p>
                  </div>
                  <div>
                    <p className="text-xs" style={{ color: 'var(--text-muted)' }}>Tarifa</p>
                    <p className="text-sm font-bold mt-1 tabular-nums">
                      {result.service
                        ? `${formatMoney(result.service.priceCents, result.service.currency)}${formatBillingCycle(result.service.billingCycle)}`
                        : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs" style={{ color: 'var(--text-muted)' }}>Velocidad</p>
                    <p className="text-sm font-bold mt-1 tabular-nums">
                      {result.service?.downloadMbps
                        ? `${result.service.downloadMbps} / ${result.service.uploadMbps ?? result.service.downloadMbps} Mbps`
                        : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs" style={{ color: 'var(--text-muted)' }}>Estado</p>
                    <p className="text-sm font-bold mt-1 text-emerald-600 dark:text-emerald-400">
                      {(
                        {
                          ACTIVE: 'Activo',
                          SUSPENDED: 'Suspendido',
                          PENDING: 'Pendiente',
                          INACTIVE: 'Inactivo',
                          CANCELLED: 'Cancelado',
                        } as Record<string, string>
                      )[result.customer.status] ?? result.customer.status}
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
                              <span className="font-mono text-sm font-bold tabular-nums">
                                {rec.number}
                              </span>
                              <span
                                className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
                                style={{ color: badge.color, backgroundColor: badge.bg }}
                              >
                                {badge.label}
                              </span>
                            </div>
                            <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
                              {rec.periodLabel || 'Periodo de servicio'} · Emitido {formatShortDate(rec.issuedAt)}
                            </p>
                          </div>

                          <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                            <span className="text-base font-bold tabular-nums">
                              {formatMoney(rec.amountCents, rec.currency)}
                            </span>
                            {rec.shareToken && (
                              <a
                                href={`${adminUrl}/recibos/${rec.shareToken}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="h-9 px-3.5 rounded-full border inline-flex items-center gap-1.5 text-xs font-semibold hover:bg-[var(--bg-subtle)] transition-colors"
                                style={{ borderColor: 'var(--border-subtle)' }}
                              >
                                Ver recibo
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
                              <span className="font-mono text-sm font-bold">
                                {inst.code || 'Acta técnica'}
                              </span>
                              <span
                                className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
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
                              className="h-9 px-3.5 rounded-full border inline-flex items-center justify-center gap-1.5 text-xs font-semibold hover:bg-[var(--bg-subtle)] transition-colors shrink-0"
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
    </section>
  );
}
