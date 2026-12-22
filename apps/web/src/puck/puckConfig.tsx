import type { Config, Data } from '@puckeditor/core';

export interface HeroProps {
  badge: string;
  title: string;
  subtitle: string;
  primaryCtaLabel: string;
  primaryCtaHref: string;
  secondaryCtaLabel: string;
  secondaryCtaHref: string;
  imageUrl: string;
  align: 'left' | 'center';
  tone: 'light' | 'dark' | 'accent';
}

export interface HeadingProps {
  text: string;
  level: 'h1' | 'h2' | 'h3' | 'h4';
  align: 'left' | 'center' | 'right';
}

export interface RichTextProps {
  content: string;
  align: 'left' | 'center' | 'right';
  maxWidth: 'sm' | 'md' | 'lg' | 'full';
}

export interface FeatureItem {
  title: string;
  description: string;
}

export interface FeaturesGridProps {
  eyebrow: string;
  title: string;
  subtitle: string;
  columns: 2 | 3 | 4;
  items: FeatureItem[];
}

export interface PricingPlanItem {
  name: string;
  price: string;
  period: string;
  description: string;
  features: string;
  ctaLabel: string;
  ctaHref: string;
  highlighted: 'yes' | 'no';
}

export interface PricingPlansProps {
  eyebrow: string;
  title: string;
  subtitle: string;
  plans: PricingPlanItem[];
}

export interface StatItem {
  value: string;
  label: string;
}

export interface StatsBarProps {
  items: StatItem[];
}

export interface TestimonialItem {
  quote: string;
  author: string;
  role: string;
}

export interface TestimonialsProps {
  title: string;
  items: TestimonialItem[];
}

export interface FaqItem {
  question: string;
  answer: string;
}

export interface FaqSectionProps {
  title: string;
  subtitle: string;
  items: FaqItem[];
}

export interface ImageBlockProps {
  url: string;
  alt: string;
  caption: string;
  rounded: 'none' | 'md' | 'xl';
  maxWidth: 'sm' | 'md' | 'lg' | 'full';
}

export interface CtaBannerProps {
  title: string;
  subtitle: string;
  buttonLabel: string;
  buttonHref: string;
  tone: 'dark' | 'accent' | 'soft';
}

export interface ButtonItem {
  label: string;
  href: string;
  variant: 'primary' | 'secondary';
}

export interface ButtonGroupProps {
  align: 'left' | 'center' | 'right';
  buttons: ButtonItem[];
}

export interface SpacerProps {
  height: number;
}

export type FastlinePageProps = {
  Hero: HeroProps;
  Heading: HeadingProps;
  RichText: RichTextProps;
  FeaturesGrid: FeaturesGridProps;
  PricingPlans: PricingPlansProps;
  StatsBar: StatsBarProps;
  Testimonials: TestimonialsProps;
  FaqSection: FaqSectionProps;
  ImageBlock: ImageBlockProps;
  CtaBanner: CtaBannerProps;
  ButtonGroup: ButtonGroupProps;
  Spacer: SpacerProps;
  Divider: Record<string, never>;
};

export const EMPTY_PUCK_DATA: Data<FastlinePageProps> = {
  root: { props: {} },
  content: [],
  zones: {},
};

const MAX_WIDTH_CLASS: Record<string, string> = {
  sm: 'max-w-xl',
  md: 'max-w-3xl',
  lg: 'max-w-5xl',
  full: 'max-w-full',
};

const ALIGN_CLASS: Record<string, string> = {
  left: 'text-left',
  center: 'text-center mx-auto',
  right: 'text-right ml-auto',
};

