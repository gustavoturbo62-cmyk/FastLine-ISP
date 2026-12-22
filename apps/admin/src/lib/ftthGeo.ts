import type { StyleSpecification } from 'maplibre-gl';

export type BaseMapStyleId = 'streets' | 'satellite' | 'dark' | 'terrain';

export const TERRARIUM_DEM_TILES = [
  'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',
];

export function buildBaseMapStyle(id: BaseMapStyleId): StyleSpecification {
  if (id === 'satellite') {
    return {
      version: 8,
      sources: {
        esri: {
          type: 'raster',
          tiles: [
            'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
          ],
          tileSize: 256,
          maxzoom: 19,
          attribution: '© Esri, Maxar, Earthstar Geographics',
        },
        labels: {
          type: 'raster',
          tiles: [
            'https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
          ],
          tileSize: 256,
          maxzoom: 19,
        },
      },
      layers: [
        { id: 'esri-imagery', type: 'raster', source: 'esri' },
        { id: 'esri-labels', type: 'raster', source: 'labels', paint: { 'raster-opacity': 0.9 } },
      ],
    };
  }

  if (id === 'dark') {
    return {
      version: 8,
      sources: {
        carto: {
          type: 'raster',
          tiles: [
            'https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png',
            'https://b.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png',
            'https://c.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png',
          ],
          tileSize: 256,
          maxzoom: 20,
          attribution: '© OpenStreetMap © CARTO',
        },
      },
      layers: [{ id: 'carto-dark', type: 'raster', source: 'carto' }],
    };
  }

  if (id === 'terrain') {
    return {
      version: 8,
      sources: {
        opentopo: {
          type: 'raster',
          tiles: [
            'https://a.tile.opentopomap.org/{z}/{x}/{y}.png',
            'https://b.tile.opentopomap.org/{z}/{x}/{y}.png',
            'https://c.tile.opentopomap.org/{z}/{x}/{y}.png',
          ],
          tileSize: 256,
          maxzoom: 17,
          attribution: '© OpenStreetMap © OpenTopoMap (SRTM)',
        },
      },
      layers: [{ id: 'opentopo-terrain', type: 'raster', source: 'opentopo' }],
    };
  }

  return {
    version: 8,
    sources: {
      osm: {
        type: 'raster',
        tiles: [
          'https://a.tile.openstreetmap.org/{z}/{x}/{y}.png',
          'https://b.tile.openstreetmap.org/{z}/{x}/{y}.png',
          'https://c.tile.openstreetmap.org/{z}/{x}/{y}.png',
        ],
        tileSize: 256,
        maxzoom: 19,
        attribution: '© OpenStreetMap contributors',
      },
    },
    layers: [{ id: 'osm-streets', type: 'raster', source: 'osm' }],
  };
}

export function formatMeters(meters: number): string {
  if (!Number.isFinite(meters)) return '0 m';
  if (meters >= 1000) return `${(meters / 1000).toFixed(2)} km`;
  return `${Math.round(meters)} m`;
}

/**
 * Lightweight browser KML -> GeoJSON FeatureCollection parser.
 */
export function parseKmlToGeoJson(kmlText: string): {
  type: 'FeatureCollection';
  features: Array<{
    type: 'Feature';
    properties: Record<string, unknown>;
    geometry: { type: string; coordinates: unknown };
  }>;
} {
  const parser = new DOMParser();
  const xml = parser.parseFromString(kmlText, 'text/xml');
  const placemarks = Array.from(xml.getElementsByTagName('Placemark'));
  const features: Array<{
    type: 'Feature';
    properties: Record<string, unknown>;
    geometry: { type: string; coordinates: unknown };
  }> = [];

  for (const pm of placemarks) {
    const name = pm.getElementsByTagName('name')[0]?.textContent?.trim() ?? 'Elemento KML';
    const description = pm.getElementsByTagName('description')[0]?.textContent?.trim() ?? '';

    const pointEl = pm.getElementsByTagName('Point')[0];
    if (pointEl) {
      const raw = pointEl.getElementsByTagName('coordinates')[0]?.textContent?.trim();
      if (raw) {
        const [lngStr, latStr] = raw.split(',');
        const lng = Number(lngStr);
        const lat = Number(latStr);
        if (Number.isFinite(lat) && Number.isFinite(lng)) {
          features.push({
            type: 'Feature',
            properties: { name, description },
            geometry: { type: 'Point', coordinates: [lng, lat] },
          });
        }
      }
      continue;
    }

    const lineEl = pm.getElementsByTagName('LineString')[0];
    if (lineEl) {
      const raw = lineEl.getElementsByTagName('coordinates')[0]?.textContent?.trim();
      if (raw) {
        const coords = raw
          .split(/\s+/)
          .map((pair) => {
            const [lngStr, latStr] = pair.split(',');
            return [Number(lngStr), Number(latStr)] as [number, number];
          })
          .filter(([lng, lat]) => Number.isFinite(lat) && Number.isFinite(lng));
        if (coords.length >= 2) {
          features.push({
            type: 'Feature',
            properties: { name, description },
            geometry: { type: 'LineString', coordinates: coords },
          });
        }
      }
    }
  }

  return { type: 'FeatureCollection', features };
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function geoJsonToKml(
  name: string,
  fc: {
    features: Array<{
      properties?: Record<string, unknown>;
      geometry?: { type?: string; coordinates?: unknown };
    }>;
  },
): string {
  const placemarks = fc.features
    .map((f) => {
      const props = f.properties ?? {};
      const title = escapeXml(String(props.name ?? props.code ?? 'Elemento'));
      const desc = escapeXml(String(props.notes ?? props.nodeType ?? props.cableType ?? ''));
      const geom = f.geometry;
      if (!geom?.type) return '';

      if (geom.type === 'Point' && Array.isArray(geom.coordinates)) {
        const [lng, lat] = geom.coordinates;
        return `<Placemark><name>${title}</name><description>${desc}</description><Point><coordinates>${lng},${lat},0</coordinates></Point></Placemark>`;
      }
      if (geom.type === 'LineString' && Array.isArray(geom.coordinates)) {
        const coordStr = (geom.coordinates as Array<[number, number]>)
          .map(([lng, lat]) => `${lng},${lat},0`)
          .join(' ');
        return `<Placemark><name>${title}</name><description>${desc}</description><LineString><tessellate>1</tessellate><coordinates>${coordStr}</coordinates></LineString></Placemark>`;
      }
      return '';
    })
    .filter(Boolean)
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
<Document>
  <name>${escapeXml(name)}</name>
  ${placemarks}
</Document>
</kml>`;
}

export function downloadTextFile(filename: string, content: string, mime = 'application/json') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
