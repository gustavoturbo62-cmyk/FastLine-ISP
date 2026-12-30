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
  Layers,
  Loader2,
  MapPin,
  Search,
  X,
} from 'lucide-react';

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

  const lastPanRef = useRef<string>('');
  useEffect(() => {
    if (!map) return;
    const key = `${pin.lat.toFixed(6)},${pin.lng.toFixed(6)}`;
    if (lastPanRef.current && lastPanRef.current !== key) {
      map.panTo({ lat: pin.lat, lng: pin.lng });
    }
    lastPanRef.current = key;
  }, [map, pin.lat, pin.lng]);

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
      } catch {
        setSuggestions([]);
        setSearchError('No se pudo buscar sugerencias. Puedes mover el pin directamente en el mapa.');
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
      setSearchError('No se pudieron obtener los detalles de esa ubicación.');
    } finally {
      setSearching(false);
    }
  }

  const coordText = `${pin.lat.toFixed(6)}, ${pin.lng.toFixed(6)}`;

  return (
    <>
      <div
        className="px-4 sm:px-5 py-3 border-b space-y-2 shrink-0 relative z-20"
        style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
      >
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search
              className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              style={{ color: 'var(--text-muted)' }}
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
              placeholder="Buscar calle, avenida o referencia en Google Maps..."
              className="ui-field w-full h-10 pl-10 pr-9 text-xs sm:text-sm"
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
            className="h-10 px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[var(--bg-subtle)]"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
            title="Usar mi ubicación GPS actual"
          >
            {locating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Crosshair className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">Mi GPS</span>
          </button>

          <button
            type="button"
            onClick={onMapModeToggle}
            className="h-10 px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[var(--bg-subtle)]"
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
          <ul
            className="absolute left-4 right-4 sm:left-5 sm:right-5 top-[58px] rounded-2xl border overflow-hidden max-h-56 overflow-y-auto shadow-xl z-30"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            {suggestions.map((s) => (
              <li key={s.placeId}>
                <button
                  type="button"
                  onClick={() => void handleSelectSuggestion(s)}
                  className="w-full px-3.5 py-2.5 text-left flex items-start gap-2.5 border-b last:border-b-0 hover:bg-[var(--bg-subtle)] cursor-pointer transition-colors"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <MapPin
                    className="w-4 h-4 shrink-0 mt-0.5"
                    style={{ color: 'var(--brand-accent)' }}
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                      {s.mainText}
                    </p>
                    {s.secondaryText && (
                      <p className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                        {s.secondaryText}
                      </p>
                    )}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="relative flex-1 min-h-[280px] sm:min-h-[360px]">
        <GoogleMap
          mapId="FASTLINE_PUBLIC_ADDRESS_PICKER"
          defaultCenter={pin}
          defaultZoom={16}
          mapTypeId={mapMode}
          gestureHandling="greedy"
          streetViewControl={false}
          mapTypeControl={false}
          fullscreenControl={false}
          onClick={(e) => {
            const ll = e.detail.latLng;
            if (ll) onPinMove(Number(ll.lat.toFixed(6)), Number(ll.lng.toFixed(6)));
          }}
          className="w-full h-full"
        >
          <AdvancedMarker
            position={pin}
            draggable
            onDragEnd={(e) => {
              const ll = e.latLng;
              if (ll) onPinMove(Number(ll.lat().toFixed(6)), Number(ll.lng().toFixed(6)));
            }}
          >
            <Pin background="#0070F3" borderColor="#FFFFFF" glyphColor="#FFFFFF" scale={1.15} />
          </AdvancedMarker>
        </GoogleMap>

        <div
          className="absolute bottom-3 left-3 px-3 py-1.5 rounded-full text-[11px] font-mono tabular-nums backdrop-blur-md border shadow-sm flex items-center gap-2 pointer-events-none"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--bg-surface) 92%, transparent)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-primary)',
          }}
        >
          {reversing && <Loader2 className="w-3 h-3 animate-spin" style={{ color: 'var(--brand-accent)' }} />}
          <span>{coordText}</span>
        </div>
      </div>
    </>
  );
}

interface AddressMapPickerModalProps {
  open: boolean;
  initialCoordinates?: string;
  initialAddress?: string;
  onClose: () => void;
  onConfirm: (location: PickedLocation) => void;
}

