import { ArrowRight, ExternalLink, MapPin, RadioTower } from 'lucide-react';
import { useBranding } from '../providers/BrandingProvider.js';
import { buildWhatsAppUrl } from '../lib/types.js';

export function CoverageSection() {
  const { catalog, company } = useBranding();
  const zones = catalog.zones;

  const mapQuery =
    company.address?.trim() ||
    (zones.length > 0 ? zones[0] : company.tradeName || 'Lima, Peru');

  const embedUrl = `https://maps.google.com/maps?q=${encodeURIComponent(mapQuery)}&t=m&z=13&output=embed&iwloc=near`;
  const externalMapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery)}`;

  const waCheckUrl = buildWhatsAppUrl(
    company.phone,
    `Hola ${company.tradeName}, deseo consultar si tienen cobertura de fibra óptica en mi dirección.`,
  );

  return (
    <section
      id="cobertura"
      className="py-16 md:py-24 border-t"
      style={{ borderColor: 'var(--border-subtle)' }}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          {/* Left column: Copy + Zones */}
          <div
            className="lg:col-span-5 rounded-3xl border p-7 sm:p-9 flex flex-col justify-between min-w-0"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
              boxShadow: 'var(--md3-elevation-1)',
            }}
          >
            <div>
              <div
                className="w-11 h-11 rounded-2xl inline-flex items-center justify-center mb-5"
                style={{
                  backgroundColor: 'var(--md3-accent-container)',
                  color: 'var(--brand-accent)',
                }}
              >
                <RadioTower className="w-5 h-5" />
              </div>
              <p
                className="font-mono-label text-[11px] uppercase tracking-wider mb-2"
                style={{ color: 'var(--brand-accent)' }}
              >
                04 · Cobertura FTTH
              </p>
              <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight leading-tight">
                Seguimos ampliando nuestra red de fibra óptica.
              </h2>
              <p
                className="mt-3 text-sm sm:text-base leading-relaxed"
                style={{ color: 'var(--text-muted)' }}
              >
                {zones.length > 0
                  ? 'Verifica si tu sector ya cuenta con despliegue activo o escríbenos para validar factibilidad técnica en tu domicilio.'
                  : 'Desplegamos infraestructura FTTH moderna para llevar conexión simétrica directamente hasta tu hogar o negocio.'}
              </p>

              {zones.length > 0 && (
                <div className="mt-6">
                  <p className="text-xs font-medium mb-2.5" style={{ color: 'var(--text-muted)' }}>
                    Zonas con cobertura registrada ({zones.length})
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {zones.map((zone) => (
                      <span
                        key={zone}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'var(--bg-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        <MapPin className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--brand-accent)' }} />
                        <span className="truncate max-w-[180px]">{zone}</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="mt-8 flex flex-wrap gap-3">
              <a
                href={
                  waCheckUrl ||
                  (company.supportEmail
                    ? `mailto:${company.supportEmail}?subject=Consulta%20de%20cobertura`
                    : '#autoatencion')
                }
                {...(waCheckUrl ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                className="min-h-[44px] px-6 rounded-full inline-flex items-center justify-center gap-2 text-sm font-medium pill-cta transition-all"
              >
                Validar mi dirección
                <ArrowRight className="w-4 h-4" />
              </a>
              <a
                href={externalMapUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-5 rounded-full inline-flex items-center justify-center gap-1.5 text-sm font-medium border transition-colors hover:bg-[var(--bg-subtle)]"
                style={{
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                Google Maps
                <ExternalLink className="w-3.5 h-3.5 opacity-70" />
              </a>
            </div>
          </div>

          {/* Right column: Interactive Google Maps Embed */}
          <div
            className="lg:col-span-7 rounded-3xl border overflow-hidden relative min-h-[340px] sm:min-h-[420px] flex flex-col"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
              boxShadow: 'var(--md3-elevation-2)',
            }}
          >
            <iframe
              title={`Mapa de cobertura ${company.tradeName}`}
              src={embedUrl}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              className="w-full h-full flex-1 border-0 min-h-[340px] sm:min-h-[420px]"
              allowFullScreen
            />

            {/* Floating address pill */}
            <div
              className="absolute bottom-4 left-4 right-4 sm:right-auto sm:max-w-sm rounded-2xl border px-4 py-3 glass-panel flex items-center gap-3"
              style={{ boxShadow: 'var(--md3-elevation-2)' }}
            >
              <span
                className="w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: 'var(--md3-accent-container)',
                  color: 'var(--brand-accent)',
                }}
              >
                <MapPin className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-mono-label uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                  Ubicación principal
                </p>
                <p className="text-sm font-semibold truncate">{mapQuery}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
