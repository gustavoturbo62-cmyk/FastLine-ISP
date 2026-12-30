import {
  ArrowDownCircle,
  ArrowUpCircle,
  Clapperboard,
  Gamepad2,
  Gauge,
  Globe,
  Headphones,
  Laptop,
  Music,
  ShieldCheck,
  Tv,
  Wifi,
} from 'lucide-react';
import { useBranding } from '../providers/BrandingProvider.js';

const STANDARD_EXPERIENCES = [
  { label: 'Streaming 4K', sub: 'Cine y series', icon: Tv, bg: '#7c3aed' },
  { label: 'Música Hi-Fi', sub: 'Sin cortes', icon: Music, bg: '#ec4899' },
  { label: 'Videollamadas', sub: 'Zoom / Meet', icon: Laptop, bg: '#2563eb' },
  { label: 'Redes sociales', sub: 'Carga al instante', icon: Globe, bg: '#0ea5e9' },
];

const PREMIUM_EXPERIENCES = [
  { label: 'Gaming Pro', sub: 'Ping ultra bajo', icon: Gamepad2, bg: '#5b21b6' },
  { label: 'Películas UHD', sub: 'HDR fluido', icon: Clapperboard, bg: '#e11d48' },
  { label: 'Soporte VIP', sub: 'Atención 24/7', icon: Headphones, bg: '#059669' },
  { label: 'WiFi Dual Band', sub: 'Mayor alcance', icon: Wifi, bg: '#9333ea' },
];

const WHY_CARDS = [
  {
    icon: Gauge,
    title: 'Más velocidad',
    desc: 'Navegación ultra fluida y una conexión estable en todos tus dispositivos.',
  },
  {
    icon: ShieldCheck,
    title: '100% Fibra Óptica',
    desc: 'Mayor estabilidad, alta disponibilidad y total confianza en cada conexión.',
  },
  {
    icon: ArrowUpCircle,
    title: 'Velocidad de subida',
    desc: 'Comparte fotos, videos y trabaja en la nube con subida simétrica real.',
  },
  {
    icon: ArrowDownCircle,
    title: 'Descargas rápidas',
    desc: 'Descarga archivos, mira contenido en 4K y juega online al máximo rendimiento.',
  },
];

