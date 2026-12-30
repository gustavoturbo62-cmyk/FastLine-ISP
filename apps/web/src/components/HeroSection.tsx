import {
  Activity,
  ArrowRight,
  Clock,
  FileCheck2,
  MessageCircle,
  RadioTower,
  Receipt,
  Search,
  Wifi,
  Zap,
} from 'lucide-react';
import { useBranding } from '../providers/BrandingProvider.js';

const MARQUEE_CARDS = [
  { icon: Zap, tag: 'FTTH', title: 'Fibra simétrica', value: '1:1', accent: '#2563eb' },
  { icon: Activity, tag: 'SLA', title: 'Estabilidad', value: '99.9%', accent: '#059669' },
  { icon: RadioTower, tag: 'PING', title: 'Baja latencia', value: '4 ms', accent: '#6366f1' },
  { icon: FileCheck2, tag: 'DOCS', title: 'Acta digital', value: 'Firma', accent: '#0891b2' },
  { icon: Receipt, tag: 'DNI', title: 'Recibos online', value: '24/7', accent: '#d97706' },
  { icon: MessageCircle, tag: 'IA', title: 'Soporte WhatsApp', value: 'En vivo', accent: '#10b981' },
  { icon: Clock, tag: 'ALTA', title: 'Instalación rápida', value: '< 24h', accent: '#7c3aed' },
  { icon: Wifi, tag: 'RED', title: 'WiFi Dual Band', value: 'Incluido', accent: '#0ea5e9' },
];

interface HeroSectionProps {
  onOpenConsulta: () => void;
}

export function HeroSection({ onOpenConsulta }: HeroSectionProps) {
  const { company, seo } = useBranding();

  return (
    <section
      id="inicio"
      className="relative overflow-hidden pt-28 pb-14 md:pt-36 md:pb-20 text-white"
      style={{ backgroundColor: '#070a12' }}
    >
      {/* Editorial full-bleed connected family hero image */}
      <div className="absolute inset-0 pointer-events-none select-none overflow-hidden" aria-hidden="true">
        <img
          src="/images/hero-family.jpg"
          alt=""
          fetchPriority="high"
          decoding="async"
          className="w-full h-full object-cover object-[70%_center]"
        />
        {/* Crisp left-to-right readability veil */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(90deg, rgba(7,10,18,0.92) 0%, rgba(7,10,18,0.72) 40%, rgba(7,10,18,0.18) 72%, rgba(7,10,18,0.08) 100%)',
          }}
        />
        {/* Subtle bottom fade into the page canvas */}
        <div
          className="absolute inset-x-0 bottom-0 h-44"
          style={{
            background: 'linear-gradient(to top, var(--bg-canvas) 0%, rgba(7,10,18,0.45) 45%, transparent 100%)',
          }}
        />
      </div>

      {/* Left-aligned clean editorial Hero copy */}
      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-6 md:py-14">
        <div className="max-w-2xl">
          {seo?.promoEnabled && seo.promoText?.trim() && (
            <div className="animate-rise mb-4">
              <a
                href={seo.promoCtaHref?.trim() || '#planes'}
                className="inline-flex items-center gap-2.5 pl-1.5 pr-4 py-1.5 rounded-full border backdrop-blur-md text-xs transition-transform hover:-translate-y-0.5"
                style={{
                  borderColor: 'color-mix(in srgb, #10b981 45%, rgba(255,255,255,0.2))',
                  backgroundColor: 'rgba(16, 185, 129, 0.16)',
                  color: '#ecfdf5',
                }}
              >
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-500 text-slate-950 font-semibold text-[10px] uppercase tracking-wider">
                  {seo.promoBadge?.trim() || 'Oferta'}
                </span>
                <span className="font-medium">{seo.promoText}</span>
                {seo.promoCtaLabel?.trim() && (
                  <span className="underline underline-offset-2 opacity-90 hidden sm:inline">
                    {seo.promoCtaLabel}
                  </span>
                )}
              </a>
            </div>
          )}

          <div
            className="animate-rise inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border mb-6 font-mono-label text-[11px] uppercase tracking-wider backdrop-blur-md"
            style={{
              borderColor: 'rgba(255,255,255,0.2)',
              backgroundColor: 'rgba(255,255,255,0.1)',
              color: '#e2e8f0',
            }}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            01 · Fibra óptica activa · {company.tradeName}
          </div>

          <h1 className="text-4xl sm:text-5xl lg:text-[4rem] font-semibold tracking-tight leading-[1.04] text-white">
            Internet de fibra que se siente{' '}
            <span
              className="font-display-serif italic font-normal"
              style={{ color: '#60a5fa' }}
            >
              vivo
            </span>{' '}
            y sin cortes.
          </h1>

          <p className="animate-rise-delay-2 mt-5 text-base sm:text-lg leading-relaxed max-w-xl text-slate-200/90">
            Conectividad simétrica real para hogares y empresas, soporte técnico inteligente
            24/7 y consulta instantánea de contrato, recibos y actas con tu DNI.
          </p>

          <div className="animate-rise-delay-3 mt-8 flex flex-wrap items-center gap-3">
            <a
              href="#planes"
              className="min-h-[48px] px-7 rounded-full inline-flex items-center justify-center gap-2 text-sm font-medium pill-cta transition-all"
            >
              Explorar planes
              <ArrowRight className="w-4 h-4" />
            </a>
            <button
              type="button"
              onClick={onOpenConsulta}
              className="min-h-[48px] px-7 rounded-full inline-flex items-center justify-center gap-2 text-sm font-medium border backdrop-blur-md transition-colors hover:bg-white/20 active:scale-[0.98] cursor-pointer text-white"
              style={{
                borderColor: 'rgba(255,255,255,0.28)',
                backgroundColor: 'rgba(255,255,255,0.1)',
              }}
            >
              <Search className="w-4 h-4" />
              Consultar con mi DNI
            </button>
          </div>
        </div>
      </div>

      {/* Full-bleed infinite oval marquee strip */}
      <div
        className="relative mt-16 md:mt-24 pt-8 border-t"
        style={{ borderColor: 'rgba(255,255,255,0.12)' }}
      >
        <div className="marquee-viewport marquee-mask w-full overflow-hidden py-2">
          <div className="marquee-track px-2">
            {[...MARQUEE_CARDS, ...MARQUEE_CARDS].map((card, idx) => {
              const Icon = card.icon;
              return (
                <div
                  key={`${card.title}-${idx}`}
                  aria-hidden={idx >= MARQUEE_CARDS.length}
                  className="shrink-0 rounded-full border pl-2.5 pr-5 py-2.5 flex items-center gap-3.5 transition-all hover:-translate-y-0.5 hover:border-[var(--brand-accent)]"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--text-primary)',
                    boxShadow: 'var(--md3-elevation-1)',
                  }}
                >
                  <span
                    className="w-10 h-10 rounded-full inline-flex items-center justify-center shrink-0"
                    style={{
                      backgroundColor: `color-mix(in srgb, ${card.accent} 14%, transparent)`,
                      color: card.accent,
                    }}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                  <div className="min-w-0 leading-tight">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold tracking-tight tabular-nums whitespace-nowrap">
                        {card.value}
                      </span>
                      <span
                        className="px-2 py-0.5 rounded-full font-mono-label text-[9px] font-medium border"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        {card.tag}
                      </span>
                    </div>
                    <div className="text-xs mt-0.5 whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>
                      {card.title}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
