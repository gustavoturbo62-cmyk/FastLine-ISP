import { Check } from 'lucide-react';
import { useBranding } from '../providers/BrandingProvider.js';
import { formatBillingCycle, formatMoney } from '../lib/types.js';

interface SpeedTestSectionProps {
  onRequestPlan: (planName: string) => void;
}

export function SpeedTestSection({ onRequestPlan }: SpeedTestSectionProps) {
  const { catalog } = useBranding();
  const plans = catalog.services.slice(0, 4);

  if (plans.length === 0) return null;

  return (
    <section
      id="comparador"
      className="py-16 md:py-24 border-t"
      style={{ borderColor: 'var(--border-subtle)' }}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10">
        <div
          className="rounded-3xl border p-6 sm:p-9 overflow-hidden"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
            boxShadow: 'var(--md3-elevation-1)',
          }}
        >
          <div className="max-w-2xl mb-7">
            <p className="font-mono-label text-[11px] uppercase tracking-wider mb-2" style={{ color: 'var(--brand-accent)' }}>
              Comparador rápido
            </p>
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight">
              Compara tus planes lado a lado.
            </h2>
          </div>

          <div className="overflow-x-auto -mx-2 px-2">
            <table className="w-full text-left border-collapse text-sm min-w-[520px]">
              <thead>
                <tr className="border-b" style={{ borderColor: 'var(--border-subtle)' }}>
                  <th className="py-3 pr-4 font-medium text-xs uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                    Característica
                  </th>
                  {plans.map((p) => (
                    <th key={p.id} className="py-3 px-4 font-semibold">
                      {p.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr className="border-b" style={{ borderColor: 'var(--border-subtle)' }}>
                  <td className="py-4 pr-4" style={{ color: 'var(--text-muted)' }}>Tarifa</td>
                  {plans.map((p) => (
                    <td key={p.id} className="py-4 px-4 font-semibold tabular-nums" style={{ color: 'var(--brand-accent)' }}>
                      {formatMoney(p.priceCents, p.currency)}
                      <span className="text-xs font-normal" style={{ color: 'var(--text-muted)' }}>
                        {formatBillingCycle(p.billingCycle)}
                      </span>
                    </td>
                  ))}
                </tr>
                <tr className="border-b" style={{ borderColor: 'var(--border-subtle)' }}>
                  <td className="py-4 pr-4" style={{ color: 'var(--text-muted)' }}>Velocidad</td>
                  {plans.map((p) => (
                    <td key={p.id} className="py-4 px-4 font-medium tabular-nums">
                      {p.downloadMbps ? `${p.downloadMbps} Mbps` : 'Consultar'}
                    </td>
                  ))}
                </tr>
                <tr className="border-b" style={{ borderColor: 'var(--border-subtle)' }}>
                  <td className="py-4 pr-4" style={{ color: 'var(--text-muted)' }}>Fibra simétrica</td>
                  {plans.map((p) => {
                    const isSymmetric = Boolean(
                      p.downloadMbps && (!p.uploadMbps || p.downloadMbps === p.uploadMbps),
                    );
                    return (
                      <td key={p.id} className="py-4 px-4">
                        {isSymmetric ? (
                          <span className="w-6 h-6 rounded-full inline-flex items-center justify-center bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            <span className="sr-only">Incluido</span>
                          </span>
                        ) : (
                          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                            Asimétrica
                          </span>
                        )}
                      </td>
                    );
                  })}
                </tr>
                <tr className="border-b" style={{ borderColor: 'var(--border-subtle)' }}>
                  <td className="py-4 pr-4" style={{ color: 'var(--text-muted)' }}>Soporte local</td>
                  {plans.map((p) => (
                    <td key={p.id} className="py-4 px-4">
                      <span className="w-6 h-6 rounded-full inline-flex items-center justify-center bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        <span className="sr-only">Incluido</span>
                      </span>
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="pt-5 pr-4" />
                  {plans.map((p) => (
                    <td key={p.id} className="pt-5 px-4">
                      <button
                        type="button"
                        aria-label={`Elegir plan ${p.name}`}
                        onClick={() => onRequestPlan(p.name)}
                        className="h-9 px-5 rounded-full border text-xs font-medium hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer whitespace-nowrap"
                        style={{ borderColor: 'var(--border-subtle)' }}
                      >
                        Elegir
                      </button>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}
