import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Box,
  Compass,
  KeyRound,
  Loader2,
  RotateCcw,
  RotateCw,
} from 'lucide-react';
import {
  FTTH_NODE_TYPE_COLORS,
  type FtthCableDto,
  type FtthNodeDto,
  type FtthNodeType,
  type FtthTraceResult,
  type FtthZoneDto,
} from '@fastline/shared';
import { apiFetch } from '../../lib/api.js';
import type { BaseMapStyleId } from '../../lib/ftthGeo.js';

export interface FtthMapController {
  flyTo: (lat: number, lng: number, zoom?: number) => void;
  getCenter: () => { lat: number; lng: number } | null;
  getZoom: () => number | null;
}

export interface FtthGoogleMapCanvasProps {
  baseStyle: BaseMapStyleId;
  terrain3d: boolean;
  photorealistic3d: boolean;
  onTogglePhotorealistic3d: (next: boolean) => void;
  nodes: FtthNodeDto[];
  cables: FtthCableDto[];
  zones: FtthZoneDto[];
  visibleNodeTypes: Record<FtthNodeType, boolean>;
  searchText: string;
  heatmapMode: boolean;
  showLabels: boolean;
  selectedNodeId: string | null;
  selectedCableId: string | null;
  traceResult: FtthTraceResult | null;
  tool: string;
  draftPoints: Array<[number, number]>;
  viabilityPin: { lat: number; lng: number; feasible: boolean } | null;
  defaultCenter?: { lat: number; lng: number };
  defaultZoom?: number;
  onMapClick: (lat: number, lng: number) => void;
  onNodeClick: (node: FtthNodeDto) => void;
  onNodeDragEnd: (node: FtthNodeDto, lat: number, lng: number) => void;
  onCableClick: (cable: FtthCableDto) => void;
}

function getOccupancyColor(node: FtthNodeDto): string {
  if (node.status === 'FAULT') return '#ef4444';
  const sum = node.portSummary;
  if (!sum || sum.total === 0) return FTTH_NODE_TYPE_COLORS[node.type];
  const pct = (sum.occupied / sum.total) * 100;
  if (pct >= 85) return '#ef4444';
  if (pct >= 50) return '#f59e0b';
  return '#10b981';
}

const NODE_SHORT: Record<FtthNodeType, string> = {
  POP: 'POP',
  POLE: 'P',
  NAP: 'NAP',
  CTO: 'CTO',
  SPLICE_BOX: 'CE',
  RESERVE: 'RES',
  CLIENT: 'CLI',
};

/**
 * Renders Google Maps Vector overlays (Polygons for zones, Polylines for cables/trace/drafts)
 * and controls smooth 2D/3D camera tilt & rotation.
 */
