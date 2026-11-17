'use client';

/**
 * Base maps, free with no API key and no request limits.
 *
 * Primary: OpenFreeMap vector tiles (https://openfreemap.org — no keys, no usage caps,
 * funded by donations), drawn with MapLibre inside Leaflet. Light and dark styles are
 * real styles, not filters.
 *
 * Fallback: OpenStreetMap raster tiles, used when the device has no hardware WebGL
 * (MapLibre would be too slow) or the vector map fails to load. OSM asks for light use,
 * which a fallback is. Dark mode on the fallback is a CSS filter (`.tv-map-tiles` in
 * globals.css).
 *
 * Note: CARTO basemaps now require an API key, so they are not used.
 */
import type * as Leaflet from 'leaflet';
import 'maplibre-gl/dist/maplibre-gl.css';
import { hardwareWebGL } from './browser';

export const OSM_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const OFM_ATTRIBUTION =
  '<a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a> &copy; <a href="https://www.openmaptiles.org/" target="_blank" rel="noreferrer">OpenMapTiles</a> ' +
  OSM_ATTRIBUTION;
/**
 * MapLibre's web worker, served from our own origin (allowed by CSP worker-src 'self').
 * Must match the installed maplibre-gl version (tests/unit/map-tiles.test.ts checks this).
 * After upgrading: cp node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs public/vendor/maplibre-gl-worker-<version>.mjs
 */
export const MAPLIBRE_VERSION = '6.16.0';
export const MAPLIBRE_WORKER_URL = `/vendor/maplibre-gl-worker-${MAPLIBRE_VERSION}.mjs`;

const ofmStyle = (dark: boolean) => `https://tiles.openfreemap.org/styles/${dark ? 'fiord' : 'liberty'}`;

/** How long the vector map may take to load before we fall back to raster tiles. */
const VECTOR_LOAD_TIMEOUT_MS = 10_000;

export interface Basemap {
  kind: 'vector' | 'raster';
  setDark(dark: boolean): void;
  remove(): void;
}

function addRaster(L: typeof Leaflet, map: Leaflet.Map, dark: boolean, alwaysDark = false): Basemap {
  const make = (d: boolean) =>
    L.tileLayer(OSM_TILES, {
      maxZoom: 19,
      attribution: OSM_ATTRIBUTION,
      className: d || alwaysDark ? 'tv-map-tiles tv-map-tiles-dark' : 'tv-map-tiles',
    }).addTo(map);
  let layer = make(dark);
  return {
    kind: 'raster',
    setDark(d) {
      map.removeLayer(layer);
      layer = make(d);
    },
    remove: () => {
      map.removeLayer(layer);
    },
  };
}

/**
 * Adds the base map to a Leaflet map. Resolves once a layer is attached (vector if it
 * loads in time, otherwise raster). `alwaysDark` forces the dark look regardless of theme.
 */
export async function addBasemap(
  L: typeof Leaflet,
  map: Leaflet.Map,
  opts: { dark: boolean; alwaysDark?: boolean },
): Promise<Basemap> {
  const dark = opts.dark || !!opts.alwaysDark;
  if (!hardwareWebGL()) return addRaster(L, map, dark, opts.alwaysDark);

  try {
    const [{ maplibreGL }, maplibre] = await Promise.all([import('@maplibre/maplibre-gl-leaflet'), import('maplibre-gl')]);
    maplibre.setWorkerUrl(MAPLIBRE_WORKER_URL);
    const layer = maplibreGL({ style: ofmStyle(dark), attribution: OFM_ATTRIBUTION } as Parameters<typeof maplibreGL>[0]);
    layer.addTo(map);
    const gl = layer.getMaplibreMap();
    const loaded = await new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => resolve(false), VECTOR_LOAD_TIMEOUT_MS);
      gl.once('load', () => {
        clearTimeout(timer);
        resolve(true);
      });
    });
    if (!loaded) throw new Error('vector map did not load');
    return {
      kind: 'vector',
      setDark(d) {
        gl.setStyle(ofmStyle(d || !!opts.alwaysDark));
      },
      remove: () => {
        map.removeLayer(layer);
      },
    };
  } catch (e) {
    console.warn('[map] vector tiles unavailable, using raster fallback:', e);
    map.eachLayer((l) => {
      if ((l as { getMaplibreMap?: unknown }).getMaplibreMap) map.removeLayer(l);
    });
    return addRaster(L, map, dark, opts.alwaysDark);
  }
}

/**
 * Satellite imagery (Esri World Imagery). With NEXT_PUBLIC_ARCGIS_API_KEY set, tiles come from
 * the authenticated ArcGIS Location Platform endpoint (free tier, allowed for commercial use,
 * key restricted by referrer in the ArcGIS dashboard). Without a key, the public endpoint is
 * used, which is for development and non-commercial use only.
 */
const ARCGIS_KEY = process.env.NEXT_PUBLIC_ARCGIS_API_KEY;
export const ESRI_IMAGERY_URL = ARCGIS_KEY
  ? `https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token=${encodeURIComponent(ARCGIS_KEY)}`
  : 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
export const ESRI_ATTRIBUTION =
  'Powered by <a href="https://www.esri.com" target="_blank" rel="noreferrer">Esri</a> | Esri, Maxar, Earthstar Geographics, and the GIS User Community';
