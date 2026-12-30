import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Check,
  Crosshair,
  KeyRound,
  Layers,
  Loader2,
  MapPin,
  Search,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.js';

export interface PickedLocation {
  lat: number;
  lng: number;
  coordinates: string;
  address: string;
  city: string;
  zone: string;
}

interface PlacePredictionItem {
  placeId: string;
  mainText: string;
  secondaryText: string;
  toPlace: () => google.maps.places.Place;
}

function parseCoords(raw?: string): { lat: number; lng: number } | null {
  if (!raw) return null;
  const parts = raw.split(',').map((s) => Number(s.trim()));
  if (parts.length === 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
    return { lat: parts[0], lng: parts[1] };
  }
  return null;
}

/**
 * Inner interactive map + Places API (New) Autocomplete controller.
 * Uses @vis.gl/react-google-maps, AdvancedMarkerElement, and AutocompleteSuggestion
 * (https://developers.google.com/maps/documentation/javascript/place-autocomplete-data?utm_campaign=gmp_git_agentskills_v1).
 */
function GoogleMapsPickerInner({
  pin,
  mapMode,
  searchQuery,
  onSearchQueryChange,
  onMapModeToggle,
  onPinMove,
  onPlacePicked,
  onLocateMe,
  locating,
  reversing,
}: {
  pin: { lat: number; lng: number };
  mapMode: 'roadmap' | 'hybrid';
  searchQuery: string;
  onSearchQueryChange: (v: string) => void;
  onMapModeToggle: () => void;
  onPinMove: (lat: number, lng: number) => void;
  onPlacePicked: (loc: { lat: number; lng: number; address: string; city: string; zone: string }) => void;
  onLocateMe: () => void;
  locating: boolean;
  reversing: boolean;
}) {
  const map = useMap();
  const placesLib = useMapsLibrary('places');

  const [suggestions, setSuggestions] = useState<PlacePredictionItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastFetchedQueryRef = useRef<string>('');
  const suppressNextFetchRef = useRef<boolean>(false);

  // Pan map smoothly when pin changes programmatically
  const lastPanRef = useRef<string>('');
  useEffect(() => {
    if (!map) return;
    const key = `${pin.lat.toFixed(6)},${pin.lng.toFixed(6)}`;
    if (lastPanRef.current && lastPanRef.current !== key) {
      map.panTo({ lat: pin.lat, lng: pin.lng });
    }
    lastPanRef.current = key;
  }, [map, pin.lat, pin.lng]);

  // Debounced Places API (New) AutocompleteSuggestion fetch with session token & error latching
  useEffect(() => {
    const q = searchQuery.trim();
    if (suppressNextFetchRef.current) {
      suppressNextFetchRef.current = false;
      return;
    }
    if (!placesLib || q.length < 3) {
      setSuggestions([]);
      setSearchError(null);
      return;
    }
    if (q === lastFetchedQueryRef.current) return;

    const timer = window.setTimeout(async () => {
      setSearching(true);
      setSearchError(null);
      lastFetchedQueryRef.current = q;
      try {
        if (!sessionTokenRef.current) {
          sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
        }
        const { suggestions: raw } =
          await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
            input: q,
            sessionToken: sessionTokenRef.current,
            includedRegionCodes: ['pe'],
            language: 'es',
          });

        const mapped: PlacePredictionItem[] = [];
        for (const s of raw ?? []) {
          const pred = s.placePrediction;
          if (!pred) continue;
          mapped.push({
            placeId: pred.placeId,
            mainText: pred.mainText?.text || pred.text?.text || '',
            secondaryText: pred.secondaryText?.text || '',
            toPlace: () => pred.toPlace(),
          });
        }
        setSuggestions(mapped);
      } catch (err) {
        setSuggestions([]);
        setSearchError(
          err instanceof Error
            ? 'No se pudo consultar Places API (New). Verifica que esté habilitada en tu API Key.'
            : 'Error consultando Google Places.',
        );
      } finally {
        setSearching(false);
      }
    }, 350);

    return () => window.clearTimeout(timer);
  }, [searchQuery, placesLib]);

  async function handleSelectSuggestion(item: PlacePredictionItem) {
    setSuggestions([]);
    suppressNextFetchRef.current = true;
    onSearchQueryChange(item.mainText);
    setSearching(true);
    try {
      const place = item.toPlace();
      await place.fetchFields({
        fields: ['displayName', 'formattedAddress', 'location', 'addressComponents'],
      });
      // Reset session token after place details fetch completes the billing session
      sessionTokenRef.current = null;

      const loc = place.location;
      if (!loc) return;
      const lat = Number(loc.lat().toFixed(6));
      const lng = Number(loc.lng().toFixed(6));

      const comps = place.addressComponents ?? [];
      const pick = (types: string[]) =>
        comps.find((c) => types.some((t) => c.types.includes(t)))?.longText ?? '';

      const route = pick(['route']);
      const streetNum = pick(['street_number']);
      const street = [route, streetNum].filter(Boolean).join(' ').trim();
      const zone = pick([
        'sublocality_level_1',
        'sublocality',
        'neighborhood',
        'administrative_area_level_3',
      ]);
      const city = pick(['locality', 'administrative_area_level_2', 'administrative_area_level_1']);
      const addrLabel =
        street ||
        (place.displayName && place.formattedAddress
          ? `${place.displayName} — ${place.formattedAddress.split(',').slice(0, 2).join(', ').trim()}`
          : place.formattedAddress || item.mainText);

      map?.panTo({ lat, lng });
      map?.setZoom(18);
      onPlacePicked({ lat, lng, address: addrLabel, city, zone });
    } catch {
      setSearchError('No se pudieron obtener los detalles del lugar seleccionado.');
    } finally {
      setSearching(false);
    }
  }

  const coordText = `${pin.lat.toFixed(6)}, ${pin.lng.toFixed(6)}`;

  return (
    <>
      {/* Search Bar & Map Controls */}
      <div
        className="px-5 py-3 border-b space-y-2 shrink-0 relative"
        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
      >
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Search
              className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              style={{ color: 'var(--text-muted)' }}
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
              placeholder="Buscar dirección, negocio o referencia en Google Maps (ej. Viera Market, Av. Universitaria)..."
              className="w-full h-10 pl-10 pr-9 rounded-xl border text-xs outline-none"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            />
            {searching && (
              <Loader2
                className="w-3.5 h-3.5 animate-spin absolute right-3 top-1/2 -translate-y-1/2"
                style={{ color: 'var(--brand-accent)' }}
              />
            )}
          </div>

          <button
            type="button"
            disabled={locating}
            onClick={onLocateMe}
            className="h-10 px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
            title="Usar mi ubicación GPS actual"
          >
            {locating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Crosshair className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">Mi GPS</span>
          </button>

          <button
            type="button"
            onClick={onMapModeToggle}
            className="h-10 px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>{mapMode === 'hybrid' ? 'Satélite' : 'Mapa'}</span>
          </button>
        </div>

        {searchError && (
          <p className="text-[11px]" style={{ color: 'var(--brand-danger)' }}>
            {searchError}
          </p>
        )}

        {suggestions.length > 0 && (
          <div
            className="absolute left-5 right-5 top-[calc(100%-4px)] z-30 rounded-xl border divide-y max-h-56 overflow-y-auto shadow-xl"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
            }}
          >
            {suggestions.map((s) => (
              <button
                key={s.placeId}
                type="button"
                onClick={() => void handleSelectSuggestion(s)}
                className="w-full px-3.5 py-2 text-left text-xs hover:bg-[var(--bg-subtle)] flex items-start gap-2.5 cursor-pointer"
              >
                <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-rose-500" />
                <div className="min-w-0">
                  <div className="font-semibold truncate">{s.mainText}</div>
                  {s.secondaryText && (
                    <div className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                      {s.secondaryText}
                    </div>
                  )}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Explicit height container (CF2) for Google Maps JavaScript API */}
      <div className="relative w-full h-[360px] sm:h-[400px] bg-zinc-900">
        <GoogleMap
          mapId="DEMO_MAP_ID"
          internalUsageAttributionIds={['gmp_git_agentskills_v1']}
          defaultCenter={pin}
          defaultZoom={16}
          mapTypeId={mapMode}
          gestureHandling="greedy"
          disableDefaultUI={false}
          streetViewControl={false}
          mapTypeControl={false}
          onClick={(ev) => {
            const ll = ev.detail.latLng;
            if (!ll) return;
            onPinMove(Number(ll.lat.toFixed(6)), Number(ll.lng.toFixed(6)));
          }}
        >
          <AdvancedMarker
            position={pin}
            draggable
            onDragEnd={(ev) => {
              const ll = ev.latLng;
              if (!ll) return;
              onPinMove(Number(ll.lat().toFixed(6)), Number(ll.lng().toFixed(6)));
            }}
          >
            <Pin background="#e11d48" glyphColor="#ffffff" borderColor="#9f1239" />
          </AdvancedMarker>
        </GoogleMap>

        <div className="absolute top-3 left-3 z-10 px-3 py-1.5 rounded-full bg-black/75 text-white text-[11px] font-mono backdrop-blur-sm flex items-center gap-2 pointer-events-none">
          <span className="w-2 h-2 rounded-full bg-rose-500" />
          <span>{coordText}</span>
          {reversing && <Loader2 className="w-3 h-3 animate-spin" />}
        </div>
      </div>
    </>
  );
}

export function AddressMapPickerModal({
  open,
  initialCoordinates,
  initialAddress,
  initialCity,
  initialZone,
  onClose,
  onConfirm,
}: {
  open: boolean;
  initialCoordinates?: string;
  initialAddress?: string;
  initialCity?: string;
  initialZone?: string;
  onClose: () => void;
  onConfirm: (loc: PickedLocation) => void;
}) {
  const [apiKey, setApiKey] = useState<string | null>(
    () => (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || null,
  );
  const [loadingKey, setLoadingKey] = useState(false);
  const [keyInput, setKeyInput] = useState('');
  const [savingKey, setSavingKey] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);

  const [mapMode, setMapMode] = useState<'roadmap' | 'hybrid'>('hybrid');
  const [searchQuery, setSearchQuery] = useState('');
  const [locating, setLocating] = useState(false);
  const [reversing, setReversing] = useState(false);

  const [pin, setPin] = useState<{ lat: number; lng: number }>(() => {
    return parseCoords(initialCoordinates) ?? { lat: -12.046374, lng: -77.042793 };
  });
  const [address, setAddress] = useState(initialAddress || '');
  const [city, setCity] = useState(initialCity || '');
  const [zone, setZone] = useState(initialZone || '');

  useEffect(() => {
    if (!open) return;
    const parsed = parseCoords(initialCoordinates);
    if (parsed) setPin(parsed);
    setAddress(initialAddress || '');
    setCity(initialCity || '');
    setZone(initialZone || '');
    setSearchQuery(initialAddress || '');

    if (!apiKey) {
      setLoadingKey(true);
      void apiFetch<{ configured: boolean; apiKey: string | null }>(
        '/admin/api/v1/settings/google-maps/config',
      )
        .then((res) => {
          if (res.ok && res.data.apiKey) {
            setApiKey(res.data.apiKey);
          }
        })
        .finally(() => setLoadingKey(false));
    }
  }, [open, initialCoordinates, initialAddress, initialCity, initialZone, apiKey]);

  const reverseGeocode = useCallback(async (lat: number, lng: number) => {
    setReversing(true);
    try {
      const res = await apiFetch<{
        address: string;
        city: string;
        zone: string;
      }>(`/admin/api/v1/settings/google-maps/reverse?lat=${lat}&lng=${lng}`);
      if (res.ok) {
        if (res.data.address) setAddress(res.data.address);
        if (res.data.city) setCity(res.data.city);
        if (res.data.zone) setZone(res.data.zone);
      }
    } finally {
      setReversing(false);
    }
  }, []);

  const handlePinMove = useCallback(
    (lat: number, lng: number) => {
      setPin({ lat, lng });
      void reverseGeocode(lat, lng);
    },
    [reverseGeocode],
  );

  function handleLocateMe() {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setPin({ lat, lng });
        void reverseGeocode(lat, lng);
        setLocating(false);
      },
      () => setLocating(false),
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }

  async function handleSaveApiKey() {
    const clean = keyInput.trim();
    if (clean.length < 10) {
      setKeyError('Ingresa una API Key válida de Google Maps Platform.');
      return;
    }
    setSavingKey(true);
    setKeyError(null);
    try {
      const res = await apiFetch('/admin/api/v1/settings/google-maps/config', {
        method: 'PUT',
        body: JSON.stringify({ apiKey: clean }),
      });
      if (!res.ok) {
        setKeyError(res.error.message);
        return;
      }
      setApiKey(clean);
      setKeyInput('');
    } finally {
      setSavingKey(false);
    }
  }

  if (!open) return null;

  const coordText = `${pin.lat.toFixed(6)}, ${pin.lng.toFixed(6)}`;

  return createPortal(
    <div
      className="fixed inset-0 z-[1150] flex items-center justify-center p-3 sm:p-5 bg-black/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Seleccionar dirección exacta con Google Maps API"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[92vh] rounded-3xl border overflow-hidden flex flex-col shadow-2xl"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <header
          className="px-5 py-3.5 border-b flex items-center justify-between gap-3 shrink-0"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-9 h-9 rounded-2xl inline-flex items-center justify-center shrink-0"
              style={{
                backgroundColor: 'var(--md3-accent-container)',
                color: 'var(--brand-accent)',
              }}
            >
              <MapPin className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-bold truncate">Ubicar dirección exacta</h3>
              <p className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                Busca un negocio o calle, haz clic o arrastra el pin rojo.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar mapa"
            className="w-8 h-8 rounded-full border inline-flex items-center justify-center cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        {/* Body: Loading / Key Setup / Interactive Google Maps */}
        {loadingKey ? (
          <div className="h-[360px] flex items-center justify-center">
            <Loader2 className="w-5 h-5 animate-spin opacity-60" />
          </div>
        ) : !apiKey ? (
          <div className="p-6 sm:p-8 space-y-4">
            <div className="flex items-start gap-3">
              <span
                className="w-10 h-10 rounded-2xl inline-flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: 'var(--md3-accent-container)',
                  color: 'var(--brand-accent)',
                }}
              >
                <KeyRound className="w-5 h-5" />
              </span>
              <div className="space-y-1">
                <h4 className="text-sm font-bold">Configura tu Google Maps API Key</h4>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  Para usar búsqueda de negocios/direcciones con <strong>Places API (New)</strong>,{' '}
                  <strong>Maps JavaScript API</strong> y <strong>Geocoding API</strong>, pega tu API
                  Key (se guarda cifrada en el servidor) o configura <code>GOOGLE_MAPS_API_KEY</code>{' '}
                  en <code>.env</code>.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                type="password"
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                placeholder="AIzaSy..."
                className="flex-1 min-w-[240px] h-10 px-3.5 rounded-xl border text-xs font-mono outline-none"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                }}
              />
              <button
                type="button"
                disabled={savingKey}
                onClick={() => void handleSaveApiKey()}
                className="h-10 px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                style={{
                  backgroundColor: 'var(--brand-primary)',
                  color: 'var(--brand-primary-foreground)',
                }}
              >
                {savingKey ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                <span>Guardar y activar mapa</span>
              </button>
            </div>

            {keyError && (
              <p className="text-xs" style={{ color: 'var(--brand-danger)' }}>
                {keyError}
              </p>
            )}

            <div
              className="rounded-2xl border p-3.5 text-[11px] space-y-1"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)', color: 'var(--text-muted)' }}
            >
              <div>
                • <strong>Producción:</strong> crea y restringe tu clave en{' '}
                <a
                  href="https://console.cloud.google.com/google/maps-apis/credentials?utm_campaign=gmp_git_agentskills_v1"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline font-semibold"
                  style={{ color: 'var(--brand-accent)' }}
                >
                  Google Cloud Console
                </a>{' '}
                (habilita Maps JavaScript API, Places API (New) y Geocoding API).
              </div>
              <div>
                • <strong>Pruebas sin tarjeta:</strong> puedes generar una{' '}
                <a
                  href="https://mapsplatform.google.com/maps-demo-key?utm_campaign=gmp_git_agentskills_v1"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline font-semibold"
                  style={{ color: 'var(--brand-accent)' }}
                >
                  Maps Demo Key gratuita
                </a>{' '}
                para prototipado.
              </div>
            </div>
          </div>
        ) : (
          <APIProvider apiKey={apiKey} language="es" region="PE">
            <GoogleMapsPickerInner
              pin={pin}
              mapMode={mapMode}
              searchQuery={searchQuery}
              onSearchQueryChange={setSearchQuery}
              onMapModeToggle={() => setMapMode((m) => (m === 'hybrid' ? 'roadmap' : 'hybrid'))}
              onPinMove={handlePinMove}
              onPlacePicked={(loc) => {
                setPin({ lat: loc.lat, lng: loc.lng });
                if (loc.address) setAddress(loc.address);
                if (loc.city) setCity(loc.city);
                if (loc.zone) setZone(loc.zone);
              }}
              onLocateMe={handleLocateMe}
              locating={locating}
              reversing={reversing}
            />
          </APIProvider>
        )}

        {/* Editable address confirmation fields */}
        <div
          className="px-5 py-3.5 border-t grid grid-cols-1 sm:grid-cols-2 gap-2.5 shrink-0"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
        >
          <div>
            <label className="block text-[10px] font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>
              Dirección exacta
            </label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Ej. Mz A Lt 10..."
              className="w-full h-9 px-3 rounded-xl border text-xs outline-none"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
            />
          </div>
          <div>
            <label className="block text-[10px] font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>
              Ciudad / Distrito
            </label>
            <input
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="Ej. Lima"
              className="w-full h-9 px-3 rounded-xl border text-xs outline-none"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
            />
          </div>
        </div>

        {/* Footer */}
        <footer
          className="px-5 py-3.5 border-t flex items-center justify-between gap-3 shrink-0"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
        >
          <span className="text-[11px] font-mono truncate" style={{ color: 'var(--text-muted)' }}>
            Pin: {coordText}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-xl border text-xs font-semibold cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => {
                onConfirm({
                  lat: pin.lat,
                  lng: pin.lng,
                  coordinates: coordText,
                  address: address.trim(),
                  city: city.trim(),
                  zone: zone.trim(),
                });
                onClose();
              }}
              className="h-9 px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              style={{
                backgroundColor: 'var(--brand-primary)',
                color: 'var(--brand-primary-foreground)',
              }}
            >
              <Check className="w-4 h-4" />
              <span>Guardar dirección</span>
            </button>
          </div>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
