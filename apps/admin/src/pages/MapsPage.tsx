import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';

maplibregl.setWorkerUrl(maplibreWorkerUrl);
import {
  Activity,
  AlertTriangle,
  Box,
  Cable,
  Check,
  Download,
  Flame,
  GitBranch,
  Layers,
  Loader2,
  MapPin,
  Mountain,
  MousePointer2,
  Pentagon,
  Plus,
  Radar,
  Ruler,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  FIBER_COUNT_OPTIONS,
  FTTH_CABLE_DEFAULT_COLORS,
  FTTH_CABLE_STATUSES,
  FTTH_CABLE_STATUS_LABELS,
  FTTH_CABLE_TYPES,
  FTTH_CABLE_TYPE_LABELS,
  FTTH_NODE_STATUSES,
  FTTH_NODE_STATUS_LABELS,
  FTTH_NODE_TYPE_COLORS,
  FTTH_NODE_TYPE_LABELS,
  getOpticalQuality,
  polylineLengthMeters,
  type FtthCableDto,
  type FtthCableStatus,
  type FtthCableType,
  type FtthMapStats,
  type FtthNodeDto,
  type FtthNodeStatus,
  type FtthNodeType,
  type FtthOutageImpactResult,
  type FtthProjectDto,
  type FtthTraceResult,
  type FtthViabilityResult,
  type FtthZoneDto,
} from '@fastline/shared';
import { apiFetch } from '../lib/api.js';
import {
  TERRARIUM_DEM_TILES,
  buildBaseMapStyle,
  downloadTextFile,
  formatMeters,
  geoJsonToKml,
  parseKmlToGeoJson,
  type BaseMapStyleId,
} from '../lib/ftthGeo.js';
import { useToast } from '../providers/GlobalToastProvider.js';
import { useConfirm } from '../providers/ConfirmModalProvider.js';
import { useSystemConfig } from '../providers/SystemConfigProvider.js';
import { BoxDiagramModal } from '../components/ftth/BoxDiagramModal.js';
import { ViabilityPanel } from '../components/ftth/ViabilityPanel.js';
import { OutageImpactModal } from '../components/ftth/OutageImpactModal.js';

type MapTool =
  | 'select'
  | 'POP'
  | 'POLE'
  | 'NAP'
  | 'CTO'
  | 'SPLICE_BOX'
  | 'RESERVE'
  | 'CLIENT'
  | 'cable'
  | 'zone'
  | 'measure'
  | 'viability';

interface MapPayload {
  project: FtthProjectDto;
  nodes: FtthNodeDto[];
  cables: FtthCableDto[];
  zones: FtthZoneDto[];
  stats: FtthMapStats;
}

const NODE_TOOLS: Array<{ id: FtthNodeType; short: string; label: string }> = [
  { id: 'POP', short: 'POP', label: 'POP / OLT' },
  { id: 'POLE', short: 'P', label: 'Poste' },
  { id: 'NAP', short: 'NAP', label: 'Caja NAP' },
  { id: 'CTO', short: 'CTO', label: 'CTO' },
  { id: 'SPLICE_BOX', short: 'CE', label: 'Empalme' },
  { id: 'RESERVE', short: 'RES', label: 'Reserva' },
  { id: 'CLIENT', short: 'CLI', label: 'Cliente' },
];

const CABLES_SOURCE = 'ftth-cables';
const ZONES_SOURCE = 'ftth-zones';
const DRAFT_SOURCE = 'ftth-draft';
const TRACE_SOURCE = 'ftth-trace';
const TERRAIN_SOURCE = 'ftth-terrain-dem';
const HILLSHADE_LAYER = 'ftth-hillshade';

function getOccupancyColor(node: FtthNodeDto): string {
  if (node.status === 'FAULT') return '#ef4444';
  const sum = node.portSummary;
  if (!sum || sum.total === 0) return FTTH_NODE_TYPE_COLORS[node.type];
  const pct = (sum.occupied / sum.total) * 100;
  if (pct >= 85) return '#ef4444';
  if (pct >= 50) return '#f59e0b';
  return '#10b981';
}

