import { useMemo, useState } from 'react';
import { ArrowDown, ArrowRight, ArrowUp, Check, Sparkles } from 'lucide-react';
import { useBranding } from '../providers/BrandingProvider.js';
import {
  CATEGORY_LABELS,
  formatBillingCycle,
  formatMoney,
  type PublicService,
  type ServiceCategory,
} from '../lib/types.js';

const FALLBACK_PLANS: PublicService[] = [
  {
    id: 'fallback-100',
    code: 'PLN-100',
    name: 'Fibra Hogar 100',
    description: 'Ideal para estudio, videollamadas y streaming HD.',
    category: 'INTERNET',
    categories: ['INTERNET'],
    priceCents: 5900,
    currency: 'PEN',
    billingCycle: 'MONTHLY',
    downloadMbps: 100,
    uploadMbps: 100,
    features: ['100 Mbps simétricos', 'Router WiFi incluido', 'Soporte técnico local'],
    isFeatured: false,
  },
  {
    id: 'fallback-300',
    code: 'PLN-300',
    name: 'Fibra Familia 300',
    description: 'El equilibrio perfecto para varios dispositivos simultáneos.',
    category: 'INTERNET',
    categories: ['INTERNET'],
    priceCents: 8900,
    currency: 'PEN',
    billingCycle: 'MONTHLY',
    downloadMbps: 300,
    uploadMbps: 300,
    features: ['300 Mbps simétricos', 'Router WiFi Dual Band', 'Instalación prioritaria', 'Atención directa por WhatsApp'],
    isFeatured: true,
  },
  {
    id: 'fallback-600',
    code: 'PLN-600',
    name: 'Fibra Empresa 600',
    description: 'Máximo rendimiento para oficinas, negocios y creadores.',
    category: 'INTERNET',
    categories: ['INTERNET'],
    priceCents: 14900,
    currency: 'PEN',
    billingCycle: 'MONTHLY',
    downloadMbps: 600,
    uploadMbps: 600,
    features: ['600 Mbps simétricos', 'Soporte preferencial', 'Alta disponibilidad de red', 'Asesoría técnica dedicada'],
    isFeatured: false,
  },
];

interface PlansSectionProps {
  onRequestPlan?: (planName: string) => void;
}