function FtthVectorLayers({
  controllerRef,
  terrain3d,
  nodes,
  cables,
  zones,
  selectedCableId,
  traceResult,
  tool,
  draftPoints,
  onMapClick,
  onCableClick,
}: {
  controllerRef: React.MutableRefObject<FtthMapController | null>;
  terrain3d: boolean;
  nodes: FtthNodeDto[];
  cables: FtthCableDto[];
  zones: FtthZoneDto[];
  selectedCableId: string | null;
  traceResult: FtthTraceResult | null;
  tool: string;
  draftPoints: Array<[number, number]>;
  onMapClick: (lat: number, lng: number) => void;
  onCableClick: (cable: FtthCableDto) => void;
}) {
  const map = useMap();
  const polygonsRef = useRef<google.maps.Polygon[]>([]);
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const traceLinesRef = useRef<google.maps.Polyline[]>([]);
  const draftOverlayRef = useRef<google.maps.Polyline | google.maps.Polygon | null>(null);
  const onMapClickRef = useRef(onMapClick);
  const onCableClickRef = useRef(onCableClick);

  useEffect(() => {
    onMapClickRef.current = onMapClick;
  }, [onMapClick]);
  useEffect(() => {
    onCableClickRef.current = onCableClick;
  }, [onCableClick]);

  // Expose imperative camera methods to MapsPage
  useEffect(() => {
    if (!map) return;
    controllerRef.current = {
      flyTo: (lat: number, lng: number, zoom?: number) => {
        if (typeof zoom === 'number') {
          map.moveCamera({
            center: { lat, lng },
            zoom,
            tilt: terrain3d ? 55 : 0,
          });
        } else {
          map.panTo({ lat, lng });
        }
      },
      getCenter: () => {
        const c = map.getCenter();
        return c ? { lat: c.lat(), lng: c.lng() } : null;
      },
      getZoom: () => map.getZoom() ?? null,
    };
    return () => {
      controllerRef.current = null;
    };
  }, [map, controllerRef, terrain3d]);

  // Smoothly toggle 3D tilt/heading when terrain3d changes
  useEffect(() => {
    if (!map) return;
    if (terrain3d) {
      const z = map.getZoom() ?? 15;
      map.moveCamera({
        tilt: 55,
        heading: map.getHeading() || -20,
        zoom: Math.max(z, 16),
      });
    } else {
      map.moveCamera({ tilt: 0, heading: 0 });
    }
  }, [map, terrain3d]);

  // Click listener for placing nodes / drawing cables / zones / viability
  useEffect(() => {
    if (!map) return;
    const listener = map.addListener('click', (ev: google.maps.MapMouseEvent) => {
      if (!ev.latLng) return;
      onMapClickRef.current(ev.latLng.lat(), ev.latLng.lng());
    });
    return () => {
      listener.remove();
    };
  }, [map]);

  // Coverage Zones (google.maps.Polygon)
  useEffect(() => {
    polygonsRef.current.forEach((p) => p.setMap(null));
    polygonsRef.current = [];
    if (!map || typeof google === 'undefined') return;

    for (const z of zones) {
      const path = (z.coordinates ?? []).map(([lng, lat]) => ({ lat, lng }));
      if (path.length < 3) continue;
      const poly = new google.maps.Polygon({
        paths: path,
        strokeColor: z.color || '#0ea5e9',
        strokeOpacity: 0.85,
        strokeWeight: 2,
        fillColor: z.color || '#0ea5e9',
        fillOpacity: 0.16,
        clickable: tool === 'select',
        map,
      });
      polygonsRef.current.push(poly);
    }

    return () => {
      polygonsRef.current.forEach((p) => p.setMap(null));
      polygonsRef.current = [];
    };
  }, [map, zones, tool]);

  // Fiber Cables (google.maps.Polyline)
  useEffect(() => {
    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];
    if (!map || typeof google === 'undefined') return;

    for (const c of cables) {
      const path = (c.coordinates ?? []).map(([lng, lat]) => ({ lat, lng }));
      if (path.length < 2) continue;
      const isSelected = c.id === selectedCableId;
      const isFault = c.status === 'FAULT';
      const strokeColor = isFault ? '#ef4444' : c.color || '#2563eb';
      const line = new google.maps.Polyline({
        path,
        strokeColor,
        strokeOpacity: isSelected ? 1 : 0.9,
        strokeWeight: isSelected ? 6 : c.type === 'BACKBONE' ? 4.5 : 3,
        zIndex: isSelected ? 20 : isFault ? 15 : 5,
        clickable: true,
        map,
      });
      line.addListener('click', () => {
        onCableClickRef.current(c);
      });
      polylinesRef.current.push(line);
    }

    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, [map, cables, selectedCableId]);

  // Optical Trace Highlight Path
  useEffect(() => {
    traceLinesRef.current.forEach((p) => p.setMap(null));
    traceLinesRef.current = [];
    if (!map || !traceResult || typeof google === 'undefined') return;

    const nodeIds = new Set(traceResult.pathNodeIds ?? []);
    const cableIds = new Set(traceResult.pathCableIds ?? []);
    const traceCoords: google.maps.LatLngLiteral[] = [];
    for (const nid of traceResult.pathNodeIds ?? []) {
      const found = nodes.find((n) => n.id === nid);
      if (found) traceCoords.push({ lat: found.lat, lng: found.lng });
    }

    if (cableIds.size > 0) {
      for (const c of cables) {
        if (!cableIds.has(c.id)) continue;
        const path = (c.coordinates ?? []).map(([lng, lat]) => ({ lat, lng }));
        if (path.length < 2) continue;
        traceLinesRef.current.push(
          new google.maps.Polyline({
            path,
            strokeColor: '#06b6d4',
            strokeOpacity: 0.45,
            strokeWeight: 10,
            zIndex: 30,
            clickable: false,
            map,
          }),
          new google.maps.Polyline({
            path,
            strokeColor: '#22d3ee',
            strokeOpacity: 1,
            strokeWeight: 3.5,
            zIndex: 31,
            clickable: false,
            map,
          }),
        );
      }
    } else if (traceCoords.length >= 2) {
      const glow = new google.maps.Polyline({
        path: traceCoords,
        strokeColor: '#06b6d4',
        strokeOpacity: 0.45,
        strokeWeight: 10,
        zIndex: 30,
        clickable: false,
        map,
      });
      const core = new google.maps.Polyline({
        path: traceCoords,
        strokeColor: '#22d3ee',
        strokeOpacity: 1,
        strokeWeight: 3.5,
        zIndex: 31,
        clickable: false,
        map,
      });
      traceLinesRef.current.push(glow, core);
    } else if (nodeIds.size > 0) {
      // Fallback highlight any cable connecting traced nodes
      for (const c of cables) {
        if (c.fromNodeId && c.toNodeId && nodeIds.has(c.fromNodeId) && nodeIds.has(c.toNodeId)) {
          const line = new google.maps.Polyline({
            path: (c.coordinates ?? []).map(([lng, lat]) => ({ lat, lng })),
            strokeColor: '#22d3ee',
            strokeOpacity: 1,
            strokeWeight: 5,
            zIndex: 31,
            clickable: false,
            map,
          });
          traceLinesRef.current.push(line);
        }
      }
    }

    return () => {
      traceLinesRef.current.forEach((p) => p.setMap(null));
      traceLinesRef.current = [];
    };
  }, [map, traceResult, nodes, cables]);

  // Draft Cable / Zone / Measure Preview
  useEffect(() => {
    draftOverlayRef.current?.setMap(null);
    draftOverlayRef.current = null;
    if (!map || draftPoints.length === 0 || typeof google === 'undefined') return;

    const path = draftPoints.map(([lng, lat]) => ({ lat, lng }));
    if (tool === 'zone' && path.length >= 3) {
      draftOverlayRef.current = new google.maps.Polygon({
        paths: path,
        strokeColor: '#0ea5e9',
        strokeOpacity: 0.9,
        strokeWeight: 2,
        fillColor: '#0ea5e9',
        fillOpacity: 0.22,
        clickable: false,
        zIndex: 25,
        map,
      });
    } else if (path.length >= 2) {
      draftOverlayRef.current = new google.maps.Polyline({
        path,
        strokeColor: tool === 'measure' ? '#f59e0b' : '#2563eb',
        strokeOpacity: 0.95,
        strokeWeight: 3.5,
        icons: [
          {
            icon: { path: 'M 0,-1 0,1', strokeOpacity: 1, scale: 3 },
            offset: '0',
            repeat: '12px',
          },
        ],
        clickable: false,
        zIndex: 25,
        map,
      });
    }

    return () => {
      draftOverlayRef.current?.setMap(null);
      draftOverlayRef.current = null;
    };
  }, [map, draftPoints, tool]);

  // Floating 3D Tilt / Rotate Quick Controls when 3D mode is active
  if (!terrain3d || !map) return null;

  return (
    <div
      className="absolute bottom-5 right-3 z-20 flex flex-col gap-1.5 p-1.5 rounded-2xl border shadow-xl backdrop-blur-md"
      style={{
        backgroundColor: 'color-mix(in srgb, var(--bg-surface) 92%, transparent)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      <div className="flex items-center gap-1">
        <button
          type="button"
          title="Girar cámara izquierda (-25°)"
          onClick={() => map.moveCamera({ heading: (map.getHeading() ?? 0) - 25 })}
          className="w-8 h-8 rounded-xl border inline-flex items-center justify-center cursor-pointer hover:border-[var(--brand-accent)]"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          title="Orientar al Norte (0°)"
          onClick={() => map.moveCamera({ heading: 0, tilt: 55 })}
          className="w-8 h-8 rounded-xl border inline-flex items-center justify-center cursor-pointer hover:border-[var(--brand-accent)]"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
        >
          <Compass className="w-3.5 h-3.5" style={{ color: 'var(--brand-accent)' }} />
        </button>
        <button
          type="button"
          title="Girar cámara derecha (+25°)"
          onClick={() => map.moveCamera({ heading: (map.getHeading() ?? 0) + 25 })}
          className="w-8 h-8 rounded-xl border inline-flex items-center justify-center cursor-pointer hover:border-[var(--brand-accent)]"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
        >
          <RotateCw className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

/**
 * Photorealistic 3D Tiles view powered by Google Maps `maps3d` library (`Map3DElement`).
 * Mounted imperatively per CF8 (no JSX object props passed to Web Components).
 */
function FtthPhotorealistic3dView({
  center,
  nodes,
  cables,
  zones,
  heatmapMode,
  onNodeClick,
  onFallbackVector,
}: {
  center: { lat: number; lng: number };
  nodes: FtthNodeDto[];
  cables: FtthCableDto[];
  zones: FtthZoneDto[];
  heatmapMode: boolean;
  onNodeClick: (node: FtthNodeDto) => void;
  onFallbackVector: () => void;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const maps3dLib = useMapsLibrary('maps3d' as Parameters<typeof useMapsLibrary>[0]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !maps3dLib) return;

    const lib = maps3dLib as unknown as {
      Map3DElement?: new (opts?: Record<string, unknown>) => HTMLElement;
      Marker3DElement?: new (opts?: Record<string, unknown>) => HTMLElement;
      Marker3DInteractiveElement?: new (opts?: Record<string, unknown>) => HTMLElement;
      Polyline3DElement?: new (opts?: Record<string, unknown>) => HTMLElement;
      Polygon3DElement?: new (opts?: Record<string, unknown>) => HTMLElement;
      MapMode?: { HYBRID?: string; SATELLITE?: string };
      AltitudeMode?: { CLAMP_TO_GROUND?: string; RELATIVE_TO_GROUND?: string };
    };

    if (!lib.Map3DElement) {
      setErrorMsg('La librería maps3d no está habilitada para esta clave de Google Maps.');
      return;
    }

    host.innerHTML = '';
    try {
      const map3d = new lib.Map3DElement({
        center: { lat: center.lat, lng: center.lng, altitude: 0 },
        range: 900,
        tilt: 60,
        heading: -20,
        mode: lib.MapMode?.HYBRID ?? 'HYBRID',
      });
      map3d.style.width = '100%';
      map3d.style.height = '100%';
      map3d.style.display = 'block';
      host.appendChild(map3d);

      // Render coverage zones in 3D
      if (lib.Polygon3DElement) {
        for (const z of zones) {
          const coords = (z.coordinates ?? []).map(([lng, lat]) => ({
            lat,
            lng,
            altitude: 2,
          }));
          if (coords.length < 3) continue;
          const poly = new lib.Polygon3DElement({
            strokeColor: z.color || '#0ea5e9',
            strokeWidth: 2,
            fillColor: `${z.color || '#0ea5e9'}33`,
            altitudeMode: lib.AltitudeMode?.CLAMP_TO_GROUND ?? 'CLAMP_TO_GROUND',
          });
          (poly as unknown as { outerCoordinates: unknown }).outerCoordinates = coords;
          map3d.appendChild(poly);
        }
      }

      // Render cables in 3D
      if (lib.Polyline3DElement) {
        for (const c of cables) {
          const coords = (c.coordinates ?? []).map(([lng, lat]) => ({
            lat,
            lng,
            altitude: 6,
          }));
          if (coords.length < 2) continue;
          const line = new lib.Polyline3DElement({
            strokeColor: c.status === 'FAULT' ? '#ef4444' : c.color || '#2563eb',
            strokeWidth: c.type === 'BACKBONE' ? 5 : 3,
            altitudeMode: lib.AltitudeMode?.RELATIVE_TO_GROUND ?? 'RELATIVE_TO_GROUND',
          });
          (line as unknown as { coordinates: unknown }).coordinates = coords;
          map3d.appendChild(line);
        }
      }

      // Render nodes in 3D
      const MarkerCtor = lib.Marker3DInteractiveElement ?? lib.Marker3DElement;
      if (MarkerCtor) {
        for (const n of nodes) {
          const marker = new MarkerCtor({
            position: { lat: n.lat, lng: n.lng, altitude: 8 },
            label: `${NODE_SHORT[n.type]} · ${n.name}`,
            altitudeMode: lib.AltitudeMode?.RELATIVE_TO_GROUND ?? 'RELATIVE_TO_GROUND',
          });
          marker.addEventListener('gmp-click', () => onNodeClick(n));
          marker.addEventListener('click', () => onNodeClick(n));
          // Color cue via data attribute
          marker.dataset.color = heatmapMode ? getOccupancyColor(n) : FTTH_NODE_TYPE_COLORS[n.type];
          map3d.appendChild(marker);
        }
      }
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No se pudo inicializar el visor 3D fotorrealista (requiere WebGL2).',
      );
    }

    return () => {
      host.innerHTML = '';
    };
  }, [maps3dLib, center.lat, center.lng, nodes, cables, zones, heatmapMode, onNodeClick]);

  if (errorMsg) {
    return (
      <div
        className="w-full h-full flex flex-col items-center justify-center p-6 text-center gap-3"
        style={{ backgroundColor: 'var(--bg-canvas)' }}
      >
        <Box className="w-8 h-8 opacity-60" />
        <div className="text-sm font-semibold">3D Fotorrealista no disponible</div>
        <p className="text-xs max-w-md" style={{ color: 'var(--text-muted)' }}>
          {errorMsg}
        </p>
        <button
          type="button"
          onClick={onFallbackVector}
          className="h-9 px-4 rounded-xl text-xs font-semibold text-white cursor-pointer"
          style={{ backgroundColor: 'var(--brand-accent)' }}
        >
          Volver a Vista 3D Vectorial
        </button>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full">
      <div ref={hostRef} className="w-full h-full" />
      {!maps3dLib && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/25 backdrop-blur-[1px]">
          <div
            className="px-4 py-2 rounded-full border text-xs flex items-center gap-2"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
          >
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            Cargando 3D fotorrealista de Google Maps...
          </div>
        </div>
      )}
    </div>
  );
}

export const FtthGoogleMapCanvas = forwardRef<FtthMapController, FtthGoogleMapCanvasProps>(
  function FtthGoogleMapCanvas(props, ref) {
    const {
      baseStyle,
      terrain3d,
      photorealistic3d,
      onTogglePhotorealistic3d,
      nodes,
      cables,
      zones,
      visibleNodeTypes,
      searchText,
      heatmapMode,
      showLabels,
      selectedNodeId,
      selectedCableId,
      traceResult,
      tool,
      draftPoints,
      viabilityPin,
      defaultCenter = { lat: -12.0464, lng: -77.0428 },
      defaultZoom = 14,
      onMapClick,
      onNodeClick,
      onNodeDragEnd,
      onCableClick,
    } = props;

    const controllerRef = useRef<FtthMapController | null>(null);
    useImperativeHandle(ref, () => ({
      flyTo: (lat, lng, zoom) => controllerRef.current?.flyTo(lat, lng, zoom),
      getCenter: () => controllerRef.current?.getCenter() ?? null,
      getZoom: () => controllerRef.current?.getZoom() ?? null,
    }));

    const [apiKey, setApiKey] = useState<string | null>(null);
    const [loadingKey, setLoadingKey] = useState(true);
    const [keyInput, setKeyInput] = useState('');
    const [savingKey, setSavingKey] = useState(false);

    const loadKey = useCallback(async () => {
      setLoadingKey(true);
      const res = await apiFetch<{ configured: boolean; apiKey?: string | null }>(
        '/admin/api/v1/settings/google-maps/config',
      );
      if (res.ok && res.data?.apiKey) {
        setApiKey(res.data.apiKey);
      } else {
        setApiKey(null);
      }
      setLoadingKey(false);
    }, []);

    useEffect(() => {
      void loadKey();
    }, [loadKey]);

    async function handleSaveKey() {
      const trimmed = keyInput.trim();
      if (!trimmed) return;
      setSavingKey(true);
      const res = await apiFetch<{ apiKey?: string | null }>(
        '/admin/api/v1/settings/google-maps/config',
        {
          method: 'PUT',
          body: JSON.stringify({ apiKey: trimmed }),
        },
      );
      setSavingKey(false);
      if (res.ok) {
        setApiKey(trimmed);
        setKeyInput('');
      }
    }

    const filteredNodes = useMemo(() => {
      const q = searchText.trim().toLowerCase();
      return nodes.filter((n) => {
        if (!visibleNodeTypes[n.type]) return false;
        if (!q) return true;
        return (
          n.name.toLowerCase().includes(q) ||
          (n.code ?? '').toLowerCase().includes(q) ||
          n.type.toLowerCase().includes(q)
        );
      });
    }, [nodes, visibleNodeTypes, searchText]);

    const mapTypeId =
      baseStyle === 'satellite'
        ? 'hybrid'
        : baseStyle === 'terrain'
          ? 'terrain'
          : 'roadmap';
    const colorScheme = baseStyle === 'dark' ? 'DARK' : 'LIGHT';

    const viewCenter = useMemo(() => {
      if (filteredNodes.length > 0) {
        return { lat: filteredNodes[0]!.lat, lng: filteredNodes[0]!.lng };
      }
      return defaultCenter;
    }, [filteredNodes, defaultCenter]);

    if (loadingKey) {
      return (
        <div
          className="w-full h-full flex items-center justify-center text-xs gap-2"
          style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-muted)' }}
        >
          <Loader2 className="w-4 h-4 animate-spin" />
          Cargando Google Maps...
        </div>
      );
    }

    if (!apiKey) {
      return (
        <div
          className="w-full h-full flex items-center justify-center p-6"
          style={{ backgroundColor: 'var(--bg-canvas)' }}
        >
          <div
            className="max-w-md w-full rounded-2xl border p-6 space-y-4 shadow-sm"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex items-center gap-3">
              <span
                className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: 'var(--md3-accent-container)',
                  color: 'var(--brand-accent)',
                }}
              >
                <KeyRound className="w-5 h-5" />
              </span>
              <div>
                <h3 className="text-sm font-semibold">Configura Google Maps API Key</h3>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Necesaria para visualizar Mapas FTTH y el modo 3D de Google Maps.
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              <input
                type="password"
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                placeholder="AIza..."
                className="flex-1 h-10 px-3 rounded-xl border text-sm outline-none"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                }}
              />
              <button
                type="button"
                disabled={savingKey || !keyInput.trim()}
                onClick={() => void handleSaveKey()}
                className="h-10 px-4 rounded-xl text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: 'var(--brand-accent)' }}
              >
                {savingKey ? 'Guardando...' : 'Guardar'}
              </button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <APIProvider apiKey={apiKey} language="es" region="PE">
        <div className="relative w-full h-full">
          {terrain3d && photorealistic3d ? (
            <FtthPhotorealistic3dView
              center={viewCenter}
              nodes={filteredNodes}
              cables={cables}
              zones={zones}
              heatmapMode={heatmapMode}
              onNodeClick={onNodeClick}
              onFallbackVector={() => onTogglePhotorealistic3d(false)}
            />
          ) : (
            <GoogleMap
              mapId="DEMO_MAP_ID"
              renderingType="VECTOR"
              defaultCenter={defaultCenter}
              defaultZoom={defaultZoom}
              mapTypeId={mapTypeId}
              colorScheme={colorScheme}
              gestureHandling="greedy"
              disableDefaultUI={false}
              mapTypeControl={false}
              streetViewControl={false}
              fullscreenControl={false}
              rotateControl={true}
              tiltInteractionEnabled={true}
              headingInteractionEnabled={true}
              internalUsageAttributionIds={['gmp_git_agentskills_v1']}
              style={{ width: '100%', height: '100%' }}
            >
              <FtthVectorLayers
                controllerRef={controllerRef}
                terrain3d={terrain3d}
                nodes={nodes}
                cables={cables}
                zones={zones}
                selectedCableId={selectedCableId}
                traceResult={traceResult}
                tool={tool}
                draftPoints={draftPoints}
                onMapClick={onMapClick}
                onCableClick={onCableClick}
              />

              {/* FTTH Nodes rendered with AdvancedMarkerElement */}
              {filteredNodes.map((node) => {
                const bg = heatmapMode ? getOccupancyColor(node) : FTTH_NODE_TYPE_COLORS[node.type];
                const isSelected = node.id === selectedNodeId;
                const isFault = node.status === 'FAULT';
                return (
                  <AdvancedMarker
                    key={node.id}
                    position={{ lat: node.lat, lng: node.lng }}
                    draggable={tool === 'select'}
                    title={`${node.name} (${node.type})`}
                    zIndex={isSelected ? 40 : isFault ? 30 : 10}
                    onClick={() => onNodeClick(node)}
                    onDragEnd={(ev) => {
                      const ll = ev.latLng;
                      if (ll) onNodeDragEnd(node, ll.lat(), ll.lng());
                    }}
                  >
                    <div className="flex flex-col items-center cursor-pointer select-none group">
                      <div
                        className={`rounded-full flex items-center justify-center font-bold text-white shadow-lg border-2 transition-transform ${
                          isSelected ? 'scale-125' : 'group-hover:scale-110'
                        } ${isFault ? 'animate-pulse' : ''}`}
                        style={{
                          width: node.type === 'POP' ? 32 : 24,
                          height: node.type === 'POP' ? 32 : 24,
                          fontSize: node.type === 'POP' ? 9 : 8,
                          backgroundColor: bg,
                          borderColor: isSelected ? '#ffffff' : 'rgba(255,255,255,0.88)',
                          boxShadow: isSelected
                            ? `0 0 0 4px ${bg}55, 0 4px 12px rgba(0,0,0,0.35)`
                            : '0 2px 6px rgba(0,0,0,0.3)',
                        }}
                      >
                        {NODE_SHORT[node.type]}
                      </div>
                      {showLabels && (
                        <span
                          className="mt-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-semibold shadow whitespace-nowrap max-w-[140px] truncate"
                          style={{
                            backgroundColor: 'rgba(15, 23, 42, 0.85)',
                            color: '#f8fafc',
                          }}
                        >
                          {node.name}
                        </span>
                      )}
                    </div>
                  </AdvancedMarker>
                );
              })}

              {/* Viability Check Pin */}
              {viabilityPin && (
                <AdvancedMarker
                  position={{ lat: viabilityPin.lat, lng: viabilityPin.lng }}
                  zIndex={50}
                >
                  <Pin
                    background={viabilityPin.feasible ? '#10b981' : '#ef4444'}
                    borderColor="#ffffff"
                    glyphColor="#ffffff"
                  />
                </AdvancedMarker>
              )}
            </GoogleMap>
          )}

          {/* Switch between Vector 3D Tilt/Buildings and Photorealistic 3D Tiles when 3D mode is ON */}
          {terrain3d && (
            <div
              className="absolute bottom-5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1 p-1 rounded-full border shadow-xl backdrop-blur-md text-[11px]"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--bg-surface) 92%, transparent)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <button
                type="button"
                onClick={() => onTogglePhotorealistic3d(false)}
                className="h-7 px-3 rounded-full font-semibold cursor-pointer transition-colors"
                style={
                  !photorealistic3d
                    ? { backgroundColor: 'var(--brand-accent)', color: '#ffffff' }
                    : { color: 'var(--text-muted)' }
                }
              >
                3D Vectorial
              </button>
              <button
                type="button"
                onClick={() => onTogglePhotorealistic3d(true)}
                className="h-7 px-3 rounded-full font-semibold cursor-pointer transition-colors"
                style={
                  photorealistic3d
                    ? { backgroundColor: 'var(--brand-accent)', color: '#ffffff' }
                    : { color: 'var(--text-muted)' }
                }
              >
                3D Fotorrealista
              </button>
            </div>
          )}
        </div>
      </APIProvider>
    );
  },
);
