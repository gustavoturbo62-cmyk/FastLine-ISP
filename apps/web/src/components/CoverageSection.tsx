import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Loader2,
  LocateFixed,
  MapPin,
  RadioTower,
  Search,
} from 'lucide-react';
import { useBranding } from '../providers/BrandingProvider.js';

interface CoverageData {
  center: { lat: number; lng: number; zoom: number } | null;
  projectName: string | null;
  zones: Array<{ id: string; name: string; color: string }>;
  stats: { zonesCount: number; nodesCount: number; napCount: number };
}

interface CheckResult {
  covered: boolean;
  zoneName: string | null;
  nearestDistanceMeters: number | null;
  nearestNodeName: string | null;
  checkedCoords?: { lat: number; lng: number };
  message: string;
}

interface CoverageSectionProps {
  onRequestInstall?: (planName?: string) => void;
}

export function CoverageSection({ onRequestInstall }: CoverageSectionProps) {
  const { catalog, company, tenantSlug } = useBranding();
  const [coverage, setCoverage] = useState<CoverageData | null>(null);
  const [query, setQuery] = useState('');
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<CheckResult | null>(null);
  const [geoError, setGeoError] = useState<string | null>(null);

  useEffect(() => {
    const qs = tenantSlug ? `?tenant=${encodeURIComponent(tenantSlug)}` : '';
    fetch(`/admin/api/v1/public/coverage${qs}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (json?.ok && json.data) setCoverage(json.data as CoverageData);
      })
      .catch(() => {});
  }, [tenantSlug]);

  const zones = coverage?.zones.length
    ? coverage.zones.map((z) => z.name)
    : catalog.zones;

  const mapCoords = result?.checkedCoords ?? coverage?.center ?? null;
  const mapQuery = mapCoords
    ? `${mapCoords.lat},${mapCoords.lng}`
    : company.address?.trim() || (zones.length > 0 ? zones[0] : company.tradeName || 'Lima, Peru');

  const mapZoom = result?.checkedCoords ? 16 : coverage?.center?.zoom ? Math.round(coverage.center.zoom) : 13;
  const embedUrl = `https://maps.google.com/maps?q=${encodeURIComponent(mapQuery)}&t=m&z=${mapZoom}&output=embed&iwloc=near`;
  const externalMapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery)}`;

  const runCheck = async (payload: { lat?: number; lng?: number; query?: string }) => {
    setChecking(true);
    setGeoError(null);
    setResult(null);
    try {
      const res = await fetch('/admin/api/v1/public/coverage/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, tenantSlug: tenantSlug || undefined }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setGeoError(json?.error?.message || 'No se pudo validar cobertura.');
        return;
      }
      setResult(json.data as CheckResult);
    } catch {
      setGeoError('No se pudo conectar con el servidor de mapas.');
    } finally {
      setChecking(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!query.trim()) {
      setGeoError('Escribe una zona o sector, o usa tu ubicación GPS.');
      return;
    }
    void runCheck({ query: query.trim() });
  };

  const handleUseLocation = () => {
    if (!navigator.geolocation) {
      setGeoError('Tu navegador no permite geolocalización.');
      return;
    }
    setChecking(true);
    setGeoError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        void runCheck({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      },
      () => {
        setChecking(false);
        setGeoError('No pudimos obtener tu ubicación. Verifica los permisos o escribe tu zona.');
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  return (
    <section
      id="cobertura"
      className="py-16 md:py-24 border-t"
      style={{ borderColor: 'var(--border-subtle)' }}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          {/* Left column: Dynamic Coverage Validator backed by Maps module */}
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
                04 · Cobertura FTTH en vivo
              </p>
              <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight leading-tight">
                Valida cobertura en tu dirección.
              </h2>
              <p
                className="mt-3 text-sm leading-relaxed"
                style={{ color: 'var(--text-muted)' }}
              >
                Comprobamos en tiempo real contra las zonas y cajas NAP registradas en nuestro
                módulo de mapas.
              </p>

              {/* Dynamic checker form */}
              <form onSubmit={handleSubmit} className="mt-6 space-y-2.5" autoComplete="off">
                <div className="flex gap-2">
                  <div className="relative flex-1 min-w-0">
                    <Search
                      className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      style={{ color: 'var(--text-muted)' }}
                    />
                    <input
                      type="text"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Escribe tu zona o sector"
                      className="w-full min-w-0 h-11 pl-10 pr-3 rounded-full border text-sm outline-none focus:border-[var(--brand-accent)]"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-canvas)',
                      }}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={checking}
                    className="h-11 px-5 rounded-full text-xs font-medium pill-cta transition-all cursor-pointer shrink-0 disabled:opacity-60"
                  >
                    {checking ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Validar'}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleUseLocation}
                  disabled={checking}
                  className="w-full h-10 rounded-full border inline-flex items-center justify-center gap-2 text-xs font-medium hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer disabled:opacity-60"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <LocateFixed className="w-3.5 h-3.5" style={{ color: 'var(--brand-accent)' }} />
                  Validar con mi ubicación GPS
                </button>
              </form>

              {geoError && (
                <div
                  role="alert"
                  className="mt-4 p-3 rounded-2xl border flex items-start gap-2 text-xs"
                  style={{
                    borderColor: 'color-mix(in srgb, var(--brand-danger) 30%, transparent)',
                    backgroundColor: 'var(--md3-danger-container)',
                    color: 'var(--brand-danger)',
                  }}
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{geoError}</span>
                </div>
              )}

              {result && (
                <div
                  className="mt-4 p-4 rounded-2xl border space-y-2"
                  style={{
                    borderColor: result.covered
                      ? 'color-mix(in srgb, #10b981 35%, transparent)'
                      : 'color-mix(in srgb, #f59e0b 35%, transparent)',
                    backgroundColor: result.covered
                      ? 'color-mix(in srgb, #10b981 10%, transparent)'
                      : 'color-mix(in srgb, #f59e0b 10%, transparent)',
                  }}
                >
                  <div className="flex items-start gap-2.5 text-sm">
                    <CheckCircle2
                      className={`w-4 h-4 shrink-0 mt-0.5 ${result.covered ? 'text-emerald-500' : 'text-amber-500'}`}
                    />
                    <div>
                      <p className="font-medium leading-snug">{result.message}</p>
                      {result.nearestDistanceMeters !== null && (
                        <p className="text-xs mt-1 font-mono-label" style={{ color: 'var(--text-muted)' }}>
                          Punto de red más cercano: {result.nearestDistanceMeters} m
                          {result.nearestNodeName ? ` (${result.nearestNodeName})` : ''}
                        </p>
                      )}
                    </div>
                  </div>
                  {onRequestInstall && (
                    <button
                      type="button"
                      onClick={() => onRequestInstall('')}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer hover:underline"
                      style={{ color: 'var(--brand-accent)' }}
                    >
                      Solicitar instalación ahora
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}

              {zones.length > 0 && (
                <div className="mt-6">
                  <p className="text-xs font-medium mb-2" style={{ color: 'var(--text-muted)' }}>
                    Zonas activas ({zones.length})
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {zones.map((zone) => (
                      <button
                        key={zone}
                        type="button"
                        onClick={() => {
                          setQuery(zone);
                          void runCheck({ query: zone });
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border hover:border-[var(--brand-accent)] transition-colors cursor-pointer"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'var(--bg-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        <MapPin className="w-3 h-3 shrink-0" style={{ color: 'var(--brand-accent)' }} />
                        <span className="truncate max-w-[160px]">{zone}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="mt-6 pt-4 border-t flex items-center justify-between gap-2 text-xs" style={{ borderColor: 'var(--border-subtle)' }}>
              <span className="font-mono-label" style={{ color: 'var(--text-muted)' }}>
                {coverage?.stats.nodesCount
                  ? `${coverage.stats.nodesCount} nodos activos en mapa`
                  : 'Google Maps integrado'}
              </span>
              <a
                href={externalMapUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium hover:underline"
                style={{ color: 'var(--brand-accent)' }}
              >
                Abrir mapa
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>

          {/* Right column: Interactive Google Maps Embed */}
          <div
            className="lg:col-span-7 rounded-3xl border overflow-hidden relative min-h-[360px] sm:min-h-[460px] flex flex-col"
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
              className="w-full h-full flex-1 border-0 min-h-[360px] sm:min-h-[460px]"
              allowFullScreen
            />

            <div
              className="absolute bottom-4 left-4 right-4 sm:right-auto sm:max-w-sm rounded-2xl border px-4 py-3 backdrop-blur-xl flex items-center gap-3"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'color-mix(in srgb, var(--bg-surface) 94%, transparent)',
                boxShadow: 'var(--md3-elevation-2)',
              }}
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
                  {result?.checkedCoords ? 'Ubicación consultada' : coverage?.projectName || 'Ubicación principal'}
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