export function BenefitsSection() {
  const { company } = useBranding();

  return (
    <section
      id="beneficios"
      className="py-16 md:py-24"
      style={{ backgroundColor: 'var(--bg-canvas)' }}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 space-y-20 md:space-y-24">
        {/* Part 1: "Más diversión para ti y tu familia!" (Mr. Ynet layout) */}
        <div>
          <div className="max-w-2xl mb-8">
            <h2
              className="font-display font-extrabold text-3xl sm:text-4xl tracking-tight leading-tight"
              style={{ color: 'var(--text-primary)' }}
            >
              Más diversión para ti y tu{' '}
              <span style={{ color: 'var(--brand-accent)' }}>familia</span>
            </h2>
            <p className="mt-2 text-sm sm:text-base" style={{ color: 'var(--text-muted)' }}>
              Disfruta de tus programas favoritos, juegos online y teletrabajo sin pausas ni
              congelamientos.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Standard Box */}
            <div
              className="rounded-3xl border p-6 sm:p-7 relative pt-9"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
                boxShadow: 'var(--md3-elevation-1)',
              }}
            >
              <span
                className="absolute -top-3.5 left-6 px-4 py-1 rounded-full text-xs font-extrabold uppercase tracking-wider shadow-sm isp-highlight-badge"
              >
                Experiencia Hogar
              </span>
              <div className="grid grid-cols-2 gap-3.5">
                {STANDARD_EXPERIENCES.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.label}
                      className="rounded-2xl border p-3.5 flex items-center gap-3 transition-transform hover:-translate-y-0.5"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-subtle)',
                      }}
                    >
                      <span
                        className="w-10 h-10 rounded-xl inline-flex items-center justify-center shrink-0 text-white shadow-sm"
                        style={{ backgroundColor: item.bg }}
                      >
                        <Icon className="w-5 h-5" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-bold truncate">{item.label}</p>
                        <p className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                          {item.sub}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Premium Box */}
            <div
              className="rounded-3xl border p-6 sm:p-7 relative pt-9"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
                boxShadow: 'var(--md3-elevation-1)',
              }}
            >
              <span
                className="absolute -top-3.5 left-6 px-4 py-1 rounded-full text-xs font-extrabold uppercase tracking-wider text-white shadow-sm"
                style={{
                  background: 'linear-gradient(135deg, var(--isp-bright) 0%, var(--brand-accent) 100%)',
                }}
              >
                Experiencia Ultra
              </span>
              <div className="grid grid-cols-2 gap-3.5">
                {PREMIUM_EXPERIENCES.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.label}
                      className="rounded-2xl border p-3.5 flex items-center gap-3 transition-transform hover:-translate-y-0.5"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-subtle)',
                      }}
                    >
                      <span
                        className="w-10 h-10 rounded-xl inline-flex items-center justify-center shrink-0 text-white shadow-sm"
                        style={{ backgroundColor: item.bg }}
                      >
                        <Icon className="w-5 h-5" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-bold truncate">{item.label}</p>
                        <p className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                          {item.sub}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Part 2: "¿Por qué elegir FASTLINE?" (Mr. Ynet 2-col layout + glowing neon framing) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Left lifestyle visual framed with floating geometric shapes */}
          <div className="lg:col-span-5 relative flex items-center justify-center">
            <div
              className="absolute -inset-4 rounded-[2.5rem] blur-3xl opacity-25 pointer-events-none"
              style={{
                background:
                  'radial-gradient(circle, var(--brand-accent) 0%, transparent 70%)',
              }}
              aria-hidden="true"
            />
            <div
              className="relative w-full max-w-md rounded-[2.25rem] p-3 border"
              style={{
                borderColor: 'color-mix(in srgb, var(--brand-accent) 30%, var(--border-subtle))',
                background:
                  'linear-gradient(145deg, color-mix(in srgb, var(--brand-accent) 18%, var(--bg-surface)) 0%, var(--bg-surface) 100%)',
                boxShadow: 'var(--md3-elevation-2)',
              }}
            >
              <div className="relative rounded-[1.75rem] overflow-hidden aspect-[4/3]">
                <img
                  src="/images/hero-family.jpg"
                  alt={`Familia disfrutando la fibra óptica de ${company.tradeName}`}
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover object-[70%_center]"
                />
                <div
                  className="absolute inset-0"
                  style={{
                    background:
                      'linear-gradient(180deg, color-mix(in srgb, var(--brand-accent) 10%, transparent) 0%, color-mix(in srgb, var(--isp-deep) 72%, transparent) 100%)',
                  }}
                />
                <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between gap-3">
                  <div
                    className="px-3.5 py-2 rounded-2xl backdrop-blur-md border border-white/25 text-white"
                    style={{ backgroundColor: 'color-mix(in srgb, var(--isp-deep) 82%, transparent)' }}
                  >
                    <p
                      className="text-[10px] font-bold uppercase tracking-wider"
                      style={{ color: 'var(--isp-glow)' }}
                    >
                      Estabilidad real
                    </p>
                    <p className="font-display font-black text-lg leading-none mt-0.5 tabular-nums">
                      99.9% Uptime
                    </p>
                  </div>
                  <div className="w-12 h-12 rounded-2xl isp-highlight-badge flex items-center justify-center shadow-lg shrink-0">
                    <Wifi className="w-6 h-6" />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right 2×2 benefit grid */}
          <div className="lg:col-span-7">
            <h2
              className="font-display font-extrabold text-3xl sm:text-4xl tracking-tight leading-tight mb-7"
              style={{ color: 'var(--text-primary)' }}
            >
              ¿Por qué elegir{' '}
              <span style={{ color: 'var(--brand-accent)' }}>{company.tradeName}</span>?
            </h2>

            <div className="grid grid-cols-2 gap-3 sm:gap-5">
              {WHY_CARDS.map((card) => {
                const Icon = card.icon;
                return (
                  <div
                    key={card.title}
                    className="rounded-2xl sm:rounded-3xl border p-4 sm:p-6 text-center flex flex-col items-center transition-all hover:-translate-y-1 hover:border-[var(--brand-accent)]"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-surface)',
                      boxShadow: 'var(--md3-elevation-1)',
                    }}
                  >
                    <span
                      className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl inline-flex items-center justify-center mb-2.5 sm:mb-3.5"
                      style={{
                        backgroundColor: 'var(--md3-accent-container)',
                        color: 'var(--brand-accent)',
                      }}
                    >
                      <Icon className="w-5 h-5 sm:w-6 sm:h-6" />
                    </span>
                    <h3 className="font-display font-bold text-sm sm:text-lg leading-snug mb-1 sm:mb-1.5">
                      {card.title}
                    </h3>
                    <p
                      className="text-[11px] sm:text-sm leading-relaxed"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {card.desc}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
