import 'server-only';
import { haversineKm } from '@/lib/trip/geo';
import type { CatalogKind, CatalogPlace } from '@/lib/trip/catalog';
import { cached, claimSlot, ProviderError, USER_AGENT } from '../fetch';

/**
 * Places from OpenStreetMap through the Overpass API: attractions with opening hours, restaurants
 * and cafés, and places to stay. Data © OpenStreetMap contributors, ODbL.
 *
 * Public Overpass instances are free but best-effort and often busy (checked 2026-11-17: the main
 * instance was at capacity; its policy asks commercial users to self-host or pay). So:
 * - one query at a time app-wide (Postgres slot), results cached 7 days;
 * - instances tried in order within a time budget; on failure the planner continues without OSM
 *   (attractions still come from Wikipedia) and says so;
 * - set OVERPASS_URLS to a self-hosted or paid instance before a commercial launch.
 */

const ENDPOINTS = (process.env.OVERPASS_URLS ?? 'https://maps.mail.ru/osm/tools/overpass/api/interpreter,https://overpass-api.de/api/interpreter')
  .split(',')
  .map((u) => u.trim())
  .filter(Boolean);
const TTL = 7 * 24 * 3600;

export interface OsmElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

export function overpassQuery(lat: number, lon: number, attractionRadiusM = 15000, localRadiusM = 5000): string {
  const a = `around:${attractionRadiusM},${lat},${lon}`;
  const l = `around:${localRadiusM},${lat},${lon}`;
  return `[out:json][timeout:25];
(
  nwr(${a})["tourism"~"^(attraction|museum|viewpoint|gallery|zoo|theme_park|aquarium)$"]["name"];
  nwr(${a})["historic"~"^(monument|castle|fort|palace|ruins|archaeological_site|memorial|temple)$"]["name"];
  nwr(${a})["natural"~"^(beach|peak|waterfall)$"]["name"];
)->.a;
.a out center tags 150;
nwr(${l})["amenity"~"^(restaurant|cafe)$"]["name"]->.f;
.f out center tags 90;
nwr(${l})["tourism"~"^(hotel|guest_house|hostel|motel)$"]["name"]->.s;
.s out center tags 50;`;
}

export function classify(tags: Record<string, string>): CatalogKind | null {
  if (tags.amenity === 'restaurant' || tags.amenity === 'cafe') return 'food';
  if (/^(hotel|guest_house|hostel|motel)$/.test(tags.tourism ?? '')) return 'stay';
  if (tags.tourism || tags.historic || tags.natural) return 'attraction';
  return null;
}

const categoryOf = (t: Record<string, string>) =>
  t.tourism ? t.tourism.replace(/_/g, ' ') : t.historic ? t.historic.replace(/_/g, ' ') : t.natural ?? t.amenity ?? 'place';

const addressOf = (t: Record<string, string>) =>
  [t['addr:housenumber'], t['addr:street'], t['addr:suburb'], t['addr:city']].filter(Boolean).join(', ') || undefined;

/** Only http(s) links, so a tag can't smuggle a javascript: URL into the page. */
export const safeUrl = (u: string | undefined) => {
  if (!u) return undefined;
  const v = /^https?:\/\//i.test(u) ? u : /^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(u) ? `https://${u}` : '';
  try {
    return v ? new URL(v).toString() : undefined;
  } catch {
    return undefined;
  }
};

/** Popular places first: a Wikipedia/Wikidata link, opening hours and a website make a record more useful. */
const richness = (t: Record<string, string>) => (t.wikidata ? 3 : 0) + (t.wikipedia ? 2 : 0) + (t.opening_hours ? 2 : 0) + (t.website ? 1 : 0) + (t.cuisine ? 1 : 0);

export function toCatalog(elements: OsmElement[], center: { lat: number; lon: number }, stopIndex: number, retrievedAt: string): CatalogPlace[] {
  const out: CatalogPlace[] = [];
  const seen = new Set<string>();
  const sorted = [...elements].sort((x, y) => richness(y.tags ?? {}) - richness(x.tags ?? {}));
  for (const el of sorted) {
    const t = el.tags ?? {};
    const lat = el.lat ?? el.center?.lat;
    const lon = el.lon ?? el.center?.lon;
    const kind = classify(t);
    if (!t.name || lat === undefined || lon === undefined || !kind) continue;
    const dedupe = `${kind}:${t.name.toLowerCase()}`;
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    const recordId = `${el.type}/${el.id}`;
    out.push({
      catalogId: '',
      kind,
      stopIndex,
      name: t['name:en'] ?? t.name,
      lat,
      lon,
      category: categoryOf(t),
      address: addressOf(t),
      website: safeUrl(t.website ?? t['contact:website']),
      openingHours: t.opening_hours,
      wikipedia: t.wikipedia ? `https://${t.wikipedia.split(':')[0]}.wikipedia.org/wiki/${encodeURIComponent(t.wikipedia.split(':').slice(1).join(':').replace(/ /g, '_'))}` : undefined,
      cuisine: t.cuisine?.replace(/;/g, ', ').replace(/_/g, ' '),
      fee: t.fee,
      wheelchair: t.wheelchair,
      distanceKm: Math.round(haversineKm(center, { lat, lon }) * 10) / 10,
      source: {
        provider: 'openstreetmap',
        recordId: t.wikidata ? `${recordId} (${t.wikidata})` : recordId,
        url: `https://www.openstreetmap.org/${recordId}`,
        retrievedAt,
        status: 'listed',
        fields: ['name', 'location', ...(t.opening_hours ? ['opening_hours'] : []), ...(t.website ? ['website'] : [])],
      },
    });
  }
  return out;
}

async function runQuery(query: string, deadline: number): Promise<OsmElement[]> {
  let lastError: unknown = new ProviderError('overpass', 'no instance configured');
  for (const endpoint of ENDPOINTS) {
    const remaining = deadline - Date.now();
    if (remaining < 4000) break;
    if (!(await claimSlot('overpass', 1000, 3))) continue;
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'User-Agent': USER_AGENT, 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: new URLSearchParams({ data: query }),
        signal: AbortSignal.timeout(Math.min(remaining, 28_000)),
      });
      if (!res.ok) throw new ProviderError('overpass', `HTTP ${res.status} from ${new URL(endpoint).host}`, res.status);
      const body = (await res.json()) as { elements?: OsmElement[]; remark?: string };
      if (!Array.isArray(body.elements)) throw new ProviderError('overpass', 'unexpected response');
      // A runtime error remark with no elements means the query timed out on the server.
      if (body.remark && body.elements.length === 0) throw new ProviderError('overpass', body.remark.slice(0, 120));
      return body.elements;
    } catch (e) {
      lastError = e;
      console.warn('[trip] overpass failed:', e instanceof Error ? e.message : e);
    }
  }
  throw lastError;
}

export async function osmPlaces(center: { lat: number; lon: number }, stopIndex: number, budgetMs = 30_000): Promise<CatalogPlace[]> {
  const deadline = Date.now() + budgetMs;
  const key = `osm:v1:${center.lat.toFixed(3)},${center.lon.toFixed(3)}`;
  const elements = await cached(key, TTL, () => runQuery(overpassQuery(center.lat, center.lon), deadline));
  return toCatalog(elements, center, stopIndex, new Date().toISOString());
}
