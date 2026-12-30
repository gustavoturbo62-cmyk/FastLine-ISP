import { useEffect, useState, type FormEvent } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useMap,
} from '@vis.gl/react-google-maps';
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

function MapPanController({ target, zoom }: { target: { lat: number; lng: number }; zoom: number }) {
  const map = useMap();
  useEffect(() => {
    if (!map) return;
    map.panTo(target);
    map.setZoom(zoom);
  }, [map, target.lat, target.lng, zoom]);
  return null;
}

interface CoverageSectionProps {
  onRequestInstall?: (planName?: string) => void;
}

export function CoverageSection({ onRequestInstall }: CoverageSectionProps) {
  const { catalog, company, tenantSlug } = useBranding();
  const [coverage, setCoverage] = useState<CoverageData | null>(null);
  const [mapsApiKey, setMapsApiKey] = useState<string | null>(null);
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [query, setQuery] = useState('');
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<CheckResult | null>(null);
  const [geoError, setGeoError] = useState<string | null>(null);

  useEffect(() => {
    const qs = tenantSlug ? `?tenant=${encodeURIComponent(tenantSlug)}` : '';
    Promise.all([
      fetch(`/admin/api/v1/public/coverage${qs}`)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch('/admin/api/v1/public/google-maps/config')
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]).then(([covJson, mapsJson]) => {
      if (covJson?.ok && covJson.data) setCoverage(covJson.data as CoverageData);
      if (mapsJson?.ok && mapsJson.data?.apiKey) setMapsApiKey(String(mapsJson.data.apiKey));
    });
  }, [tenantSlug]);

  // Try to read user's location silently (only if permission already granted, or on click)
  useEffect(() => {
    if (!navigator.permissions || !navigator.geolocation) return;
    navigator.permissions
      .query({ name: 'geolocation' })
      .then((status) => {
        if (status.state === 'granted') {
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              setUserCoords({
                lat: Number(pos.coords.latitude.toFixed(6)),
                lng: Number(pos.coords.longitude.toFixed(6)),
              });
            },
            () => {},
            { enableHighAccuracy: false, timeout: 8000 },
          );
        }
      })
      .catch(() => {});
  }, []);

  const zones = coverage?.zones.length
    ? coverage.zones.map((z) => z.name)
    : catalog.zones;

  const activeCoords =
    result?.checkedCoords ??
    userCoords ??
    coverage?.center ?? { lat: -12.046374, lng: -77.042793 };

  const activeZoom = result?.checkedCoords
    ? 16
    : userCoords
      ? 15
      : coverage?.center?.zoom
        ? Math.round(coverage.center.zoom)
        : 13;

  const mapQuery = `${activeCoords.lat},${activeCoords.lng}`;
  const embedUrl = `https://maps.google.com/maps?q=${encodeURIComponent(mapQuery)}&t=m&z=${activeZoom}&output=embed&iwloc=near`;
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
      if (payload.lat !== undefined && payload.lng !== undefined) {
        setUserCoords({ lat: payload.lat, lng: payload.lng });
      }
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
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setUserCoords({ lat, lng });
        void runCheck({ lat, lng });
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
      className="relative w-full overflow-hidden border-t"
      style={{ borderColor: 'var(--border-subtle)' }}
    >
      {/* Full-width interactive map background */}
      <div className="relative w-full min-h-[580px] sm:min-h-[620px] lg:min-h-[650px]">
        <div className="w-full h-[360px] md:h-full md:absolute md:inset-0">
          {mapsApiKey ? (
            <APIProvider apiKey={mapsApiKey} language="es" region="PE">
              <GoogleMap
                mapId="FASTLINE_COVERAGE_FULLWIDTH_MAP"
                defaultCenter={activeCoords}
                defaultZoom={activeZoom}
                gestureHandling="cooperative"
                streetViewControl={false}
                mapTypeControl={false}
                fullscreenControl={false}
                className="w-full h-full"
              >
                <MapPanController target={activeCoords} zoom={activeZoom} />
                <AdvancedMarker position={activeCoords} title={userCoords ? 'Tu ubicación' : company.tradeName}>
                  <Pin
                    background={result?.covered ? '#10b981' : '#0070F3'}
                    borderColor="#FFFFFF"
                    glyphColor="#FFFFFF"
                    scale={1.2}
                  />
                </AdvancedMarker>
              </GoogleMap>
            </APIProvider>
          ) : (
            <iframe
              title={`Mapa de cobertura ${company.tradeName}`}
              src={embedUrl}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              className="w-full h-full border-0"
              allowFullScreen
            />
          )}
        </div>

        {/* Soft edge gradient on desktop so the floating card feels grounded over the map */}
        <div
          className="hidden md:block absolute inset-y-0 left-0 w-[45%] pointer-events-none"
          style={{
            background:
              'linear-gradient(90deg, color-mix(in srgb, var(--bg-canvas) 62%, transparent) 0%, transparent 100%)',
          }}
          aria-hidden="true"
        />

        {/* Floating Valida cobertura card layered ON TOP of the full-width map */}
        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 -mt-12 md:mt-0 md:py-12 md:min-h-[620px] lg:min-h-[650px] flex items-center pointer-events-none">
          <div
            className="pointer-events-auto w-full md:max-w-[430px] rounded-3xl border p-6 sm:p-8 backdrop-blur-xl min-w-0 mb-6 md:mb-0"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'color-mix(in srgb, var(--bg-surface) 95%, transparent)',
              boxShadow: 'var(--md3-elevation-3)',
            }}
          >
            <div className="flex items-center gap-3.5 mb-4">
              <div
                className="w-11 h-11 rounded-2xl inline-flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: 'var(--md3-accent-container)',
                  color: 'var(--brand-accent)',
                }}
              >
                <RadioTower className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p
                  className="font-mono-label text-[11px] uppercase tracking-wider"
                  style={{ color: 'var(--brand-accent)' }}
                >
                  Cobertura FTTH en vivo
                </p>
                <h2 className="text-xl sm:text-2xl font-bold tracking-tight leading-tight">
                  Valida cobertura en tu dirección
                </h2>
              </div>
            </div>

            <p
              className="text-xs sm:text-sm leading-relaxed"
              style={{ color: 'var(--text-muted)' }}
            >
              Comprobamos en tiempo real contra las zonas y cajas NAP registradas en nuestro
              módulo de mapas.
            </p>

            {/* Dynamic checker form following backend inputStyle */}
            <form onSubmit={handleSubmit} className="mt-5 space-y-2.5" autoComplete="off">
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
                    className="ui-field w-full min-w-0 h-11 pl-10 pr-3 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={checking}
                  className="h-11 px-5 rounded-full text-xs font-bold pill-cta transition-all cursor-pointer shrink-0 disabled:opacity-60"
                >
                  {checking ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Validar'}
                </button>
              </div>

              <button
                type="button"
                onClick={handleUseLocation}
                disabled={checking}
                className="w-full h-10 rounded-full border inline-flex items-center justify-center gap-2 text-xs font-semibold hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer disabled:opacity-60"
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
                    <p className="font-semibold leading-snug text-xs sm:text-sm">{result.message}</p>
                    {result.nearestDistanceMeters !== null && (
                      <p className="text-[11px] mt-1 font-mono-label" style={{ color: 'var(--text-muted)' }}>
                        Punto más cercano: {result.nearestDistanceMeters} m
                        {result.nearestNodeName ? ` (${result.nearestNodeName})` : ''}
                      </p>
                    )}
                  </div>
                </div>
                {onRequestInstall && (
                  <button
                    type="button"
                    onClick={() => onRequestInstall('')}
                    className="inline-flex items-center gap-1.5 text-xs font-bold cursor-pointer hover:underline"
                    style={{ color: 'var(--brand-accent)' }}
                  >
                    Solicitar instalación ahora
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}

            {zones.length > 0 && (
              <div className="mt-5">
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
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border hover:border-[var(--brand-accent)] transition-colors cursor-pointer"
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

            <div
              className="mt-5 pt-4 border-t flex items-center justify-between gap-2 text-xs"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <span className="font-mono-label" style={{ color: 'var(--text-muted)' }}>
                {coverage?.stats.nodesCount
                  ? `${coverage.stats.nodesCount} nodos activos`
                  : userCoords
                    ? 'Ubicación detectada'
                    : 'Google Maps activo'}
              </span>
              <a
                href={externalMapUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold hover:underline"
                style={{ color: 'var(--brand-accent)' }}
              >
                Abrir mapa
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
