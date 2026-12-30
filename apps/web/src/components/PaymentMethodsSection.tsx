import { Building2, CreditCard, Landmark } from 'lucide-react';
import { useBranding } from '../providers/BrandingProvider.js';
import { buildWhatsAppUrl } from '../lib/types.js';

const METHODS = [
  {
    logoSrc: '/images/yape-logo.jpg',
    name: 'Yape',
    desc: 'Pago instantáneo desde tu celular sin comisiones ni colas.',
    badge: 'Inmediato',
    accent: '#742284',
  },
  {
    logoSrc: '/images/plin-logo.png',
    name: 'Plin',
    desc: 'Transfiere al instante desde Interbank, BBVA, Scotiabank y más.',
    badge: 'Inmediato',
    accent: '#0ea5e9',
  },
  {
    icon: Landmark,
    name: 'Transferencia bancaria',
    desc: 'Depósito o transferencia directa a nuestras cuentas autorizadas.',
    badge: '24/7',
    accent: '#2563eb',
  },
  {
    icon: Building2,
    name: 'Agentes y efectivo',
    desc: 'Paga cómodamente en nuestra oficina o agentes autorizados.',
    badge: 'Presencial',
    accent: '#059669',
  },
];

export function PaymentMethodsSection() {
  const { company } = useBranding();
  const waReceiptUrl = buildWhatsAppUrl(
    company.phone,
    `Hola ${company.tradeName}, deseo reportar mi comprobante de pago.`,
  );

  return (
    <section
      id="pagos"
      className="py-16 md:py-24 border-t relative bg-diagonal-subtle"
      style={{
        borderColor: 'var(--border-subtle)',
        backgroundColor: 'color-mix(in srgb, var(--bg-subtle) 45%, var(--bg-canvas))',
      }}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
          <div className="max-w-2xl">
            <p
              className="font-mono-label text-[11px] uppercase tracking-wider mb-2.5"
              style={{ color: 'var(--brand-accent)' }}
            >
              Métodos de pago
            </p>
            <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight leading-tight">
              Paga tu servicio de forma rápida y segura.
            </h2>
          </div>

          {waReceiptUrl && (
            <a
              href={waReceiptUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] px-6 rounded-full inline-flex items-center justify-center gap-2 text-sm font-medium border hover:bg-[var(--bg-surface)] transition-colors self-start md:self-auto"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
            >
              <CreditCard className="w-4 h-4" style={{ color: 'var(--brand-accent)' }} />
              Reportar comprobante
            </a>
          )}
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
          {METHODS.map((m) => {
            const Icon = m.icon;
            return (
              <div
                key={m.name}
                className="rounded-2xl sm:rounded-3xl border p-4 sm:p-6 flex flex-col justify-between transition-all hover:-translate-y-0.5 min-w-0"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                  boxShadow: 'var(--md3-elevation-1)',
                }}
              >
                <div>
                  <div className="flex items-center justify-between gap-1.5 sm:gap-2 mb-3.5 sm:mb-5">
                    {m.logoSrc ? (
                      <img
                        src={m.logoSrc}
                        alt={`Logo de ${m.name}`}
                        width={44}
                        height={44}
                        loading="lazy"
                        decoding="async"
                        className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl object-cover shrink-0 shadow-sm"
                      />
                    ) : Icon ? (
                      <span
                        className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl inline-flex items-center justify-center shrink-0"
                        style={{
                          backgroundColor: `color-mix(in srgb, ${m.accent} 14%, transparent)`,
                          color: m.accent,
                        }}
                      >
                        <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
                      </span>
                    ) : null}
                    <span
                      className="px-2 py-0.5 rounded-full font-mono-label text-[9px] sm:text-[10px] border truncate"
                      style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
                    >
                      {m.badge}
                    </span>
                  </div>
                  <h3 className="text-sm sm:text-lg font-semibold tracking-tight leading-snug">{m.name}</h3>
                  <p className="mt-1.5 sm:mt-2 text-[11px] sm:text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                    {m.desc}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        <div
          className="mt-6 rounded-2xl border p-5 grid grid-cols-1 md:grid-cols-3 gap-4 text-sm"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
        >
          {[
            { n: '1', t: 'Realiza tu pago', d: 'Elige Yape, Plin, transferencia o agente.' },
            { n: '2', t: 'Envía tu captura', d: 'Compártela con tu nombre o DNI por WhatsApp.' },
            { n: '3', t: 'Validación inmediata', d: 'Tu recibo se actualiza como pagado en línea.' },
          ].map((s) => (
            <div key={s.n} className="flex items-start gap-3">
              <span
                className="w-7 h-7 rounded-full inline-flex items-center justify-center text-xs font-semibold shrink-0 tabular-nums"
                style={{
                  backgroundColor: 'var(--md3-accent-container)',
                  color: 'var(--brand-accent)',
                }}
              >
                {s.n}
              </span>
              <div>
                <p className="font-semibold">{s.t}</p>
                <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>{s.d}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