export const fastlinePuckConfig: Config<FastlinePageProps> = {
  categories: {
    secciones: {
      title: 'Secciones principales',
      components: ['Hero', 'FeaturesGrid', 'PricingPlans', 'StatsBar', 'Testimonials', 'FaqSection', 'CtaBanner'],
    },
    contenido: {
      title: 'Contenido y multimedia',
      components: ['Heading', 'RichText', 'ImageBlock', 'ButtonGroup'],
    },
    espaciado: {
      title: 'Diseño y espaciado',
      components: ['Spacer', 'Divider'],
    },
  },
  components: {
    Hero: {
      label: 'Hero / Portada',
      fields: {
        badge: { type: 'text', label: 'Etiqueta superior' },
        title: { type: 'textarea', label: 'Título principal' },
        subtitle: { type: 'textarea', label: 'Subtítulo' },
        primaryCtaLabel: { type: 'text', label: 'Texto botón principal' },
        primaryCtaHref: { type: 'text', label: 'Enlace botón principal' },
        secondaryCtaLabel: { type: 'text', label: 'Texto botón secundario' },
        secondaryCtaHref: { type: 'text', label: 'Enlace botón secundario' },
        imageUrl: { type: 'text', label: 'URL imagen destacada (opcional)' },
        align: {
          type: 'select',
          label: 'Alineación',
          options: [
            { label: 'Centrado', value: 'center' },
            { label: 'Izquierda', value: 'left' },
          ],
        },
        tone: {
          type: 'select',
          label: 'Estilo de fondo',
          options: [
            { label: 'Claro', value: 'light' },
            { label: 'Oscuro', value: 'dark' },
            { label: 'Acento de marca', value: 'accent' },
          ],
        },
      },
      defaultProps: {
        badge: 'Fibra óptica simétrica',
        title: 'Internet ultra rápido para tu hogar y negocio.',
        subtitle:
          'Conecta todos tus dispositivos con estabilidad real, instalación rápida y soporte técnico local.',
        primaryCtaLabel: 'Ver planes',
        primaryCtaHref: '#planes',
        secondaryCtaLabel: 'Contáctanos',
        secondaryCtaHref: '#contacto',
        imageUrl: '',
        align: 'center',
        tone: 'light',
      },
      render: ({
        badge,
        title,
        subtitle,
        primaryCtaLabel,
        primaryCtaHref,
        secondaryCtaLabel,
        secondaryCtaHref,
        imageUrl,
        align,
        tone,
      }) => {
        const bgStyle =
          tone === 'dark'
            ? { backgroundColor: '#0f172a', color: '#f8fafc' }
            : tone === 'accent'
              ? {
                  background: 'linear-gradient(135deg, var(--brand-primary) 0%, var(--brand-accent, #2563eb) 100%)',
                  color: '#ffffff',
                }
              : { backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' };

        const mutedColor =
          tone === 'light' ? 'var(--text-muted)' : 'rgba(255,255,255,0.82)';

        return (
          <section className="w-full py-16 md:py-24 px-6" style={bgStyle}>
            <div className={`max-w-6xl mx-auto ${imageUrl ? 'grid md:grid-cols-2 gap-10 items-center' : ''}`}>
              <div className={align === 'center' && !imageUrl ? 'text-center max-w-3xl mx-auto' : 'text-left'}>
                {badge && (
                  <span
                    className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-medium mb-5 border"
                    style={{
                      borderColor: tone === 'light' ? 'var(--border-subtle)' : 'rgba(255,255,255,0.22)',
                      backgroundColor: tone === 'light' ? 'var(--bg-surface)' : 'rgba(255,255,255,0.1)',
                    }}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    {badge}
                  </span>
                )}
                <h1 className="text-4xl md:text-5xl lg:text-6xl font-semibold tracking-tight leading-[1.08]">
                  {title}
                </h1>
                {subtitle && (
                  <p
                    className={`mt-5 text-base md:text-lg leading-relaxed ${align === 'center' && !imageUrl ? 'max-w-2xl mx-auto' : 'max-w-xl'}`}
                    style={{ color: mutedColor }}
                  >
                    {subtitle}
                  </p>
                )}
                {(primaryCtaLabel || secondaryCtaLabel) && (
                  <div className={`mt-8 flex flex-wrap gap-3 ${align === 'center' && !imageUrl ? 'justify-center' : 'justify-start'}`}>
                    {primaryCtaLabel && (
                      <a
                        href={primaryCtaHref || '#'}
                        className="inline-flex items-center justify-center h-11 px-6 rounded-xl text-sm font-medium transition-opacity hover:opacity-90"
                        style={
                          tone === 'light'
                            ? { backgroundColor: 'var(--brand-primary)', color: 'var(--brand-primary-foreground)' }
                            : { backgroundColor: '#ffffff', color: '#0f172a' }
                        }
                      >
                        {primaryCtaLabel}
                      </a>
                    )}
                    {secondaryCtaLabel && (
                      <a
                        href={secondaryCtaHref || '#'}
                        className="inline-flex items-center justify-center h-11 px-6 rounded-xl text-sm font-medium border transition-opacity hover:opacity-85"
                        style={{
                          borderColor: tone === 'light' ? 'var(--border-subtle)' : 'rgba(255,255,255,0.35)',
                          backgroundColor: tone === 'light' ? 'var(--bg-surface)' : 'transparent',
                        }}
                      >
                        {secondaryCtaLabel}
                      </a>
                    )}
                  </div>
                )}
              </div>
              {imageUrl && (
                <div className="relative">
                  <img
                    src={imageUrl}
                    alt={title}
                    className="w-full h-auto rounded-2xl object-cover shadow-xl border"
                    style={{ borderColor: tone === 'light' ? 'var(--border-subtle)' : 'rgba(255,255,255,0.16)' }}
                  />
                </div>
              )}
            </div>
          </section>
        );
      },
    },

    Heading: {
      label: 'Título',
      fields: {
        text: { type: 'text', label: 'Texto' },
        level: {
          type: 'select',
          label: 'Nivel',
          options: [
            { label: 'H1 (Muy grande)', value: 'h1' },
            { label: 'H2 (Sección)', value: 'h2' },
            { label: 'H3 (Subtítulo)', value: 'h3' },
            { label: 'H4 (Pequeño)', value: 'h4' },
          ],
        },
        align: {
          type: 'select',
          label: 'Alineación',
          options: [
            { label: 'Izquierda', value: 'left' },
            { label: 'Centro', value: 'center' },
            { label: 'Derecha', value: 'right' },
          ],
        },
      },
      defaultProps: {
        text: 'Título de sección',
        level: 'h2',
        align: 'left',
      },
      render: ({ text, level, align }) => {
        const sizeMap = {
          h1: 'text-4xl md:text-5xl font-semibold tracking-tight',
          h2: 'text-2xl md:text-3xl font-semibold tracking-tight',
          h3: 'text-xl md:text-2xl font-semibold tracking-tight',
          h4: 'text-lg font-medium',
        };
        const Tag = level;
        return (
          <div className="max-w-6xl mx-auto px-6 py-4">
            <Tag className={`${sizeMap[level]} ${ALIGN_CLASS[align]}`} style={{ color: 'var(--text-primary)' }}>
              {text}
            </Tag>
          </div>
        );
      },
    },

    RichText: {
      label: 'Texto / Párrafo',
      fields: {
        content: { type: 'textarea', label: 'Contenido' },
        align: {
          type: 'select',
          label: 'Alineación',
          options: [
            { label: 'Izquierda', value: 'left' },
            { label: 'Centro', value: 'center' },
            { label: 'Derecha', value: 'right' },
          ],
        },
        maxWidth: {
          type: 'select',
          label: 'Ancho máximo',
          options: [
            { label: 'Estrecho', value: 'sm' },
            { label: 'Medio', value: 'md' },
            { label: 'Amplio', value: 'lg' },
            { label: 'Completo', value: 'full' },
          ],
        },
      },
      defaultProps: {
        content:
          'Escribe aquí el contenido principal de tu sección. Puedes separar párrafos usando saltos de línea.',
        align: 'left',
        maxWidth: 'md',
      },
      render: ({ content, align, maxWidth }) => (
        <div className="max-w-6xl mx-auto px-6 py-3">
          <div
            className={`${MAX_WIDTH_CLASS[maxWidth]} ${ALIGN_CLASS[align]} space-y-3 text-base leading-relaxed whitespace-pre-line`}
            style={{ color: 'var(--text-muted)' }}
          >
            {content}
          </div>
        </div>
      ),
    },

    FeaturesGrid: {
      label: 'Cuadrícula de beneficios',
      fields: {
        eyebrow: { type: 'text', label: 'Etiqueta' },
        title: { type: 'text', label: 'Título de sección' },
        subtitle: { type: 'textarea', label: 'Subtítulo' },
        columns: {
          type: 'select',
          label: 'Columnas',
          options: [
            { label: '2 columnas', value: 2 },
            { label: '3 columnas', value: 3 },
            { label: '4 columnas', value: 4 },
          ],
        },
        items: {
          type: 'array',
          label: 'Beneficios',
          arrayFields: {
            title: { type: 'text', label: 'Título' },
            description: { type: 'textarea', label: 'Descripción' },
          },
          getItemSummary: (item) => item.title || 'Beneficio',
        },
      },
      defaultProps: {
        eyebrow: 'Ventajas',
        title: '¿Por qué elegirnos?',
        subtitle: 'Diseñamos nuestro servicio para que navegues sin interrupciones.',
        columns: 3,
        items: [
          {
            title: 'Velocidad simétrica',
            description: 'Misma velocidad de subida y bajada para videollamadas, trabajo y streaming.',
          },
          {
            title: 'Soporte local rápido',
            description: 'Atención cercana por WhatsApp y técnicos en campo cuando lo necesitas.',
          },
          {
            title: 'Sin sorpresas en tu factura',
            description: 'Precios claros y planes transparentes que se adaptan a tu consumo.',
          },
        ],
      },
      render: ({ eyebrow, title, subtitle, columns, items }) => {
        const colClass =
          columns === 2 ? 'md:grid-cols-2' : columns === 4 ? 'md:grid-cols-2 lg:grid-cols-4' : 'md:grid-cols-3';
        return (
          <section className="max-w-6xl mx-auto px-6 py-14 md:py-20">
            {(eyebrow || title || subtitle) && (
              <div className="max-w-2xl mb-10">
                {eyebrow && (
                  <p className="text-xs font-semibold uppercase tracking-wider mb-2" style={{ color: 'var(--brand-accent, var(--brand-primary))' }}>
                    {eyebrow}
                  </p>
                )}
                {title && (
                  <h2 className="text-3xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                    {title}
                  </h2>
                )}
                {subtitle && (
                  <p className="mt-2 text-base" style={{ color: 'var(--text-muted)' }}>
                    {subtitle}
                  </p>
                )}
              </div>
            )}
            <div className={`grid grid-cols-1 ${colClass} gap-5`}>
              {items.map((item, idx) => (
                <div
                  key={`${item.title}-${idx}`}
                  className="p-6 rounded-2xl border transition-shadow hover:shadow-md"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-surface)',
                  }}
                >
                  <div
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-xs font-semibold mb-4"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      color: 'var(--brand-primary)',
                    }}
                  >
                    {String(idx + 1).padStart(2, '0')}
                  </div>
                  <h3 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                    {item.description}
                  </p>
                </div>
              ))}
            </div>
          </section>
        );
      },
    },

    PricingPlans: {
      label: 'Planes y precios',
      fields: {
        eyebrow: { type: 'text', label: 'Etiqueta' },
        title: { type: 'text', label: 'Título' },
        subtitle: { type: 'textarea', label: 'Subtítulo' },
        plans: {
          type: 'array',
          label: 'Planes',
          arrayFields: {
            name: { type: 'text', label: 'Nombre del plan' },
            price: { type: 'text', label: 'Precio (ej. S/ 69)' },
            period: { type: 'text', label: 'Periodo (ej. /mes)' },
            description: { type: 'text', label: 'Descripción corta' },
            features: { type: 'textarea', label: 'Beneficios (uno por línea)' },
            ctaLabel: { type: 'text', label: 'Texto del botón' },
            ctaHref: { type: 'text', label: 'Enlace del botón' },
            highlighted: {
              type: 'select',
              label: 'Destacar plan',
              options: [
                { label: 'No', value: 'no' },
                { label: 'Sí', value: 'yes' },
              ],
            },
          },
          getItemSummary: (item) => `${item.name || 'Plan'} · ${item.price || ''}`,
        },
      },
      defaultProps: {
        eyebrow: 'Tarifas',
        title: 'Elige el plan ideal para ti',
        subtitle: 'Instalación rápida y conexión estable en toda nuestra zona de cobertura.',
        plans: [
          {
            name: 'Hogar 100',
            price: 'S/ 59',
            period: '/mes',
            description: 'Ideal para estudio, redes y streaming HD.',
            features: '100 Mbps simétricos\nRouter WiFi incluido\nSoporte técnico local',
            ctaLabel: 'Contratar',
            ctaHref: '#contacto',
            highlighted: 'no',
          },
          {
            name: 'Familia 300',
            price: 'S/ 89',
            period: '/mes',
            description: 'Nuestro plan más popular para hogares conectados.',
            features: '300 Mbps simétricos\nWiFi Dual Band\nInstalación prioritaria\nSoporte 24/7',
            ctaLabel: 'Elegir plan',
            ctaHref: '#contacto',
            highlighted: 'yes',
          },
          {
            name: 'Empresa 600',
            price: 'S/ 149',
            period: '/mes',
            description: 'Máximo rendimiento para oficinas y comercios.',
            features: '600 Mbps simétricos\nAtención preferente\nIP fija opcional',
            ctaLabel: 'Solicitar',
            ctaHref: '#contacto',
            highlighted: 'no',
          },
        ],
      },
      render: ({ eyebrow, title, subtitle, plans }) => (
        <section id="planes" className="max-w-6xl mx-auto px-6 py-14 md:py-20">
          <div className="text-center max-w-2xl mx-auto mb-12">
            {eyebrow && (
              <p className="text-xs font-semibold uppercase tracking-wider mb-2" style={{ color: 'var(--brand-accent, var(--brand-primary))' }}>
                {eyebrow}
              </p>
            )}
            <h2 className="text-3xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              {title}
            </h2>
            {subtitle && (
              <p className="mt-2 text-base" style={{ color: 'var(--text-muted)' }}>
                {subtitle}
              </p>
            )}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {plans.map((plan, idx) => {
              const isFeatured = plan.highlighted === 'yes';
              const featureList = (plan.features || '')
                .split('\n')
                .map((l) => l.trim())
                .filter(Boolean);
              return (
                <div
                  key={`${plan.name}-${idx}`}
                  className={`p-7 rounded-2xl border flex flex-col ${isFeatured ? 'shadow-lg ring-1 ring-offset-0' : ''}`}
                  style={{
                    borderColor: isFeatured ? 'var(--brand-primary)' : 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-surface)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {plan.name}
                    </h3>
                    {isFeatured && (
                      <span
                        className="text-[11px] font-medium px-2.5 py-0.5 rounded-full"
                        style={{
                          backgroundColor: 'var(--brand-primary)',
                          color: 'var(--brand-primary-foreground)',
                        }}
                      >
                        Popular
                      </span>
                    )}
                  </div>
                  <div className="mt-4 flex items-baseline gap-1">
                    <span className="text-4xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                      {plan.price}
                    </span>
                    <span className="text-sm" style={{ color: 'var(--text-muted)' }}>
                      {plan.period}
                    </span>
                  </div>
                  {plan.description && (
                    <p className="mt-2 text-sm" style={{ color: 'var(--text-muted)' }}>
                      {plan.description}
                    </p>
                  )}
                  <ul className="mt-6 space-y-2.5 text-sm flex-1" style={{ color: 'var(--text-primary)' }}>
                    {featureList.map((feat, fIdx) => (
                      <li key={fIdx} className="flex items-start gap-2">
                        <span className="text-emerald-500 font-bold leading-5">✓</span>
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                  <a
                    href={plan.ctaHref || '#'}
                    className="mt-7 inline-flex items-center justify-center h-11 px-5 rounded-xl text-sm font-medium border transition-opacity hover:opacity-90"
                    style={
                      isFeatured
                        ? {
                            backgroundColor: 'var(--brand-primary)',
                            color: 'var(--brand-primary-foreground)',
                            borderColor: 'var(--brand-primary)',
                          }
                        : {
                            backgroundColor: 'var(--bg-subtle)',
                            color: 'var(--text-primary)',
                            borderColor: 'var(--border-subtle)',
                          }
                    }
                  >
                    {plan.ctaLabel}
                  </a>
                </div>
              );
            })}
          </div>
        </section>
      ),
    },

    StatsBar: {
      label: 'Barra de métricas',
      fields: {
        items: {
          type: 'array',
          label: 'Métricas',
          arrayFields: {
            value: { type: 'text', label: 'Valor (ej. 99.9%)' },
            label: { type: 'text', label: 'Etiqueta' },
          },
          getItemSummary: (item) => `${item.value} ${item.label}`,
        },
      },
      defaultProps: {
        items: [
          { value: '99.9%', label: 'Disponibilidad de red' },
          { value: '+2,500', label: 'Clientes conectados' },
          { value: '< 24h', label: 'Tiempo de instalación' },
          { value: '24/7', label: 'Monitoreo técnico' },
        ],
      },
      render: ({ items }) => (
        <section className="max-w-6xl mx-auto px-6 py-10">
          <div
            className="grid grid-cols-2 md:grid-cols-4 gap-6 p-8 rounded-2xl border text-center"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
            }}
          >
            {items.map((item, idx) => (
              <div key={`${item.label}-${idx}`}>
                <div className="text-3xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                  {item.value}
                </div>
                <div className="mt-1 text-xs md:text-sm" style={{ color: 'var(--text-muted)' }}>
                  {item.label}
                </div>
              </div>
            ))}
          </div>
        </section>
      ),
    },

    Testimonials: {
      label: 'Testimonios',
      fields: {
        title: { type: 'text', label: 'Título' },
        items: {
          type: 'array',
          label: 'Testimonios',
          arrayFields: {
            quote: { type: 'textarea', label: 'Cita' },
            author: { type: 'text', label: 'Autor' },
            role: { type: 'text', label: 'Cargo o ciudad' },
          },
          getItemSummary: (item) => item.author || 'Testimonio',
        },
      },
      defaultProps: {
        title: 'Lo que dicen nuestros clientes',
        items: [
          {
            quote: 'Desde que cambiamos a fibra simétrica, mis videollamadas nunca se cortan.',
            author: 'María Gómez',
            role: 'Trabajo remoto',
          },
          {
            quote: 'Excelente atención técnica y la instalación se realizó el mismo día.',
            author: 'Carlos Pérez',
            role: 'Comercio local',
          },
        ],
      },
      render: ({ title, items }) => (
        <section className="max-w-6xl mx-auto px-6 py-14 md:py-20">
          {title && (
            <h2 className="text-3xl font-semibold tracking-tight text-center mb-10" style={{ color: 'var(--text-primary)' }}>
              {title}
            </h2>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {items.map((item, idx) => (
              <blockquote
                key={`${item.author}-${idx}`}
                className="p-6 rounded-2xl border flex flex-col justify-between"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                <p className="text-sm leading-relaxed" style={{ color: 'var(--text-primary)' }}>
                  “{item.quote}”
                </p>
                <footer className="mt-5 pt-4 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                  <div className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {item.author}
                  </div>
                  {item.role && (
                    <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      {item.role}
                    </div>
                  )}
                </footer>
              </blockquote>
            ))}
          </div>
        </section>
      ),
    },

    FaqSection: {
      label: 'Preguntas frecuentes (FAQ)',
      fields: {
        title: { type: 'text', label: 'Título' },
        subtitle: { type: 'textarea', label: 'Subtítulo' },
        items: {
          type: 'array',
          label: 'Preguntas',
          arrayFields: {
            question: { type: 'text', label: 'Pregunta' },
            answer: { type: 'textarea', label: 'Respuesta' },
          },
          getItemSummary: (item) => item.question || 'Pregunta',
        },
      },
      defaultProps: {
        title: 'Preguntas frecuentes',
        subtitle: 'Resolvemos las dudas más comunes antes de instalar.',
        items: [
          {
            question: '¿Cuánto demora la instalación?',
            answer: 'Coordinamos la instalación dentro de las primeras 24 a 48 horas según cobertura.',
          },
          {
            question: '¿El router viene incluido?',
            answer: 'Sí, todos nuestros planes incluyen router en calidad de comodato.',
          },
        ],
      },
      render: ({ title, subtitle, items }) => (
        <section className="max-w-3xl mx-auto px-6 py-14 md:py-20">
          <div className="text-center mb-10">
            <h2 className="text-3xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              {title}
            </h2>
            {subtitle && (
              <p className="mt-2 text-base" style={{ color: 'var(--text-muted)' }}>
                {subtitle}
              </p>
            )}
          </div>
          <div className="space-y-3">
            {items.map((item, idx) => (
              <details
                key={`${item.question}-${idx}`}
                className="group rounded-2xl border p-5"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                <summary className="font-medium text-sm md:text-base cursor-pointer list-none flex items-center justify-between gap-4">
                  <span>{item.question}</span>
                  <span className="text-lg leading-none transition-transform group-open:rotate-45">+</span>
                </summary>
                <p className="mt-3 text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  {item.answer}
                </p>
              </details>
            ))}
          </div>
        </section>
      ),
    },

    ImageBlock: {
      label: 'Imagen',
      fields: {
        url: { type: 'text', label: 'URL de la imagen' },
        alt: { type: 'text', label: 'Texto alternativo (SEO)' },
        caption: { type: 'text', label: 'Pie de foto (opcional)' },
        rounded: {
          type: 'select',
          label: 'Bordes redondeados',
          options: [
            { label: 'Sin redondear', value: 'none' },
            { label: 'Medio', value: 'md' },
            { label: 'Grande', value: 'xl' },
          ],
        },
        maxWidth: {
          type: 'select',
          label: 'Ancho',
          options: [
            { label: 'Pequeño', value: 'sm' },
            { label: 'Medio', value: 'md' },
            { label: 'Grande', value: 'lg' },
            { label: 'Completo', value: 'full' },
          ],
        },
      },
      defaultProps: {
        url: 'https://images.unsplash.com/photo-1558494949-ef010cbdcc31?auto=format&fit=crop&w=1200&q=80',
        alt: 'Infraestructura de red de fibra óptica',
        caption: '',
        rounded: 'xl',
        maxWidth: 'lg',
      },
      render: ({ url, alt, caption, rounded, maxWidth }) => {
        const radClass = rounded === 'none' ? '' : rounded === 'md' ? 'rounded-lg' : 'rounded-2xl';
        return (
          <figure className={`px-6 py-6 mx-auto ${MAX_WIDTH_CLASS[maxWidth]}`}>
            {url ? (
              <img src={url} alt={alt || ''} className={`w-full h-auto object-cover border ${radClass}`} style={{ borderColor: 'var(--border-subtle)' }} />
            ) : (
              <div
                className={`w-full h-48 flex items-center justify-center border border-dashed text-sm ${radClass}`}
                style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
              >
                Agrega una URL de imagen en el panel derecho
              </div>
            )}
            {caption && (
              <figcaption className="mt-2.5 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                {caption}
              </figcaption>
            )}
          </figure>
        );
      },
    },

    CtaBanner: {
      label: 'Banner CTA (Llamado a acción)',
      fields: {
        title: { type: 'text', label: 'Título' },
        subtitle: { type: 'textarea', label: 'Descripción' },
        buttonLabel: { type: 'text', label: 'Texto del botón' },
        buttonHref: { type: 'text', label: 'Enlace del botón' },
        tone: {
          type: 'select',
          label: 'Estilo',
          options: [
            { label: 'Oscuro', value: 'dark' },
            { label: 'Acento de marca', value: 'accent' },
            { label: 'Suave', value: 'soft' },
          ],
        },
      },
      defaultProps: {
        title: '¿Listo para mejorar tu conexión?',
        subtitle: 'Déjanos tus datos y verificamos cobertura en tu dirección hoy mismo.',
        buttonLabel: 'Consultar cobertura',
        buttonHref: '#contacto',
        tone: 'dark',
      },
      render: ({ title, subtitle, buttonLabel, buttonHref, tone }) => {
        const style =
          tone === 'dark'
            ? { backgroundColor: '#0f172a', color: '#f8fafc' }
            : tone === 'accent'
              ? {
                  background: 'linear-gradient(135deg, var(--brand-primary) 0%, var(--brand-accent, #2563eb) 100%)',
                  color: '#ffffff',
                }
              : {
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-subtle)',
                };

        return (
          <section id="contacto" className="max-w-6xl mx-auto px-6 py-12">
            <div className="rounded-3xl p-8 md:p-12 flex flex-col md:flex-row items-start md:items-center justify-between gap-6" style={style}>
              <div className="max-w-xl">
                <h2 className="text-2xl md:text-3xl font-semibold tracking-tight">{title}</h2>
                {subtitle && (
                  <p className="mt-2 text-sm md:text-base opacity-80">{subtitle}</p>
                )}
              </div>
              {buttonLabel && (
                <a
                  href={buttonHref || '#'}
                  className="shrink-0 inline-flex items-center justify-center h-11 px-6 rounded-xl text-sm font-medium transition-opacity hover:opacity-90"
                  style={
                    tone === 'soft'
                      ? { backgroundColor: 'var(--brand-primary)', color: 'var(--brand-primary-foreground)' }
                      : { backgroundColor: '#ffffff', color: '#0f172a' }
                  }
                >
                  {buttonLabel}
                </a>
              )}
            </div>
          </section>
        );
      },
    },

    ButtonGroup: {
      label: 'Botones',
      fields: {
        align: {
          type: 'select',
          label: 'Alineación',
          options: [
            { label: 'Izquierda', value: 'left' },
            { label: 'Centro', value: 'center' },
            { label: 'Derecha', value: 'right' },
          ],
        },
        buttons: {
          type: 'array',
          label: 'Botones',
          arrayFields: {
            label: { type: 'text', label: 'Texto' },
            href: { type: 'text', label: 'Enlace' },
            variant: {
              type: 'select',
              label: 'Estilo',
              options: [
                { label: 'Principal', value: 'primary' },
                { label: 'Secundario', value: 'secondary' },
              ],
            },
          },
          getItemSummary: (item) => item.label || 'Botón',
        },
      },
      defaultProps: {
        align: 'left',
        buttons: [{ label: 'Más información', href: '#', variant: 'primary' }],
      },
      render: ({ align, buttons }) => {
        const justify = align === 'center' ? 'justify-center' : align === 'right' ? 'justify-end' : 'justify-start';
        return (
          <div className={`max-w-6xl mx-auto px-6 py-4 flex flex-wrap gap-3 ${justify}`}>
            {buttons.map((btn, idx) => (
              <a
                key={`${btn.label}-${idx}`}
                href={btn.href || '#'}
                className="inline-flex items-center justify-center h-10 px-5 rounded-xl text-sm font-medium border transition-opacity hover:opacity-90"
                style={
                  btn.variant === 'primary'
                    ? {
                        backgroundColor: 'var(--brand-primary)',
                        color: 'var(--brand-primary-foreground)',
                        borderColor: 'var(--brand-primary)',
                      }
                    : {
                        backgroundColor: 'var(--bg-surface)',
                        color: 'var(--text-primary)',
                        borderColor: 'var(--border-subtle)',
                      }
                }
              >
                {btn.label}
              </a>
            ))}
          </div>
        );
      },
    },

    Spacer: {
      label: 'Espaciador',
      fields: {
        height: { type: 'number', label: 'Altura (px)', min: 8, max: 240 },
      },
      defaultProps: { height: 48 },
      render: ({ height }) => <div style={{ height: `${Math.max(8, Math.min(240, height || 48))}px` }} aria-hidden="true" />,
    },

    Divider: {
      label: 'Línea divisoria',
      fields: {},
      defaultProps: {},
      render: () => (
        <div className="max-w-6xl mx-auto px-6 py-4">
          <hr style={{ borderColor: 'var(--border-subtle)' }} />
        </div>
      ),
    },
  },
};