export function PlansSection({ onRequestPlan }: PlansSectionProps) {
  const { catalog, loading } = useBranding();
  const [activeCategory, setActiveCategory] = useState<ServiceCategory | 'ALL'>('ALL');

  const sourcePlans = catalog.services.length > 0 ? catalog.services : FALLBACK_PLANS;

  const availableCategories = useMemo(() => {
    const set = new Set<ServiceCategory>();
    for (const plan of sourcePlans) {
      const cats = plan.categories && plan.categories.length > 0 ? plan.categories : [plan.category];
      for (const c of cats) set.add(c);
    }
    return ['ALL' as const, ...Array.from(set)];
  }, [sourcePlans]);

  const filteredPlans = useMemo(() => {
    if (activeCategory === 'ALL') return sourcePlans;
    return sourcePlans.filter((p) => {
      const cats = p.categories && p.categories.length > 0 ? p.categories : [p.category];
      return cats.includes(activeCategory);
    });
  }, [sourcePlans, activeCategory]);

  return (
    <section
      id="planes"
      className="py-16 md:py-24 border-t relative bg-glow-center"
      style={{
        borderColor: 'var(--border-subtle)',
        backgroundColor: 'color-mix(in srgb, var(--bg-subtle) 50%, var(--bg-canvas))',
      }}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
          <div className="max-w-2xl">
            <p
              className="font-mono-label text-[11px] uppercase tracking-wider mb-2.5"
              style={{ color: 'var(--brand-accent)' }}
            >
              03 · Planes y tarifas
            </p>
            <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight leading-tight">
              Elige la velocidad{' '}
              <span className="font-display-serif italic font-normal">ideal</span>{' '}
              para tu espacio.
            </h2>
            <p className="mt-2.5 text-sm sm:text-base" style={{ color: 'var(--text-muted)' }}>
              Sin letras pequeñas ni costos ocultos. Precios claros actualizados directamente desde
              nuestro catálogo.
            </p>
          </div>

          {availableCategories.length > 2 && (
            <div
              className="inline-flex items-center gap-1 p-1 rounded-full border overflow-x-auto scrollbar-none max-w-full"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
              }}
              role="tablist"
              aria-label="Filtrar planes por categoría"
            >
              {availableCategories.map((cat) => {
                const active = activeCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveCategory(cat)}
                    className="px-4 h-9 rounded-full text-xs sm:text-sm font-medium whitespace-nowrap transition-all cursor-pointer shrink-0"
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--brand-primary)',
                            color: 'var(--brand-primary-foreground)',
                          }
                        : { color: 'var(--text-muted)' }
                    }
                  >
                    {CATEGORY_LABELS[cat]}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-96 rounded-3xl border animate-pulse"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredPlans.map((plan) => {
              return (
                <article
                  key={plan.id}
                  className={`rounded-3xl border p-7 flex flex-col transition-all hover:-translate-y-0.5 ${
                    plan.isFeatured ? 'ring-1' : ''
                  }`}
                  style={{
                    borderColor: plan.isFeatured ? 'var(--brand-primary)' : 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-surface)',
                    boxShadow: plan.isFeatured ? 'var(--md3-elevation-2)' : 'var(--md3-elevation-1)',
                    ['--tw-ring-color' as string]: 'var(--brand-primary)',
                  }}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <span
                        className="text-[11px] font-semibold uppercase tracking-wider"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {CATEGORY_LABELS[plan.category]}
                      </span>
                      <h3 className="mt-1 text-xl font-semibold tracking-tight truncate">
                        {plan.name}
                      </h3>
                    </div>
                    {plan.isFeatured && (
                      <span
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium shrink-0"
                        style={{
                          backgroundColor: 'var(--brand-primary)',
                          color: 'var(--brand-primary-foreground)',
                        }}
                      >
                        <Sparkles className="w-3 h-3" />
                        Popular
                      </span>
                    )}
                  </div>

                  <div className="mt-5 flex items-baseline gap-1">
                    <span className="text-4xl font-semibold tracking-tight tabular-nums">
                      {formatMoney(plan.priceCents, plan.currency)}
                    </span>
                    <span className="text-sm font-medium" style={{ color: 'var(--text-muted)' }}>
                      {formatBillingCycle(plan.billingCycle)}
                    </span>
                  </div>

                  {plan.description && (
                    <p className="mt-2.5 text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                      {plan.description}
                    </p>
                  )}

                  {(plan.downloadMbps || plan.uploadMbps) && (
                    <div className="mt-5 flex flex-wrap gap-2">
                      {plan.downloadMbps ? (
                        <span
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium tabular-nums"
                          style={{
                            backgroundColor: 'var(--bg-subtle)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          <ArrowDown className="w-3.5 h-3.5 text-emerald-500" />
                          {plan.downloadMbps} Mbps
                        </span>
                      ) : null}
                      {plan.uploadMbps ? (
                        <span
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium tabular-nums"
                          style={{
                            backgroundColor: 'var(--bg-subtle)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          <ArrowUp className="w-3.5 h-3.5" style={{ color: 'var(--brand-accent)' }} />
                          {plan.uploadMbps} Mbps
                        </span>
                      ) : null}
                    </div>
                  )}

                  {plan.features && plan.features.length > 0 && (
                    <ul className="mt-6 pt-5 border-t space-y-2.5 text-sm flex-1" style={{ borderColor: 'var(--border-subtle)' }}>
                      {plan.features.map((feat, idx) => (
                        <li key={idx} className="flex items-start gap-2.5">
                          <span
                            className="w-5 h-5 rounded-full inline-flex items-center justify-center shrink-0 mt-0.5"
                            style={{
                              backgroundColor: 'var(--md3-accent-container)',
                              color: 'var(--brand-accent)',
                            }}
                          >
                            <Check className="w-3 h-3" />
                          </span>
                          <span style={{ color: 'var(--text-primary)' }}>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  )}

                  {onRequestPlan ? (
                    <button
                      type="button"
                      onClick={() => onRequestPlan(plan.name)}
                      style={
                        plan.isFeatured
                          ? undefined
                          : {
                              backgroundColor: 'var(--bg-subtle)',
                              color: 'var(--text-primary)',
                              borderColor: 'var(--border-subtle)',
                            }
                      }
                      className={`mt-7 min-h-[44px] px-5 rounded-full inline-flex items-center justify-center gap-2 text-sm font-medium transition-all active:scale-[0.98] cursor-pointer ${
                        plan.isFeatured ? 'pill-cta' : 'border hover:opacity-90'
                      }`}
                    >
                      Solicitar instalación
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  ) : (
                    <a
                      href="#autoatencion"
                      style={
                        plan.isFeatured
                          ? undefined
                          : {
                              backgroundColor: 'var(--bg-subtle)',
                              color: 'var(--text-primary)',
                              borderColor: 'var(--border-subtle)',
                            }
                      }
                      className={`mt-7 min-h-[44px] px-5 rounded-full inline-flex items-center justify-center gap-2 text-sm font-medium transition-all active:scale-[0.98] ${
                        plan.isFeatured ? 'pill-cta' : 'border hover:opacity-90'
                      }`}
                    >
                      Solicitar plan
                      <ArrowRight className="w-4 h-4" />
                    </a>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
