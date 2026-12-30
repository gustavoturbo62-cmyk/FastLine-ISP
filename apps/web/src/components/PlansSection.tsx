import { useMemo, useState } from 'react';
import { ArrowRight, Check, Plus, Sparkles, Wifi, Wrench } from 'lucide-react';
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
    id: 'fallback-300',
    code: 'PLN-300',
    name: 'Fibra Light 300',
    description: 'Ideal para estudio, videollamadas y streaming HD.',
    category: 'INTERNET',
    categories: ['INTERNET'],
    priceCents: 6990,
    currency: 'PEN',
    billingCycle: 'MONTHLY',
    downloadMbps: 300,
    uploadMbps: 300,
    features: ['300 Mbps simétricos', 'Router WiFi incluido', 'Soporte técnico local'],
    isFeatured: false,
  },
  {
    id: 'fallback-500',
    code: 'PLN-500',
    name: 'Fibra Plus 500',
    description: 'El equilibrio perfecto para varios dispositivos simultáneos.',
    category: 'INTERNET',
    categories: ['INTERNET'],
    priceCents: 7990,
    currency: 'PEN',
    billingCycle: 'MONTHLY',
    downloadMbps: 500,
    uploadMbps: 500,
    features: ['500 Mbps simétricos', 'Router WiFi Dual Band', 'Instalación prioritaria', 'Atención por WhatsApp'],
    isFeatured: true,
  },
  {
    id: 'fallback-700',
    code: 'PLN-700',
    name: 'Fibra Pro 700',
    description: 'Velocidad superior para gaming, streaming 4K y home office.',
    category: 'INTERNET',
    categories: ['INTERNET'],
    priceCents: 9990,
    currency: 'PEN',
    billingCycle: 'MONTHLY',
    downloadMbps: 700,
    uploadMbps: 700,
    features: ['700 Mbps simétricos', 'Baja latencia gaming', 'Soporte preferencial', 'Acta digital incluida'],
    isFeatured: false,
  },
  {
    id: 'fallback-900',
    code: 'PLN-900',
    name: 'Fibra Ultra 900',
    description: 'Máximo rendimiento para oficinas, negocios y creadores.',
    category: 'INTERNET',
    categories: ['INTERNET'],
    priceCents: 11990,
    currency: 'PEN',
    billingCycle: 'MONTHLY',
    downloadMbps: 900,
    uploadMbps: 900,
    features: ['900 Mbps simétricos', 'Alta disponibilidad de red', 'Soporte VIP 24/7', 'Asesoría técnica dedicada'],
    isFeatured: false,
  },
];

