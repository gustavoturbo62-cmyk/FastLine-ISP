import {
  Activity,
  Clock,
  Headphones,
  Plus,
  Router,
  ShieldCheck,
  Wifi,
  Zap,
} from 'lucide-react';
import { useBranding } from '../providers/BrandingProvider.js';
import { formatMoney } from '../lib/types.js';

const MARQUEE_ITEMS = [
  { icon: Router, label: 'Instalación sin costo y router incluido' },
  { icon: Headphones, label: 'Soporte personalizado 24 horas al día' },
  { icon: Zap, label: 'Conexión óptica 100% fibra simétrica' },
  { icon: ShieldCheck, label: 'Navega con máxima rapidez y seguridad' },
  { icon: Activity, label: 'Estabilidad real 99.9% garantizada' },
  { icon: Wifi, label: 'WiFi Dual Band de mayor alcance' },
  { icon: Clock, label: 'Atención rápida en menos de 24h' },
];

interface HeroSectionProps {
  onOpenConsulta: () => void;
}

export function HeroSection({ onOpenConsulta: _onOpenConsulta }: HeroSectionProps) {
  const { catalog, seo } = useBranding();

  // Pull real featured (or first internet speed) plan from the backend catalog
  const spotlightPlan =
    catalog.services.find((p) => p.isFeatured) ||
    catalog.services.find((p) => (p.downloadMbps ?? 0) > 0) ||
    null;

  const heroSpeed = spotlightPlan?.downloadMbps ?? 500;
  const heroPriceText = spotlightPlan
    ? formatMoney(spotlightPlan.priceCents, spotlightPlan.currency)
    : 'S/ 79.90';

  const priceMatch = heroPriceText.match(/^([^\d]*)(\d+)(?:[.,](\d{2}))?$/);
  const priceSymbol = priceMatch ? priceMatch[1].trim() || 'S/' : 'S/';
  const priceWhole = priceMatch ? priceMatch[2] : '79';
  const priceCents = priceMatch && priceMatch[3] ? `,${priceMatch[3]}` : ',00';

  return (
    <div id="inicio" className="relative" style={{ backgroundColor: 'var(--isp-deep)' }}>
      {/* Full-bleed responsive Hero: Image 1 for PC/Tablet, Image 2 for Mobile — tinted to backend color */}
      <section
        className="relative overflow-hidden text-white pt-20 pb-10 md:pt-28 md:pb-20 lg:pt-32 lg:pb-24"
        style={{ backgroundColor: 'var(--isp-deep)' }}
      >
        <div
          className="absolute inset-0 pointer-events-none select-none overflow-hidden"
          aria-hidden="true"
        >
          <picture>
            <source media="(min-width: 768px)" srcSet="/images/hero-desktop.jpg" />
            <img
              src="/images/hero-mobile.jpg"
              alt=""
              fetchPriority="high"
              decoding="async"
              className="w-full h-full object-cover object-[94%_16%] md:object-[68%_center]"
            />
          </picture>

          {/* Dynamic color tint: shifts the green artwork cleanly into the backend system color */}
          <div
            className="absolute inset-0"
            style={{
              backgroundColor: 'var(--brand-accent)',
              mixBlendMode: 'color',
              opacity: 1,
            }}
          />

          {/* Subtle dark readability scrim: left on desktop, bottom on mobile */}
          <div
            className="hidden md:block absolute inset-0"
            style={{
              background:
                'linear-gradient(95deg, color-mix(in srgb, var(--isp-deep) 82%, transparent) 0%, color-mix(in srgb, var(--isp-mid) 48%, transparent) 38%, transparent 65%)',
            }}
          />
          <div
            className="md:hidden absolute inset-0"
            style={{
              background:
                'linear-gradient(0deg, color-mix(in srgb, var(--isp-deep) 94%, transparent) 0%, color-mix(in srgb, var(--isp-mid) 78%, transparent) 38%, color-mix(in srgb, var(--isp-deep) 20%, transparent) 66%, transparent 100%)',
            }}
          />

          {/* Animated fiber-optic light trails & sparks around the woman (Desktop & Tablet) */}
          <svg
            viewBox="0 0 1200 600"
            preserveAspectRatio="xMaxYMid slice"
            className="hidden md:block absolute inset-0 w-full h-full pointer-events-none"
            style={{ color: 'var(--isp-glow)' }}
            aria-hidden="true"
          >
            <defs>
              <filter id="fiberGlowDesktop" x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur stdDeviation="4" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>
            <g filter="url(#fiberGlowDesktop)" fill="none" stroke="currentColor" strokeLinecap="round">
              <path
                d="M 520 470 Q 670 360 760 220 T 1090 120"
                strokeWidth="2.2"
                className="fiber-trail"
              />
              <path
                d="M 590 520 Q 770 430 910 290 T 1180 180"
                strokeWidth="1.8"
                className="fiber-trail-slow"
              />
              <path
                d="M 640 160 Q 790 80 960 150 T 1160 70"
                strokeWidth="1.6"
                className="fiber-trail-slow"
              />
            </g>
            <g filter="url(#fiberGlowDesktop)" fill="currentColor">
              <circle cx="715" cy="185" r="3.5" className="fiber-spark" />
              <circle cx="945" cy="135" r="4" className="fiber-spark fiber-spark-delay-1" />
              <circle cx="980" cy="340" r="3.5" className="fiber-spark fiber-spark-delay-2" />
              <circle cx="670" cy="390" r="3" className="fiber-spark fiber-spark-delay-3" />
              <circle cx="1070" cy="245" r="3" className="fiber-spark fiber-spark-delay-1" />
            </g>
          </svg>

          {/* Animated fiber-optic light trails & sparks around the woman (Mobile) */}
          <svg
            viewBox="0 0 420 620"
            preserveAspectRatio="xMidYMin slice"
            className="md:hidden absolute inset-0 w-full h-full pointer-events-none"
            style={{ color: 'var(--isp-glow)' }}
            aria-hidden="true"
          >
            <defs>
              <filter id="fiberGlowMobile" x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur stdDeviation="3.5" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>
            <g filter="url(#fiberGlowMobile)" fill="none" stroke="currentColor" strokeLinecap="round">
              <path
                d="M -20 340 Q 95 220 220 170 T 440 90"
                strokeWidth="1.8"
                className="fiber-trail"
              />
              <path
                d="M 20 110 Q 170 60 300 140 T 440 240"
                strokeWidth="1.5"
                className="fiber-trail-slow"
              />
            </g>
            <g filter="url(#fiberGlowMobile)" fill="currentColor">
              <circle cx="88" cy="195" r="3" className="fiber-spark" />
              <circle cx="332" cy="138" r="3.2" className="fiber-spark fiber-spark-delay-1" />
              <circle cx="362" cy="272" r="2.8" className="fiber-spark fiber-spark-delay-2" />
              <circle cx="62" cy="308" r="2.6" className="fiber-spark fiber-spark-delay-3" />
            </g>
          </svg>

          {/* Soft bottom fade seamlessly into the marquee band */}
          <div
            className="absolute inset-x-0 bottom-0 h-16"
            style={{
              background:
                'linear-gradient(to top, var(--isp-deep) 0%, transparent 100%)',
            }}
          />
        </div>

        {/* Main Hero Content Grid */}
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-10">
          <div className="grid grid-cols-1 md:grid-cols-12 items-end md:items-center gap-8 min-h-[560px] sm:min-h-[600px] md:min-h-[400px] lg:min-h-[450px]">
            {/* Left Promo Block (bottom-centered on mobile, left-centered on PC/tablet) */}
            <div className="md:col-span-6 lg:col-span-5 flex flex-col items-center text-center md:items-start md:text-left">
              {seo?.promoEnabled && seo.promoText?.trim() && (
                <a
                  href={seo.promoCtaHref?.trim() || '#planes'}
                  className="animate-rise mb-4 inline-flex items-center gap-2 pl-1.5 pr-3.5 py-1 rounded-full bg-white/12 border border-white/25 backdrop-blur-md text-[11px] font-semibold text-white hover:bg-white/20 transition-colors"
                >
                  <span className="px-2 py-0.5 rounded-full font-extrabold text-[10px] uppercase tracking-wider isp-highlight-badge">
                    {seo.promoBadge?.trim() || 'Promo'}
                  </span>
                  <span>{seo.promoText}</span>
                </a>
              )}

              {/* Massive Speed Digits + tucked rectangular `Mbps` badge */}
              <div className="animate-rise flex items-center justify-center md:justify-start gap-2 sm:gap-3">
                <span className="font-display font-black tracking-[-0.04em] text-white text-[4.5rem] sm:text-[6.25rem] lg:text-[7.75rem] leading-[0.86] tabular-nums drop-shadow-[0_12px_28px_rgba(0,0,0,0.45)]">
                  {heroSpeed}
                </span>
                <span className="inline-flex items-center justify-center px-3 py-1 sm:px-4 sm:py-2 rounded-xl font-display font-black text-base sm:text-2xl lg:text-[1.6rem] tracking-tight shadow-lg -ml-1 sm:-ml-2 mt-1.5 sm:mt-2 isp-highlight-badge">
                  Mbps
                </span>
              </div>

              {/* Price Row: `S/` tucked snugly to the right next to the digits */}
              <div className="animate-rise-delay-1 mt-2 sm:mt-3 flex items-center justify-center md:justify-start gap-1 sm:gap-1.5">
                <div className="flex flex-col items-end justify-center leading-none">
                  <span className="px-2 py-0.5 rounded-md font-extrabold text-[10px] uppercase tracking-wider mb-1 isp-highlight-badge">
                    Desde
                  </span>
                  <span className="font-display font-black text-xl sm:text-3xl text-white">
                    {priceSymbol}
                  </span>
                </div>
                <div className="flex items-start font-display font-black text-white tabular-nums">
                  <span className="text-[3.5rem] sm:text-[4.75rem] lg:text-[5rem] leading-[0.86] tracking-[-0.03em]">
                    {priceWhole}
                  </span>
                  <div className="flex flex-col items-start leading-none ml-1 mt-1.5 sm:mt-2.5">
                    <span className="text-lg sm:text-2xl font-extrabold">{priceCents}</span>
                    <span className="text-xs sm:text-sm font-semibold text-white/85 mt-0.5 sm:mt-1">
                      /mes
                    </span>
                  </div>
                </div>
              </div>

              {/* Single sleek outlined perk capsule */}
              <div className="animate-rise-delay-2 mt-4 sm:mt-5 inline-flex items-center gap-2.5 pl-1.5 pr-4 py-1.5 rounded-full border border-white/35 bg-black/25 backdrop-blur-sm text-[11px] sm:text-xs font-bold uppercase tracking-wider text-white">
                <span className="w-5 h-5 rounded-full inline-flex items-center justify-center shrink-0 isp-highlight-badge">
                  <Plus className="w-3.5 h-3.5 stroke-[3]" />
                </span>
                Tu navegación ultra veloz
              </div>

              {/* Single wide high-contrast rectangular CTA button */}
              <a
                href="#planes"
                className="animate-rise-delay-3 mt-4 sm:mt-6 w-full max-w-[300px] min-h-[48px] sm:min-h-[50px] px-6 rounded-lg inline-flex items-center justify-center text-xs sm:text-[13px] font-extrabold uppercase tracking-wider isp-cta-btn"
              >
                Conoce otros planes
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Seamless full-bleed looping marquee strip — ZERO white gap */}
      <div
        className="relative z-10 w-full overflow-hidden border-y border-white/15 py-3.5"
        style={{
          background:
            'linear-gradient(90deg, var(--isp-deep) 0%, var(--isp-mid) 50%, var(--isp-deep) 100%)',
        }}
        aria-label="Beneficios destacados"
      >
        <div className="marquee-viewport w-full overflow-hidden">
          <div className="marquee-track items-center" style={{ gap: '2.25rem' }}>
            {[...MARQUEE_ITEMS, ...MARQUEE_ITEMS].map((item, idx) => {
              const Icon = item.icon;
              return (
                <div
                  key={`${item.label}-${idx}`}
                  aria-hidden={idx >= MARQUEE_ITEMS.length}
                  className="shrink-0 inline-flex items-center gap-3 text-white"
                >
                  <span
                    className="w-8 h-8 rounded-full inline-flex items-center justify-center shrink-0 border border-white/20"
                    style={{
                      backgroundColor: 'color-mix(in srgb, var(--brand-accent) 28%, transparent)',
                      color: 'var(--isp-glow)',
                    }}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className="text-xs sm:text-sm font-bold tracking-wide whitespace-nowrap text-white/95">
                    {item.label}
                  </span>
                  <span
                    className="w-1.5 h-1.5 rounded-full ml-4 opacity-70"
                    style={{ backgroundColor: 'var(--brand-accent)' }}
                    aria-hidden="true"
                  />
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