export function AddressMapPickerModal({
  open,
  initialCoordinates,
  initialAddress = '',
  onClose,
  onConfirm,
}: AddressMapPickerModalProps) {
  const [apiKey, setApiKey] = useState<string | null>(null);
  const [configLoading, setConfigLoading] = useState(false);
  const [pin, setPin] = useState<{ lat: number; lng: number }>({ lat: -12.046374, lng: -77.042793 });
  const [mapMode, setMapMode] = useState<'roadmap' | 'hybrid'>('roadmap');
  const [searchQuery, setSearchQuery] = useState(initialAddress);
  const [pickedAddress, setPickedAddress] = useState(initialAddress);
  const [pickedCity, setPickedCity] = useState('');
  const [pickedZone, setPickedZone] = useState('');
  const [reversing, setReversing] = useState(false);
  const [locating, setLocating] = useState(false);

  const reverseGeocode = useCallback(async (lat: number, lng: number) => {
    setReversing(true);
    try {
      const res = await fetch(
        `/admin/api/v1/public/google-maps/reverse?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`,
      );
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        data?: { address?: string; city?: string; zone?: string };
      } | null;
      if (res.ok && json?.ok && json.data) {
        if (json.data.address) setPickedAddress(json.data.address);
        if (json.data.city) setPickedCity(json.data.city);
        if (json.data.zone) setPickedZone(json.data.zone);
      }
    } catch {
      // keep existing coordinates/address silently
    } finally {
      setReversing(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setPickedAddress(initialAddress);
    setSearchQuery(initialAddress);
    const parsed = parseCoords(initialCoordinates);
    if (parsed) setPin(parsed);

    setConfigLoading(true);
    Promise.all([
      fetch('/admin/api/v1/public/google-maps/config')
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      parsed
        ? Promise.resolve(null)
        : fetch('/admin/api/v1/public/coverage')
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null),
    ])
      .then(([cfgRes, covRes]) => {
        if (cfgRes?.ok && cfgRes.data?.apiKey) {
          setApiKey(String(cfgRes.data.apiKey));
        } else {
          setApiKey(null);
        }
        if (!parsed && covRes?.ok && covRes.data?.center) {
          const c = covRes.data.center as { lat: number; lng: number };
          if (Number.isFinite(c.lat) && Number.isFinite(c.lng)) {
            setPin({ lat: c.lat, lng: c.lng });
          }
        }
      })
      .finally(() => setConfigLoading(false));
  }, [open, initialCoordinates, initialAddress]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);

  const handlePinMove = useCallback(
    (lat: number, lng: number) => {
      setPin({ lat, lng });
      void reverseGeocode(lat, lng);
    },
    [reverseGeocode],
  );

  const handleLocateMe = () => {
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
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="map-picker-title"
    >
      <div
        className="consulta-modal-backdrop fixed inset-0 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        className="consulta-modal-panel relative z-10 w-full max-w-3xl h-[82dvh] max-h-[680px] flex flex-col rounded-[1.75rem] border overflow-hidden"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
          boxShadow: 'var(--md3-elevation-3)',
        }}
      >
        {/* Header */}
        <div
          className="px-5 py-4 border-b flex items-center justify-between gap-3 shrink-0"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="min-w-0">
            <h3 id="map-picker-title" className="text-base sm:text-lg font-semibold tracking-tight flex items-center gap-2">
              <MapPin className="w-4 h-4 shrink-0" style={{ color: 'var(--brand-accent)' }} />
              Ubica tu dirección en el mapa
            </h3>
            <p className="text-xs mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>
              Busca tu calle o arrastra el pin azul hasta tu domicilio exacto.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar mapa"
            className="h-9 w-9 aspect-square rounded-full border inline-flex items-center justify-center hover:bg-[var(--bg-subtle)] cursor-pointer shrink-0"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        {configLoading ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-2 text-sm" style={{ color: 'var(--text-muted)' }}>
            <Loader2 className="w-6 h-6 animate-spin" style={{ color: 'var(--brand-accent)' }} />
            Cargando Google Maps...
          </div>
        ) : apiKey ? (
          <APIProvider apiKey={apiKey} language="es" region="PE">
            <GoogleMapsPickerInner
              pin={pin}
              mapMode={mapMode}
              searchQuery={searchQuery}
              onSearchQueryChange={setSearchQuery}
              onMapModeToggle={() => setMapMode((m) => (m === 'roadmap' ? 'hybrid' : 'roadmap'))}
              onPinMove={handlePinMove}
              onPlacePicked={({ lat, lng, address, city, zone }) => {
                setPin({ lat, lng });
                setPickedAddress(address);
                setPickedCity(city);
                setPickedZone(zone);
              }}
              onLocateMe={handleLocateMe}
              locating={locating}
              reversing={reversing}
            />
          </APIProvider>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-3">
            <div
              className="w-12 h-12 rounded-2xl inline-flex items-center justify-center"
              style={{
                backgroundColor: 'var(--md3-accent-container)',
                color: 'var(--brand-accent)',
              }}
            >
              <MapPin className="w-6 h-6" />
            </div>
            <p className="text-sm font-semibold">Google Maps no está configurado aún</p>
            <p className="text-xs max-w-sm" style={{ color: 'var(--text-muted)' }}>
              Puedes cerrar esta ventana y escribir tu dirección manualmente en el formulario.
            </p>
          </div>
        )}

        {/* Footer */}
        <div
          className="px-4 sm:px-5 py-3.5 border-t flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
        >
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
              Dirección seleccionada
            </p>
            <p className="text-xs sm:text-sm font-semibold truncate">
              {pickedAddress || `${pin.lat.toFixed(6)}, ${pin.lng.toFixed(6)}`}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 rounded-full border text-xs font-semibold hover:bg-[var(--bg-subtle)] cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => {
                onConfirm({
                  lat: pin.lat,
                  lng: pin.lng,
                  coordinates: `${pin.lat.toFixed(6)}, ${pin.lng.toFixed(6)}`,
                  address: pickedAddress || `${pin.lat.toFixed(6)}, ${pin.lng.toFixed(6)}`,
                  city: pickedCity,
                  zone: pickedZone,
                });
                onClose();
              }}
              className="h-10 px-5 rounded-full inline-flex items-center gap-1.5 text-xs font-semibold pill-cta cursor-pointer"
            >
              <Check className="w-4 h-4" />
              Confirmar ubicación
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