function splitPrice(cents: number, currency: string) {
  const formatted = formatMoney(cents, currency);
  const match = formatted.match(/^([^\d]*)(\d+)(?:[.,](\d{2}))?$/);
  if (!match) {
    return { symbol: '', whole: formatted, decimal: '' };
  }
  return {
    symbol: match[1].trim() || currency,
    whole: match[2],
    decimal: match[3] ? `,${match[3]}` : ',00',
  };
}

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

  const gridColsClass =
    filteredPlans.length >= 4
      ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
      : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3';

  return (
    <section
      id="planes"
      className="relative overflow-hidden isp-band py-16 md:py-24"
    >
      <div className="absolute inset-0 isp-fiber-lines opacity-65 pointer-events-none" aria-hidden="true" />
      <div
        className="absolute -top-32 -left-24 w-96 h-96 rounded-full blur-[120px] opacity-30 pointer-events-none"
        style={{ backgroundColor: 'var(--brand-accent)' }}
        aria-hidden="true"
      />
      <div
        className="absolute -bottom-32 -right-24 w-96 h-96 rounded-full blur-[120px] opacity-30 pointer-events-none"
        style={{ backgroundColor: 'var(--isp-glow)' }}
        aria-hidden="true"
      />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10 md:mb-12">
          <div className="max-w-2xl">
            <h2 className="font-display font-extrabold text-3xl sm:text-4xl lg:text-[2.75rem] tracking-tight leading-tight text-white">
              Elige tu nuevo{' '}
              <span style={{ color: 'var(--isp-glow)' }}>plan</span>
            </h2>
            <p className="mt-2.5 text-sm sm:text-base text-white/80">
              Descubre los mejores combos de fibra óptica para potenciar tu entretenimiento,
              gaming y trabajo desde casa.
            </p>
          </div>

          {availableCategories.length > 2 && (
            <div
              className="inline-flex items-center gap-1 p-1 rounded-full border border-white/25 bg-white/10 backdrop-blur-md overflow-x-auto scrollbar-none max-w-full"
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
                    className={`px-4 h-9 rounded-full text-xs sm:text-sm font-bold whitespace-nowrap transition-all cursor-pointer shrink-0 ${
                      active ? 'isp-highlight-badge shadow-sm' : 'text-white/85 hover:text-white'
                    }`}
                  >
                    {CATEGORY_LABELS[cat]}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-[420px] rounded-3xl border border-white/15 bg-white/5 animate-pulse"
              />
            ))}
          </div>
        ) : (
          <div className={`grid ${gridColsClass} gap-5 items-stretch`}>
            {filteredPlans.map((plan) => {
              const price = splitPrice(plan.priceCents, plan.currency);
              return (
                <article
                  key={plan.id}
                  className={`rounded-3xl p-6 flex flex-col relative transition-all duration-200 hover:-translate-y-1.5 ${
                    plan.isFeatured ? 'isp-neon-card-featured' : 'isp-neon-card'
                  }`}
                >
                  {plan.isFeatured && (
                    <span className="absolute -top-3.5 left-1/2 -translate-x-1/2 inline-flex items-center gap-1 px-3.5 py-1 rounded-full font-extrabold text-[10px] uppercase tracking-wider shadow-lg whitespace-nowrap isp-highlight-badge">
                      <Sparkles className="w-3 h-3" />
                      Más elegido
                    </span>
                  )}

                  <div className="text-center pb-4 border-b border-white/15">
                    <span
                      className="text-[11px] font-bold uppercase tracking-widest"
                      style={{ color: 'var(--isp-soft-text)' }}
                    >
                      {plan.name}
                    </span>

                    {plan.downloadMbps ? (
                      <div className="mt-3 flex items-center justify-center gap-1.5">
                        <span className="font-display font-black text-5xl sm:text-[3.5rem] leading-none tracking-tight text-white tabular-nums">
                          {plan.downloadMbps}
                        </span>
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full font-display font-black text-xs tracking-tight isp-highlight-badge">
                          Mbps
                        </span>
                      </div>
                    ) : (
                      <div className="mt-3 flex items-center justify-center">
                        <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/15 border border-white/25 text-xs font-bold uppercase tracking-wider text-white">
                          <Wifi className="w-3.5 h-3.5" />
                          {CATEGORY_LABELS[plan.category]}
                        </span>
                      </div>
                    )}

                    <div className="mt-4 flex items-center justify-center gap-2">
                      <div className="flex flex-col items-end leading-none">
                        <span
                          className="text-[9px] font-bold uppercase tracking-wider"
                          style={{ color: 'var(--isp-glow)' }}
                        >
                          Por
                        </span>
                        <span
                          className="font-display font-bold text-sm mt-0.5"
                          style={{ color: 'var(--isp-soft-text)' }}
                        >
                          {price.symbol}
                        </span>
                      </div>
                      <div className="flex items-start font-display font-black text-white tabular-nums">
                        <span className="text-4xl leading-none tracking-tight">
                          {price.whole}
                        </span>
                        <div className="flex flex-col items-start leading-none ml-0.5 mt-0.5">
                          <span className="text-lg font-extrabold">{price.decimal}</span>
                          <span
                            className="text-[10px] font-semibold"
                            style={{ color: 'var(--isp-soft-text)' }}
                          >
                            {formatBillingCycle(plan.billingCycle)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div
                      className="mt-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/30 border text-[10px] font-extrabold uppercase tracking-wider"
                      style={{
                        borderColor: 'color-mix(in srgb, var(--isp-glow) 45%, transparent)',
                        color: 'var(--isp-glow)',
                      }}
                    >
                      <Wrench className="w-3 h-3" />
                      Instalación gratuita
                    </div>
                  </div>

                  {plan.description && (
                    <p className="mt-4 text-xs text-center text-white/80 leading-relaxed">
                      {plan.description}
                    </p>
                  )}

                  <ul className="mt-4 mb-6 space-y-2.5 text-xs sm:text-[13px] flex-1">
                    {(plan.features && plan.features.length > 0
                      ? plan.features
                      : ['Conexión 100% fibra óptica', 'Soporte técnico local']
                    ).map((feat, idx) => (
                      <li key={idx} className="flex items-start gap-2 text-white/95">
                        <span
                          className="w-4 h-4 rounded-full inline-flex items-center justify-center shrink-0 mt-0.5"
                          style={{
                            backgroundColor: 'color-mix(in srgb, var(--brand-accent) 30%, transparent)',
                            color: 'var(--isp-glow)',
                          }}
                        >
                          {idx === 0 ? <Plus className="w-2.5 h-2.5 stroke-[3]" /> : <Check className="w-2.5 h-2.5 stroke-[3]" />}
                        </span>
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>

                  {onRequestPlan ? (
                    <button
                      type="button"
                      onClick={() => onRequestPlan(plan.name)}
                      className="w-full min-h-[46px] px-5 rounded-full inline-flex items-center justify-center gap-2 text-xs sm:text-sm uppercase tracking-wider isp-cta-btn cursor-pointer"
                    >
                      Contratar
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  ) : (
                    <a
                      href="#autoatencion"
                      className="w-full min-h-[46px] px-5 rounded-full inline-flex items-center justify-center gap-2 text-xs sm:text-sm uppercase tracking-wider isp-cta-btn"
                    >
                      Contratar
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