export function MapsPage() {
  const { showToast: rawToast } = useToast();
  const { confirm } = useConfirm();
  const showToast = useCallback(
    (title: string, variant: 'success' | 'error' | 'info' | 'warning' = 'info') =>
      rawToast({ variant: variant === 'warning' ? 'info' : variant, title }),
    [rawToast],
  );
  const { isDark } = useSystemConfig();

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const isFirstStyleRef = useRef(true);
  const markersRef = useRef<Map<string, maplibregl.Marker>>(new Map());
  const viabilityMarkerRef = useRef<maplibregl.Marker | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [projects, setProjects] = useState<FtthProjectDto[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string>('');
  const [nodes, setNodes] = useState<FtthNodeDto[]>([]);
  const [cables, setCables] = useState<FtthCableDto[]>([]);
  const [zones, setZones] = useState<FtthZoneDto[]>([]);
  const [stats, setStats] = useState<FtthMapStats | null>(null);
  const [loading, setLoading] = useState(true);

  const [baseStyle, setBaseStyle] = useState<BaseMapStyleId>(isDark ? 'dark' : 'streets');
  const [tool, setTool] = useState<MapTool>('select');
  const [searchText, setSearchText] = useState('');
  const [heatmapMode, setHeatmapMode] = useState(false);
  const [terrain3d, setTerrain3d] = useState(false);
  const [hoverElevationM, setHoverElevationM] = useState<number | null>(null);
  const [showLabels, setShowLabels] = useState(true);
  const [layerMenuOpen, setLayerMenuOpen] = useState(false);
  const [visibleNodeTypes, setVisibleNodeTypes] = useState<Record<FtthNodeType, boolean>>({
    POP: true,
    POLE: true,
    NAP: true,
    CTO: true,
    SPLICE_BOX: true,
    RESERVE: true,
    CLIENT: true,
  });

  // Selection
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedCableId, setSelectedCableId] = useState<string | null>(null);
  const [diagramNodeId, setDiagramNodeId] = useState<string | null>(null);
  const [traceResult, setTraceResult] = useState<FtthTraceResult | null>(null);
  const [impactResult, setImpactResult] = useState<FtthOutageImpactResult | null>(null);

  // Drawing drafts
  const [draftPoints, setDraftPoints] = useState<Array<[number, number]>>([]);
  const [draftFromNodeId, setDraftFromNodeId] = useState<string | null>(null);
  const [draftToNodeId, setDraftToNodeId] = useState<string | null>(null);
  const [draftCableType, setDraftCableType] = useState<FtthCableType>('DISTRIBUTION');
  const [draftFiberCount, setDraftFiberCount] = useState<number>(12);

  // Viability
  const [viability, setViability] = useState<FtthViabilityResult | null>(null);
  const [viabilityRadius, setViabilityRadius] = useState<number>(300);

  // New Project modal
  const [newProjOpen, setNewProjOpen] = useState(false);
  const [newProjName, setNewProjName] = useState('');

  // Inspector edit form
  const [editName, setEditName] = useState('');
  const [editCode, setEditCode] = useState('');
  const [editStatus, setEditStatus] = useState<string>('ACTIVE');
  const [editCapacity, setEditCapacity] = useState<string>('16');
  const [editTxPower, setEditTxPower] = useState<string>('4');
  const [editNotes, setEditNotes] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) ?? null,
    [nodes, selectedNodeId],
  );
  const selectedCable = useMemo(
    () => cables.find((c) => c.id === selectedCableId) ?? null,
    [cables, selectedCableId],
  );

  // Keep refs for event listeners inside MapLibre
  const toolRef = useRef<MapTool>(tool);
  const nodesRef = useRef<FtthNodeDto[]>(nodes);
  const draftFromRef = useRef<string | null>(draftFromNodeId);
  const activeProjRef = useRef<string>(activeProjectId);
  const viabilityRadiusRef = useRef<number>(viabilityRadius);

  useEffect(() => {
    toolRef.current = tool;
  }, [tool]);
  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);
  useEffect(() => {
    draftFromRef.current = draftFromNodeId;
  }, [draftFromNodeId]);
  useEffect(() => {
    activeProjRef.current = activeProjectId;
  }, [activeProjectId]);
  useEffect(() => {
    viabilityRadiusRef.current = viabilityRadius;
  }, [viabilityRadius]);

  // Sync inspector fields on selection change
  useEffect(() => {
    if (selectedNode) {
      setEditName(selectedNode.name);
      setEditCode(selectedNode.code ?? '');
      setEditStatus(selectedNode.status);
      setEditCapacity(String(selectedNode.capacity ?? 0));
      setEditTxPower(selectedNode.txPowerDbm !== null ? String(selectedNode.txPowerDbm) : '');
      setEditNotes(selectedNode.notes ?? '');
    } else if (selectedCable) {
      setEditName(selectedCable.name);
      setEditCode(selectedCable.code ?? '');
      setEditStatus(selectedCable.status);
      setEditNotes(selectedCable.notes ?? '');
    }
  }, [selectedNode, selectedCable]);

  const loadProjects = useCallback(async () => {
    const res = await apiFetch<FtthProjectDto[]>('/admin/api/v1/ftth/projects');
    if (res.ok && res.data && res.data.length > 0) {
      setProjects(res.data);
      setActiveProjectId((prev) => prev || res.data![0]!.id);
    }
  }, []);

  const loadMapData = useCallback(
    async (projectId: string, centerMap = false) => {
      if (!projectId) return;
      setLoading(true);
      const res = await apiFetch<MapPayload>(`/admin/api/v1/ftth/projects/${projectId}/map`);
      if (res.ok && res.data) {
        setNodes(res.data.nodes);
        setCables(res.data.cables);
        setZones(res.data.zones);
        setStats(res.data.stats);
        if (centerMap && mapRef.current) {
          mapRef.current.flyTo({
            center: [res.data.project.centerLng, res.data.project.centerLat],
            zoom: res.data.project.defaultZoom,
            duration: 600,
          });
        }
      } else {
        showToast(!res.ok ? res.error.message : 'Error al cargar datos del mapa', 'error');
      }
      setLoading(false);
    },
    [showToast],
  );

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  useEffect(() => {
    if (activeProjectId) {
      void loadMapData(activeProjectId, true);
    }
  }, [activeProjectId, loadMapData]);

  const runViability = useCallback(
    async (lat: number, lng: number, radius: number) => {
      const res = await apiFetch<FtthViabilityResult>('/admin/api/v1/ftth/viability', {
        method: 'POST',
        body: JSON.stringify({
          projectId: activeProjRef.current || undefined,
          lat,
          lng,
          radiusMeters: radius,
        }),
      });
      if (res.ok && res.data) {
        setViability(res.data);
        if (mapRef.current) {
          viabilityMarkerRef.current?.remove();
          const el = document.createElement('div');
          el.className = 'w-5 h-5 rounded-full border-2 border-white shadow-lg animate-pulse';
          el.style.backgroundColor = res.data.feasible ? '#10b981' : '#ef4444';
          viabilityMarkerRef.current = new maplibregl.Marker({ element: el })
            .setLngLat([lng, lat])
            .addTo(mapRef.current);
        }
      }
    },
    [],
  );

  const createNodeAt = useCallback(
    async (type: FtthNodeType, lat: number, lng: number) => {
      const pid = activeProjRef.current;
      if (!pid) return;
      const count = nodesRef.current.filter((n) => n.type === type).length + 1;
      const name = `${FTTH_NODE_TYPE_LABELS[type]} ${count}`;
      const res = await apiFetch<FtthNodeDto>('/admin/api/v1/ftth/nodes', {
        method: 'POST',
        body: JSON.stringify({
          projectId: pid,
          name,
          type,
          lat,
          lng,
          autoCreatePorts: type === 'NAP' || type === 'CTO' || type === 'POP',
        }),
      });
      if (res.ok && res.data) {
        showToast(`${name} agregado`, 'success');
        setSelectedNodeId(res.data.id);
        setSelectedCableId(null);
        await loadMapData(pid);
      } else {
        showToast(!res.ok ? res.error.message : 'Error al crear nodo', 'error');
      }
    },
    [loadMapData, showToast],
  );

  // Setup GeoJSON layers helper (re-called on style change)
  const ensureVectorLayers = useCallback((map: maplibregl.Map) => {
    if (!map.getSource(ZONES_SOURCE)) {
      map.addSource(ZONES_SOURCE, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'ftth-zones-fill',
        type: 'fill',
        source: ZONES_SOURCE,
        paint: {
          'fill-color': ['get', 'color'],
          'fill-opacity': 0.14,
        },
      });
      map.addLayer({
        id: 'ftth-zones-outline',
        type: 'line',
        source: ZONES_SOURCE,
        paint: {
          'line-color': ['get', 'color'],
          'line-width': 2,
          'line-dasharray': [2, 2],
        },
      });
    }

    if (!map.getSource(CABLES_SOURCE)) {
      map.addSource(CABLES_SOURCE, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'ftth-cables-line',
        type: 'line',
        source: CABLES_SOURCE,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': ['get', 'width'],
          'line-opacity': 0.92,
        },
      });
      map.addLayer({
        id: 'ftth-cables-fault-dash',
        type: 'line',
        source: CABLES_SOURCE,
        filter: ['==', ['get', 'status'], 'FAULT'],
        paint: {
          'line-color': '#ffffff',
          'line-width': 2,
          'line-dasharray': [2, 3],
        },
      });
      map.on('click', 'ftth-cables-line', (e: maplibregl.MapLayerMouseEvent) => {
        if (toolRef.current !== 'select') return;
        const feat = e.features?.[0];
        const cableId = feat?.properties?.id as string | undefined;
        if (cableId) {
          e.preventDefault();
          setSelectedCableId(cableId);
          setSelectedNodeId(null);
        }
      });
      map.on('mouseenter', 'ftth-cables-line', () => {
        if (toolRef.current === 'select') map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', 'ftth-cables-line', () => {
        if (toolRef.current === 'select') map.getCanvas().style.cursor = '';
      });
    }

    if (!map.getSource(TRACE_SOURCE)) {
      map.addSource(TRACE_SOURCE, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'ftth-trace-glow',
        type: 'line',
        source: TRACE_SOURCE,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#06b6d4',
          'line-width': 9,
          'line-opacity': 0.45,
          'line-blur': 3,
        },
      });
      map.addLayer({
        id: 'ftth-trace-core',
        type: 'line',
        source: TRACE_SOURCE,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#67e8f9',
          'line-width': 3.5,
        },
      });
    }

    if (!map.getSource(DRAFT_SOURCE)) {
      map.addSource(DRAFT_SOURCE, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'ftth-draft-line',
        type: 'line',
        source: DRAFT_SOURCE,
        paint: {
          'line-color': '#f59e0b',
          'line-width': 3,
          'line-dasharray': [2, 2],
        },
      });
      map.addLayer({
        id: 'ftth-draft-points',
        type: 'circle',
        source: DRAFT_SOURCE,
        filter: ['==', '$type', 'Point'],
        paint: {
          'circle-radius': 5,
          'circle-color': '#f59e0b',
          'circle-stroke-width': 2,
          'circle-stroke-color': '#ffffff',
        },
      });
    }
  }, []);

  const applyTerrainMode = useCallback((map: maplibregl.Map, enabled: boolean) => {
    if (enabled) {
      if (!map.getSource(TERRAIN_SOURCE)) {
        map.addSource(TERRAIN_SOURCE, {
          type: 'raster-dem',
          tiles: TERRARIUM_DEM_TILES,
          tileSize: 256,
          maxzoom: 15,
          encoding: 'terrarium',
          attribution: 'Elevación: © AWS Open Data (Terrarium)',
        });
      }
      if (!map.getLayer(HILLSHADE_LAYER)) {
        const beforeId = map.getLayer('ftth-zones-fill') ? 'ftth-zones-fill' : undefined;
        map.addLayer(
          {
            id: HILLSHADE_LAYER,
            type: 'hillshade',
            source: TERRAIN_SOURCE,
            paint: {
              'hillshade-exaggeration': 0.55,
              'hillshade-shadow-color': '#1e293b',
              'hillshade-highlight-color': '#ffffff',
            },
          },
          beforeId,
        );
      }
      map.setTerrain({ source: TERRAIN_SOURCE, exaggeration: 1.5 });
      if (map.getPitch() < 35) {
        map.easeTo({ pitch: 50, duration: 600 });
      }
    } else {
      map.setTerrain(null);
      if (map.getLayer(HILLSHADE_LAYER)) {
        map.removeLayer(HILLSHADE_LAYER);
      }
      setHoverElevationM(null);
      if (map.getPitch() > 0) {
        map.easeTo({ pitch: 0, duration: 450 });
      }
    }
  }, []);

  // Push GeoJSON data to MapLibre sources
  const syncSources = useCallback(
    (map: maplibregl.Map) => {
      const cableSrc = map.getSource(CABLES_SOURCE) as maplibregl.GeoJSONSource | undefined;
      if (cableSrc) {
        cableSrc.setData({
          type: 'FeatureCollection',
          features: cables.map((c) => ({
            type: 'Feature',
            properties: {
              id: c.id,
              name: c.name,
              status: c.status,
              color:
                c.status === 'FAULT'
                  ? '#ef4444'
                  : c.id === selectedCableId
                    ? '#f59e0b'
                    : c.color,
              width: c.type === 'BACKBONE' ? 5 : c.type === 'DISTRIBUTION' ? 3.5 : 2.2,
            },
            geometry: { type: 'LineString', coordinates: c.coordinates },
          })),
        });
      }

      const zoneSrc = map.getSource(ZONES_SOURCE) as maplibregl.GeoJSONSource | undefined;
      if (zoneSrc) {
        zoneSrc.setData({
          type: 'FeatureCollection',
          features: zones
            .filter((z) => z.coordinates.length >= 3)
            .map((z) => {
              const ring = [...z.coordinates];
              const first = ring[0]!;
              const last = ring[ring.length - 1]!;
              if (first[0] !== last[0] || first[1] !== last[1]) ring.push(first);
              return {
                type: 'Feature',
                properties: { id: z.id, name: z.name, color: z.color },
                geometry: { type: 'Polygon', coordinates: [ring] },
              };
            }),
        });
      }

      const traceSrc = map.getSource(TRACE_SOURCE) as maplibregl.GeoJSONSource | undefined;
      if (traceSrc) {
        const traceCableIds = new Set(traceResult?.pathCableIds ?? []);
        traceSrc.setData({
          type: 'FeatureCollection',
          features: cables
            .filter((c) => traceCableIds.has(c.id))
            .map((c) => ({
              type: 'Feature',
              properties: { id: c.id },
              geometry: { type: 'LineString', coordinates: c.coordinates },
            })),
        });
      }

      const draftSrc = map.getSource(DRAFT_SOURCE) as maplibregl.GeoJSONSource | undefined;
      if (draftSrc) {
        const feats: GeoJSON.Feature[] = draftPoints.map((pt) => ({
          type: 'Feature',
          properties: {},
          geometry: { type: 'Point', coordinates: pt },
        }));
        if (draftPoints.length >= 2) {
          feats.push({
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'LineString',
              coordinates:
                tool === 'zone' && draftPoints.length >= 3
                  ? [...draftPoints, draftPoints[0]!]
                  : draftPoints,
            },
          });
        }
        draftSrc.setData({ type: 'FeatureCollection', features: feats });
      }
    },
    [cables, zones, selectedCableId, traceResult, draftPoints, tool],
  );

  // Initialize MapLibre once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;
    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: buildBaseMapStyle(baseStyle),
      center: [-77.0428, -12.0464],
      zoom: 14,
      attributionControl: false,
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'bottom-right');
    map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');

    map.on('load', () => {
      ensureVectorLayers(map);
    });

    let lastElevSampleAt = 0;
    map.on('mousemove', (e: maplibregl.MapMouseEvent) => {
      if (!map.getTerrain()) return;
      const nowMs = performance.now();
      if (nowMs - lastElevSampleAt < 100) return;
      lastElevSampleAt = nowMs;
      const elev = map.queryTerrainElevation(e.lngLat);
      if (elev !== null && Number.isFinite(elev)) {
        setHoverElevationM(Math.round(elev));
      } else {
        setHoverElevationM(null);
      }
    });

    map.on('click', (e: maplibregl.MapMouseEvent) => {
      const currentTool = toolRef.current;
      const { lng, lat } = e.lngLat;

      if (
        currentTool === 'POP' ||
        currentTool === 'POLE' ||
        currentTool === 'NAP' ||
        currentTool === 'CTO' ||
        currentTool === 'SPLICE_BOX' ||
        currentTool === 'RESERVE' ||
        currentTool === 'CLIENT'
      ) {
        void createNodeAt(currentTool, lat, lng);
        return;
      }

      if (currentTool === 'cable' || currentTool === 'zone' || currentTool === 'measure') {
        setDraftPoints((prev) => [...prev, [lng, lat]]);
        return;
      }

      if (currentTool === 'viability') {
        void runViability(lat, lng, viabilityRadiusRef.current);
        return;
      }

      // Clicking empty canvas in select mode deselects
      if (currentTool === 'select' && !e.defaultPrevented) {
        setSelectedNodeId(null);
        setSelectedCableId(null);
      }
    });

    mapRef.current = map;
    return () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current.clear();
      viabilityMarkerRef.current?.remove();
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch base map style (skip initial mount since Map already starts with baseStyle)
  useEffect(() => {
    if (isFirstStyleRef.current) {
      isFirstStyleRef.current = false;
      return;
    }
    const map = mapRef.current;
    if (!map) return;
    map.setStyle(buildBaseMapStyle(baseStyle));
    map.once('style.load', () => {
      ensureVectorLayers(map);
      syncSources(map);
      if (terrain3d) {
        applyTerrainMode(map, true);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseStyle]);

  // Toggle 3D terrain relief & hillshade
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    applyTerrainMode(map, terrain3d);
  }, [terrain3d, applyTerrainMode]);

  // Update vector layers whenever data changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    ensureVectorLayers(map);
    syncSources(map);
  }, [ensureVectorLayers, syncSources]);

  // Render Node DOM Markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current.clear();

    const q = searchText.trim().toLowerCase();
    const filtered = nodes.filter((n) => {
      if (!visibleNodeTypes[n.type]) return false;
      if (!q) return true;
      return (
        n.name.toLowerCase().includes(q) ||
        (n.code ?? '').toLowerCase().includes(q) ||
        (n.address ?? '').toLowerCase().includes(q)
      );
    });

    for (const node of filtered) {
      const color = heatmapMode ? getOccupancyColor(node) : FTTH_NODE_TYPE_COLORS[node.type];
      const isSelected = node.id === selectedNodeId;
      const isFault = node.status === 'FAULT';

      const wrapper = document.createElement('div');
      wrapper.style.display = 'flex';
      wrapper.style.flexDirection = 'column';
      wrapper.style.alignItems = 'center';
      wrapper.style.cursor = 'pointer';
      wrapper.style.userSelect = 'none';

      const dot = document.createElement('div');
      const size = node.type === 'POP' ? 32 : node.type === 'POLE' ? 20 : 26;
      dot.style.width = `${size}px`;
      dot.style.height = `${size}px`;
      dot.style.borderRadius = node.type === 'POP' ? '9px' : node.type === 'SPLICE_BOX' ? '6px' : '9999px';
      dot.style.backgroundColor = isFault ? '#ef4444' : color;
      dot.style.border = isSelected ? '3px solid #f59e0b' : '2px solid #ffffff';
      dot.style.boxShadow = isSelected
        ? '0 0 0 4px rgba(245,158,11,0.35), 0 4px 12px rgba(0,0,0,0.35)'
        : '0 2px 8px rgba(0,0,0,0.3)';
      dot.style.display = 'flex';
      dot.style.alignItems = 'center';
      dot.style.justifyContent = 'center';
      dot.style.color = '#ffffff';
      dot.style.fontWeight = '700';
      dot.style.fontSize = node.type === 'POLE' ? '9px' : '9px';
      dot.style.letterSpacing = '-0.02em';
      dot.textContent =
        node.type === 'POLE'
          ? 'P'
          : node.type === 'POP'
            ? 'OLT'
            : node.type === 'SPLICE_BOX'
              ? 'CE'
              : node.type === 'RESERVE'
                ? 'R'
                : node.type === 'CLIENT'
                  ? 'C'
                  : node.type;
      wrapper.appendChild(dot);

      if (showLabels && node.type !== 'POLE') {
        const lbl = document.createElement('div');
        lbl.textContent = node.code ?? node.name;
        lbl.style.marginTop = '2px';
        lbl.style.padding = '1px 5px';
        lbl.style.borderRadius = '6px';
        lbl.style.fontSize = '10px';
        lbl.style.fontWeight = '600';
        lbl.style.backgroundColor = 'rgba(15,23,42,0.82)';
        lbl.style.color = '#f8fafc';
        lbl.style.whiteSpace = 'nowrap';
        lbl.style.boxShadow = '0 1px 4px rgba(0,0,0,0.3)';
        wrapper.appendChild(lbl);
      }

      wrapper.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (toolRef.current === 'cable') {
          // Snap cable point to this node!
          setDraftPoints((prev) => [...prev, [node.lng, node.lat]]);
          if (!draftFromRef.current) {
            setDraftFromNodeId(node.id);
          } else {
            setDraftToNodeId(node.id);
          }
          showToast(`Anclado a ${node.name}`, 'info');
          return;
        }
        setSelectedNodeId(node.id);
        setSelectedCableId(null);
      });

      const marker = new maplibregl.Marker({
        element: wrapper,
        draggable: tool === 'select',
        anchor: 'center',
      })
        .setLngLat([node.lng, node.lat])
        .addTo(map);

      marker.on('dragend', () => {
        const ll = marker.getLngLat();
        void apiFetch(`/admin/api/v1/ftth/nodes/${node.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ lat: ll.lat, lng: ll.lng }),
        }).then((r) => {
          if (r.ok && activeProjRef.current) {
            showToast(`${node.name} reubicado`, 'success');
            void loadMapData(activeProjRef.current);
          }
        });
      });

      markersRef.current.set(node.id, marker);
    }
  }, [nodes, visibleNodeTypes, searchText, heatmapMode, showLabels, selectedNodeId, tool, loadMapData, showToast]);

  async function finishDraft() {
    if (!activeProjectId) return;
    if (tool === 'cable') {
      if (draftPoints.length < 2) {
        showToast('Agrega al menos 2 puntos para el cable', 'warning');
        return;
      }
      const res = await apiFetch<FtthCableDto>('/admin/api/v1/ftth/cables', {
        method: 'POST',
        body: JSON.stringify({
          projectId: activeProjectId,
          name: `Cable ${FTTH_CABLE_TYPE_LABELS[draftCableType]} ${cables.length + 1}`,
          type: draftCableType,
          fiberCount: draftFiberCount,
          color: FTTH_CABLE_DEFAULT_COLORS[draftCableType],
          fromNodeId: draftFromNodeId,
          toNodeId: draftToNodeId,
          coordinates: draftPoints,
        }),
      });
      if (res.ok) {
        showToast(`Cable creado (${formatMeters(res.data?.lengthMeters ?? 0)})`, 'success');
        setDraftPoints([]);
        setDraftFromNodeId(null);
        setDraftToNodeId(null);
        setTool('select');
        await loadMapData(activeProjectId);
      } else {
        showToast(!res.ok ? res.error.message : 'Error al crear cable', 'error');
      }
    } else if (tool === 'zone') {
      if (draftPoints.length < 3) {
        showToast('Agrega al menos 3 puntos para la zona', 'warning');
        return;
      }
      const res = await apiFetch('/admin/api/v1/ftth/zones', {
        method: 'POST',
        body: JSON.stringify({
          projectId: activeProjectId,
          name: `Zona ${zones.length + 1}`,
          color: '#0ea5e9',
          coordinates: draftPoints,
        }),
      });
      if (res.ok) {
        showToast('Zona de cobertura guardada', 'success');
        setDraftPoints([]);
        setTool('select');
        await loadMapData(activeProjectId);
      }
    }
  }

  function clearDraft() {
    setDraftPoints([]);
    setDraftFromNodeId(null);
    setDraftToNodeId(null);
  }

  async function handleSaveInspector() {
    setSavingEdit(true);
    if (selectedNode) {
      const res = await apiFetch(`/admin/api/v1/ftth/nodes/${selectedNode.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editName.trim() || selectedNode.name,
          code: editCode.trim() || null,
          status: editStatus as FtthNodeStatus,
          capacity: Number(editCapacity) || 0,
          txPowerDbm: editTxPower.trim() ? Number(editTxPower) : null,
          notes: editNotes || null,
        }),
      });
      if (res.ok) {
        showToast('Nodo actualizado', 'success');
        await loadMapData(activeProjectId);
      } else {
        showToast(res.error.message || 'No se pudo actualizar el nodo', 'error');
      }
    } else if (selectedCable) {
      const res = await apiFetch(`/admin/api/v1/ftth/cables/${selectedCable.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editName.trim() || selectedCable.name,
          code: editCode.trim() || null,
          status: editStatus as FtthCableStatus,
          notes: editNotes || null,
        }),
      });
      if (res.ok) {
        showToast('Cable actualizado', 'success');
        await loadMapData(activeProjectId);
      } else {
        showToast(res.error.message || 'No se pudo actualizar el cable', 'error');
      }
    }
    setSavingEdit(false);
  }

  async function handleDeleteSelected() {
    if (selectedNode) {
      const ok = await confirm({
        title: `¿Eliminar nodo "${selectedNode.name}"?`,
        description: 'Esta acción eliminará el nodo FTTH y sus puertos asociados de forma permanente.',
        confirmLabel: 'Eliminar nodo',
        destructive: true,
      });
      if (!ok) return;
      const res = await apiFetch(`/admin/api/v1/ftth/nodes/${selectedNode.id}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        showToast('Nodo eliminado', 'success');
        setSelectedNodeId(null);
        setTraceResult(null);
        await loadMapData(activeProjectId);
      } else {
        showToast(res.error.message || 'No se pudo eliminar el nodo', 'error');
      }
    } else if (selectedCable) {
      const ok = await confirm({
        title: `¿Eliminar cable "${selectedCable.name}"?`,
        description: 'Esta acción eliminará el tendido de fibra seleccionado de forma permanente.',
        confirmLabel: 'Eliminar cable',
        destructive: true,
      });
      if (!ok) return;
      const res = await apiFetch(`/admin/api/v1/ftth/cables/${selectedCable.id}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        showToast('Cable eliminado', 'success');
        setSelectedCableId(null);
        await loadMapData(activeProjectId);
      } else {
        showToast(res.error.message || 'No se pudo eliminar el cable', 'error');
      }
    }
  }

  async function handleTraceNode(nodeId: string) {
    const res = await apiFetch<FtthTraceResult>(`/admin/api/v1/ftth/nodes/${nodeId}/trace`);
    if (res.ok && res.data) {
      setTraceResult(res.data);
      if (res.data.reachedOlt) {
        showToast(
          `Ruta a ${res.data.oltName}: ${res.data.estimatedRxDbm?.toFixed(2)} dBm (-${res.data.totalLossDb.toFixed(2)} dB)`,
          'success',
        );
      } else {
        showToast('Este nodo no tiene ruta conectada a un POP / OLT', 'warning');
      }
    }
  }

  async function handleSimulateImpact(kind: 'NODE' | 'CABLE', id: string) {
    const res = await apiFetch<FtthOutageImpactResult>(`/admin/api/v1/ftth/impact/${kind}/${id}`);
    if (res.ok && res.data) {
      setImpactResult(res.data);
    } else {
      showToast('No se pudo calcular el impacto', 'error');
    }
  }

  async function handleExport(format: 'geojson' | 'kml') {
    if (!activeProjectId) return;
    const res = await apiFetch<{ type: string; name?: string; features: Array<{ properties?: Record<string, unknown>; geometry?: { type?: string; coordinates?: unknown } }> }>(
      `/admin/api/v1/ftth/projects/${activeProjectId}/export/geojson`,
    );
    if (!res.ok || !res.data) {
      showToast('Error al exportar', 'error');
      return;
    }
    const baseName = (res.data.name ?? 'red-ftth').toLowerCase().replace(/\s+/g, '-');
    if (format === 'geojson') {
      downloadTextFile(`${baseName}.geojson`, JSON.stringify(res.data, null, 2), 'application/geo+json');
    } else {
      const kml = geoJsonToKml(res.data.name ?? 'Red FTTH', res.data);
      downloadTextFile(`${baseName}.kml`, kml, 'application/vnd.google-earth.kml+xml');
    }
    showToast(`Exportado en formato ${format.toUpperCase()}`, 'success');
  }

  async function handleImportFile(file: File) {
    if (!activeProjectId) return;
    const text = await file.text();
    let fc: unknown;
    try {
      if (file.name.toLowerCase().endsWith('.kml')) {
        fc = parseKmlToGeoJson(text);
      } else {
        fc = JSON.parse(text);
      }
    } catch {
      showToast('Archivo inválido. Usa GeoJSON o KML.', 'error');
      return;
    }
    const res = await apiFetch<{ createdNodes: number; createdCables: number }>(
      `/admin/api/v1/ftth/projects/${activeProjectId}/import/geojson`,
      {
        method: 'POST',
        body: JSON.stringify(fc),
      },
    );
    if (res.ok && res.data) {
      showToast(
        `Importados ${res.data.createdNodes} nodos y ${res.data.createdCables} cables`,
        'success',
      );
      await loadMapData(activeProjectId);
    } else {
      showToast(!res.ok ? res.error.message : 'Error al importar', 'error');
    }
  }

  async function handleCreateProject() {
    if (!newProjName.trim()) return;
    const center = mapRef.current?.getCenter();
    const res = await apiFetch<FtthProjectDto>('/admin/api/v1/ftth/projects', {
      method: 'POST',
      body: JSON.stringify({
        name: newProjName.trim(),
        centerLat: center?.lat ?? -12.0464,
        centerLng: center?.lng ?? -77.0428,
        defaultZoom: mapRef.current?.getZoom() ?? 14,
      }),
    });
    if (res.ok && res.data) {
      showToast('Proyecto creado', 'success');
      setNewProjOpen(false);
      setNewProjName('');
      await loadProjects();
      setActiveProjectId(res.data.id);
    }
  }

  function focusNodeById(nodeId: string) {
    const n = nodes.find((x) => x.id === nodeId);
    if (!n || !mapRef.current) return;
    setSelectedNodeId(n.id);
    setSelectedCableId(null);
    mapRef.current.flyTo({ center: [n.lng, n.lat], zoom: 18, duration: 500 });
  }

  const measureLength = useMemo(
    () => (draftPoints.length >= 2 ? polylineLengthMeters(draftPoints) : 0),
    [draftPoints],
  );

  return (
    <div className="relative w-full h-[calc(100vh-3rem)] sm:h-[calc(100vh-3rem)] rounded-3xl overflow-hidden border shadow-sm" style={{ borderColor: 'var(--border-subtle)' }}>
      {/* Full Map Canvas */}
      <div ref={mapContainerRef} className="w-full h-full" />

      {/* Top Floating Bar: Project Selector + KPIs + Search + Import/Export */}
      <div className="absolute top-3 left-3 right-3 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        {/* Left: Project & Search */}
        <div
          className="pointer-events-auto flex items-center gap-2 px-2.5 py-1.5 rounded-2xl border shadow-lg backdrop-blur-md"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--bg-surface) 90%, transparent)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <select
            value={activeProjectId}
            onChange={(e) => setActiveProjectId(e.target.value)}
            className="h-8 px-2 rounded-xl text-xs font-semibold bg-transparent cursor-pointer focus:outline-none max-w-[180px]"
            style={{ color: 'var(--text-primary)' }}
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id} style={{ color: '#0f172a' }}>
                {p.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setNewProjOpen(true)}
            title="Nuevo proyecto / zona"
            className="w-7 h-7 rounded-lg inline-flex items-center justify-center border cursor-pointer hover:border-[var(--brand-accent)]"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <Plus className="w-3.5 h-3.5" />
          </button>

          <div className="w-px h-5 opacity-20" style={{ backgroundColor: 'var(--text-primary)' }} />

          <div className="flex items-center gap-1.5 px-1">
            <Search className="w-3.5 h-3.5 opacity-55" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Buscar caja, poste..."
              className="w-32 sm:w-40 text-xs bg-transparent focus:outline-none"
            />
          </div>
        </div>

        {/* Center/Right: KPIs + Actions */}
        <div
          className="pointer-events-auto flex items-center gap-1.5 px-2.5 py-1.5 rounded-2xl border shadow-lg backdrop-blur-md text-[11px]"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--bg-surface) 90%, transparent)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          {stats && (
            <div className="hidden lg:flex items-center gap-3 px-2 font-medium">
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3 h-3 text-sky-500" />
                {stats.totalNodes} nodos
              </span>
              <span className="inline-flex items-center gap-1">
                <Cable className="w-3 h-3 text-blue-500" />
                {formatMeters(stats.totalCableMeters)}
              </span>
              <span className="inline-flex items-center gap-1">
                <Box className="w-3 h-3 text-emerald-500" />
                {stats.occupancyPercent}% ocup.
              </span>
              {(stats.faultNodes > 0 || stats.faultCables > 0) && (
                <span className="inline-flex items-center gap-1 text-red-500 font-semibold">
                  <AlertTriangle className="w-3 h-3" />
                  {stats.faultNodes + stats.faultCables} fallas
                </span>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => setTerrain3d((v) => !v)}
            title="Activar relieve 3D real y altura (m s.n.m.)"
            className="h-7 px-2.5 rounded-lg border inline-flex items-center gap-1 cursor-pointer transition-colors"
            style={{
              borderColor: terrain3d ? '#10b981' : 'var(--border-subtle)',
              backgroundColor: terrain3d ? 'rgba(16,185,129,0.16)' : 'transparent',
              color: terrain3d ? '#10b981' : 'var(--text-primary)',
            }}
          >
            <Mountain className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Relieve 3D</span>
          </button>

          <button
            type="button"
            onClick={() => setHeatmapMode((v) => !v)}
            title="Colorear por ocupación de puertos"
            className="h-7 px-2.5 rounded-lg border inline-flex items-center gap-1 cursor-pointer transition-colors"
            style={{
              borderColor: heatmapMode ? '#f59e0b' : 'var(--border-subtle)',
              backgroundColor: heatmapMode ? 'rgba(245,158,11,0.16)' : 'transparent',
              color: heatmapMode ? '#f59e0b' : 'var(--text-primary)',
            }}
          >
            <Flame className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Ocupación</span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setLayerMenuOpen((v) => !v)}
              title="Capas y filtros"
              className="h-7 px-2.5 rounded-lg border inline-flex items-center gap-1 cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <Layers className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Capas</span>
            </button>
            {layerMenuOpen && (
              <div
                className="absolute right-0 top-9 w-56 rounded-2xl border shadow-xl p-3 space-y-3 z-30"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
              >
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wide opacity-60 mb-1.5">
                    Mapa base
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {([
                      ['streets', 'Calles'],
                      ['satellite', 'Satélite'],
                      ['dark', 'Oscuro'],
                      ['terrain', 'Topográfico'],
                    ] as Array<[BaseMapStyleId, string]>).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setBaseStyle(id)}
                        className="py-1 rounded-lg border text-[10px] font-medium cursor-pointer"
                        style={{
                          borderColor: baseStyle === id ? 'var(--brand-accent)' : 'var(--border-subtle)',
                          backgroundColor:
                            baseStyle === id
                              ? 'color-mix(in srgb, var(--brand-accent) 16%, transparent)'
                              : 'transparent',
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                <label className="flex items-center justify-between text-xs cursor-pointer">
                  <span>Mostrar etiquetas</span>
                  <input
                    type="checkbox"
                    checked={showLabels}
                    onChange={(e) => setShowLabels(e.target.checked)}
                  />
                </label>
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wide opacity-60 mb-1.5">
                    Elementos visibles
                  </div>
                  <div className="space-y-1">
                    {NODE_TOOLS.map((nt) => (
                      <label
                        key={nt.id}
                        className="flex items-center justify-between text-xs cursor-pointer"
                      >
                        <span className="flex items-center gap-1.5">
                          <span
                            className="w-2.5 h-2.5 rounded-full"
                            style={{ backgroundColor: FTTH_NODE_TYPE_COLORS[nt.id] }}
                          />
                          {nt.label}
                        </span>
                        <input
                          type="checkbox"
                          checked={visibleNodeTypes[nt.id]}
                          onChange={(e) =>
                            setVisibleNodeTypes((prev) => ({
                              ...prev,
                              [nt.id]: e.target.checked,
                            }))
                          }
                        />
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".geojson,.json,.kml"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleImportFile(file);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Importar KML / GeoJSON"
            className="h-7 w-7 rounded-lg border inline-flex items-center justify-center cursor-pointer hover:border-[var(--brand-accent)]"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <Upload className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void handleExport('kml')}
            title="Exportar KML"
            className="h-7 px-2 rounded-lg border inline-flex items-center gap-1 cursor-pointer hover:border-[var(--brand-accent)]"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">KML</span>
          </button>
        </div>
      </div>

      {/* Left Floating Tool Dock (OZmap-style) */}
      <div
        className="absolute left-3 top-20 z-20 flex flex-col gap-1 p-1.5 rounded-2xl border shadow-xl backdrop-blur-md"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--bg-surface) 92%, transparent)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <button
          type="button"
          onClick={() => {
            clearDraft();
            setTool('select');
          }}
          title="Seleccionar / mover nodos"
          className="w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer transition-colors"
          style={
            tool === 'select'
              ? { backgroundColor: 'var(--brand-accent)', color: '#ffffff' }
              : undefined
          }
        >
          <MousePointer2 className="w-4 h-4" />
        </button>

        <div className="h-px mx-1 opacity-15" style={{ backgroundColor: 'var(--text-primary)' }} />

        {NODE_TOOLS.map((nt) => {
          const active = tool === nt.id;
          return (
            <button
              key={nt.id}
              type="button"
              onClick={() => {
                clearDraft();
                setTool(nt.id);
              }}
              title={`Agregar ${nt.label}`}
              className="w-9 h-9 rounded-xl flex items-center justify-center text-[10px] font-bold cursor-pointer transition-all"
              style={
                active
                  ? { backgroundColor: FTTH_NODE_TYPE_COLORS[nt.id], color: '#ffffff' }
                  : { color: FTTH_NODE_TYPE_COLORS[nt.id] }
              }
            >
              {nt.short}
            </button>
          );
        })}

        <div className="h-px mx-1 opacity-15" style={{ backgroundColor: 'var(--text-primary)' }} />

        <button
          type="button"
          onClick={() => {
            clearDraft();
            setTool('cable');
          }}
          title="Trazar cable de fibra"
          className="w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer"
          style={
            tool === 'cable'
              ? { backgroundColor: '#2563eb', color: '#ffffff' }
              : undefined
          }
        >
          <Cable className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            clearDraft();
            setTool('zone');
          }}
          title="Dibujar zona de cobertura"
          className="w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer"
          style={
            tool === 'zone'
              ? { backgroundColor: '#0ea5e9', color: '#ffffff' }
              : undefined
          }
        >
          <Pentagon className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            clearDraft();
            setTool('measure');
          }}
          title="Medir distancia"
          className="w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer"
          style={
            tool === 'measure'
              ? { backgroundColor: '#f59e0b', color: '#ffffff' }
              : undefined
          }
        >
          <Ruler className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            clearDraft();
            setTool('viability');
          }}
          title="Consultar viabilidad / cobertura (OZloc)"
          className="w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer"
          style={
            tool === 'viability'
              ? { backgroundColor: '#10b981', color: '#ffffff' }
              : undefined
          }
        >
          <Radar className="w-4 h-4" />
        </button>
      </div>

      {/* Bottom Floating Hint / Draft Bar */}
      {(tool !== 'select' || traceResult) && (
        <div className="absolute bottom-5 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center gap-2 px-4 py-2 rounded-2xl border shadow-xl backdrop-blur-md text-xs" style={{ backgroundColor: 'color-mix(in srgb, var(--bg-surface) 94%, transparent)', borderColor: 'var(--border-subtle)' }}>
          {traceResult && tool === 'select' ? (
            <>
              <Activity className="w-4 h-4 text-cyan-500" />
              <span>
                Trazado: <strong>{traceResult.oltName ?? 'Sin OLT'}</strong> ·{' '}
                {traceResult.estimatedRxDbm !== null
                  ? `${traceResult.estimatedRxDbm.toFixed(2)} dBm`
                  : 'N/A'}
              </span>
              <button
                type="button"
                onClick={() => setTraceResult(null)}
                className="ml-1 opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </>
          ) : tool === 'cable' ? (
            <>
              <select
                value={draftCableType}
                onChange={(e) => setDraftCableType(e.target.value as FtthCableType)}
                className="h-7 px-2 rounded-lg border text-[11px] bg-transparent"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                {FTTH_CABLE_TYPES.map((t) => (
                  <option key={t} value={t} style={{ color: '#0f172a' }}>
                    {FTTH_CABLE_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
              <select
                value={draftFiberCount}
                onChange={(e) => setDraftFiberCount(Number(e.target.value))}
                className="h-7 px-2 rounded-lg border text-[11px] bg-transparent"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                {FIBER_COUNT_OPTIONS.map((f) => (
                  <option key={f} value={f} style={{ color: '#0f172a' }}>
                    {f} hilos
                  </option>
                ))}
              </select>
              <span className="opacity-75">
                {draftPoints.length} pts · {formatMeters(measureLength)}
              </span>
              <button
                type="button"
                onClick={() => void finishDraft()}
                className="h-7 px-3 rounded-lg text-white font-medium inline-flex items-center gap-1 cursor-pointer"
                style={{ backgroundColor: '#2563eb' }}
              >
                <Check className="w-3.5 h-3.5" /> Guardar
              </button>
              <button
                type="button"
                onClick={() => {
                  clearDraft();
                  setTool('select');
                }}
                className="h-7 px-2 rounded-lg border cursor-pointer"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                Cancelar
              </button>
            </>
          ) : tool === 'zone' ? (
            <>
              <span>Zona: {draftPoints.length} vértices</span>
              <button
                type="button"
                onClick={() => void finishDraft()}
                className="h-7 px-3 rounded-lg text-white font-medium inline-flex items-center gap-1 cursor-pointer"
                style={{ backgroundColor: '#0ea5e9' }}
              >
                <Check className="w-3.5 h-3.5" /> Cerrar zona
              </button>
              <button
                type="button"
                onClick={() => {
                  clearDraft();
                  setTool('select');
                }}
                className="h-7 px-2 rounded-lg border cursor-pointer"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                Cancelar
              </button>
            </>
          ) : tool === 'measure' ? (
            <>
              <Ruler className="w-4 h-4 text-amber-500" />
              <span className="font-mono font-semibold">{formatMeters(measureLength)}</span>
              <span className="opacity-65">({draftPoints.length} puntos)</span>
              <button
                type="button"
                onClick={clearDraft}
                className="h-7 px-2 rounded-lg border cursor-pointer"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                Limpiar
              </button>
            </>
          ) : tool === 'viability' ? (
            <>
              <Radar className="w-4 h-4 text-emerald-500" />
              <span>Haz clic en el mapa para verificar viabilidad y NAPs cercanas</span>
            </>
          ) : (
            <>
              <span
                className="w-2.5 h-2.5 rounded-full"
                style={{ backgroundColor: FTTH_NODE_TYPE_COLORS[tool as FtthNodeType] }}
              />
              <span>
                Haz clic en el mapa para colocar <strong>{FTTH_NODE_TYPE_LABELS[tool as FtthNodeType]}</strong>
              </span>
              <button
                type="button"
                onClick={() => setTool('select')}
                className="ml-1 opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      )}

      {/* Right Floating Viability Panel */}
      {viability && (
        <div className="absolute right-3 top-16 z-20">
          <ViabilityPanel
            result={viability}
            radiusMeters={viabilityRadius}
            onRadiusChange={(r) => {
              setViabilityRadius(r);
              void runViability(viability.lat, viability.lng, r);
            }}
            onSelectCandidate={focusNodeById}
            onClose={() => {
              setViability(null);
              viabilityMarkerRef.current?.remove();
            }}
          />
        </div>
      )}

      {/* Right Floating Inspector Panel for selected Node or Cable */}
      {(selectedNode || selectedCable) && !viability && (
        <div
          className="absolute right-3 top-16 z-20 w-80 rounded-2xl border shadow-xl overflow-hidden flex flex-col max-h-[75vh]"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--bg-surface) 95%, transparent)',
            borderColor: 'var(--border-subtle)',
            backdropFilter: 'blur(10px)',
          }}
        >
          <div
            className="px-4 py-3 border-b flex items-center justify-between gap-2"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="min-w-0">
              <div className="text-xs font-semibold truncate">
                {selectedNode ? selectedNode.name : selectedCable?.name}
              </div>
              <div className="text-[10px] opacity-65">
                {selectedNode
                  ? `${FTTH_NODE_TYPE_LABELS[selectedNode.type]} · ${selectedNode.lat.toFixed(5)}, ${selectedNode.lng.toFixed(5)}`
                  : `${FTTH_CABLE_TYPE_LABELS[selectedCable!.type]} · ${formatMeters(selectedCable!.lengthMeters)} · ${selectedCable!.fiberCount}H`}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedNodeId(null);
                setSelectedCableId(null);
              }}
              className="w-7 h-7 rounded-full inline-flex items-center justify-center opacity-70 hover:opacity-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-4 overflow-y-auto space-y-3 text-xs">
            {/* Quick Action Buttons for Node */}
            {selectedNode && (
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setDiagramNodeId(selectedNode.id)}
                  className="col-span-2 h-9 px-3 rounded-xl text-white font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer hover:opacity-90"
                  style={{ backgroundColor: 'var(--brand-accent)' }}
                >
                  <GitBranch className="w-3.5 h-3.5" />
                  Diagrama de caja y fusiones
                </button>
                <button
                  type="button"
                  onClick={() => void handleTraceNode(selectedNode.id)}
                  className="h-8 px-2 rounded-lg border inline-flex items-center justify-center gap-1 cursor-pointer hover:border-cyan-500"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <Activity className="w-3.5 h-3.5 text-cyan-500" />
                  Trazar OLT
                </button>
                <button
                  type="button"
                  onClick={() => void handleSimulateImpact('NODE', selectedNode.id)}
                  className="h-8 px-2 rounded-lg border inline-flex items-center justify-center gap-1 cursor-pointer hover:border-red-500"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-red-500" />
                  Simular corte
                </button>
              </div>
            )}

            {selectedCable && (
              <button
                type="button"
                onClick={() => void handleSimulateImpact('CABLE', selectedCable.id)}
                className="w-full h-9 px-3 rounded-xl border font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer hover:border-red-500 text-red-500"
                style={{ borderColor: 'rgba(239,68,68,0.35)', backgroundColor: 'rgba(239,68,68,0.06)' }}
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                Simular corte de este cable
              </button>
            )}

            {/* Optical & Port summary for Node */}
            {selectedNode && (selectedNode.portSummary?.total ?? 0) > 0 && (
              <div
                className="p-2.5 rounded-xl border flex items-center justify-between text-[11px]"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
              >
                <span>
                  Puertos:{' '}
                  <strong className="text-emerald-500">
                    {selectedNode.portSummary?.free} libres
                  </strong>{' '}
                  / {selectedNode.portSummary?.total}
                </span>
                {selectedNode.estimatedPowerDbm !== null &&
                  selectedNode.estimatedPowerDbm !== undefined && (
                    <span
                      className="font-mono font-semibold"
                      style={{
                        color: getOpticalQuality(selectedNode.estimatedPowerDbm).color,
                      }}
                    >
                      {selectedNode.estimatedPowerDbm.toFixed(1)} dBm
                    </span>
                  )}
              </div>
            )}

            {/* Edit Form */}
            <label className="block">
              <span className="text-[11px] opacity-65">Nombre</span>
              <input
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="mt-1 w-full h-8 px-2.5 rounded-lg border text-xs"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="text-[11px] opacity-65">Código</span>
                <input
                  value={editCode}
                  onChange={(e) => setEditCode(e.target.value)}
                  className="mt-1 w-full h-8 px-2.5 rounded-lg border text-xs font-mono"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                />
              </label>
              <label className="block">
                <span className="text-[11px] opacity-65">Estado</span>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value)}
                  className="mt-1 w-full h-8 px-2 rounded-lg border text-xs"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                >
                  {(selectedNode ? FTTH_NODE_STATUSES : FTTH_CABLE_STATUSES).map((s) => (
                    <option key={s} value={s} style={{ color: '#0f172a' }}>
                      {selectedNode
                        ? FTTH_NODE_STATUS_LABELS[s as FtthNodeStatus]
                        : FTTH_CABLE_STATUS_LABELS[s as FtthCableStatus]}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {selectedNode && (selectedNode.type === 'POP' || selectedNode.type === 'NAP' || selectedNode.type === 'CTO') && (
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="text-[11px] opacity-65">Capacidad</span>
                  <input
                    type="number"
                    value={editCapacity}
                    onChange={(e) => setEditCapacity(e.target.value)}
                    className="mt-1 w-full h-8 px-2.5 rounded-lg border text-xs font-mono"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                  />
                </label>
                {selectedNode.type === 'POP' && (
                  <label className="block">
                    <span className="text-[11px] opacity-65">TX OLT (dBm)</span>
                    <input
                      type="number"
                      step="0.5"
                      value={editTxPower}
                      onChange={(e) => setEditTxPower(e.target.value)}
                      className="mt-1 w-full h-8 px-2.5 rounded-lg border text-xs font-mono"
                      style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
                    />
                  </label>
                )}
              </div>
            )}

            <label className="block">
              <span className="text-[11px] opacity-65">Notas</span>
              <textarea
                rows={2}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                className="mt-1 w-full px-2.5 py-1.5 rounded-lg border text-xs resize-none"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
              />
            </label>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => void handleSaveInspector()}
                className="flex-1 h-8 rounded-lg text-white font-medium cursor-pointer hover:opacity-90 disabled:opacity-50"
                style={{ backgroundColor: 'var(--brand-primary)' }}
              >
                {savingEdit ? 'Guardando...' : 'Guardar'}
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteSelected()}
                title="Eliminar"
                className="h-8 w-8 rounded-lg border inline-flex items-center justify-center text-red-500 cursor-pointer hover:bg-red-500/10"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Live Elevation Pill when 3D Terrain is enabled */}
      {terrain3d && hoverElevationM !== null && (
        <div
          className="absolute bottom-12 left-3 z-20 px-3 py-1 rounded-full border shadow-md backdrop-blur-md text-[11px] font-mono font-semibold flex items-center gap-1.5"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--bg-surface) 90%, transparent)',
            borderColor: 'var(--border-subtle)',
            color: '#10b981',
          }}
        >
          <Mountain className="w-3.5 h-3.5" />
          <span>{hoverElevationM.toLocaleString('es-PE')} m s.n.m.</span>
        </div>
      )}

      {/* Loading overlay badge */}
      {loading && (
        <div
          className="absolute bottom-5 left-3 z-20 px-3 py-1.5 rounded-full border shadow text-xs flex items-center gap-2"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
        >
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          Sincronizando red...
        </div>
      )}

      {/* New Project Modal */}
      {newProjOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-[2px]"
          onClick={() => setNewProjOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border p-5 shadow-2xl space-y-4"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-semibold">Nuevo proyecto de mapa FTTH</h3>
            <input
              type="text"
              autoFocus
              value={newProjName}
              onChange={(e) => setNewProjName(e.target.value)}
              placeholder="Ej: Sector Norte - Miraflores"
              className="w-full h-10 px-3 rounded-xl border text-sm"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-canvas)' }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleCreateProject();
              }}
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNewProjOpen(false)}
                className="h-9 px-3 rounded-xl border text-xs cursor-pointer"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void handleCreateProject()}
                className="h-9 px-4 rounded-xl text-xs font-medium text-white cursor-pointer"
                style={{ backgroundColor: 'var(--brand-accent)' }}
              >
                Crear proyecto
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Box Splice / Splitter / Port Diagram Modal */}
      <BoxDiagramModal
        nodeId={diagramNodeId}
        onClose={() => setDiagramNodeId(null)}
        onUpdated={() => void loadMapData(activeProjectId)}
        onHighlightTrace={(tr) => setTraceResult(tr)}
      />

      {/* Outage Impact Modal */}
      <OutageImpactModal
        impact={impactResult}
        onClose={() => setImpactResult(null)}
        onFocusNode={focusNodeById}
      />
    </div>
  );
}
