import 'server-only';
import { db } from './db';

/**
 * Address search and reverse geocoding, free and without API keys.
 *
 * 1. Cache: in-memory per instance, then a Postgres table shared by every instance
 *    (7 days). Most lookups never leave our servers.
 * 2. Nominatim (OpenStreetMap). Its policy allows at most 1 request/second for the
 *    whole app, so every instance claims a slot in Postgres (`claim_geocoder_slot`)
 *    before calling it. https://operations.osmfoundation.org/policies/nominatim/
 * 3. Photon (komoot, also OpenStreetMap data) when Nominatim is busy, rate-limited or
 *    down. Throttled the same way, at most 5 requests/second app-wide.
 * If both fail the API answers 503 and the user can still place the pin by hand.
 */

const USER_AGENT = 'Travora/1.0 (travel social app; https://github.com/SiddharthaChathra/Traveholic)';
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MEMORY_MAX = 500;
const REQUEST_TIMEOUT_MS = 6000;

export interface Place {
  label: string;
  lat: number;
  lon: number;
}

type Provider = { name: 'nominatim' | 'photon'; intervalMs: number; attempts: number };
const PROVIDERS: Provider[] = [
  { name: 'nominatim', intervalMs: 1100, attempts: 3 },
  { name: 'photon', intervalMs: 200, attempts: 3 },
];

// ---------------------------------------------------------------- cache
const memory = new Map<string, { at: number; value: unknown }>();

async function fromCache<T>(key: string): Promise<T | undefined> {
  const hit = memory.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value as T;
  const { data, error } = await db().from('geocode_cache').select('value, expires_at').eq('key', key).maybeSingle();
  if (error || !data || new Date(data.expires_at).getTime() < Date.now()) return undefined;
  // Stored wrapped as { v } so a cached 'no result' (null) is distinguishable from a miss.
  const value = (data.value as { v: unknown }).v;
  rememberLocally(key, value);
  return value as T;
}

function rememberLocally(key: string, value: unknown) {
  if (memory.size >= MEMORY_MAX) memory.delete(memory.keys().next().value!);
  memory.set(key, { at: Date.now(), value });
}

async function remember(key: string, value: unknown) {
  rememberLocally(key, value);
  const expires_at = new Date(Date.now() + CACHE_TTL_MS).toISOString();
  const { error } = await db().from('geocode_cache').upsert({ key, value: { v: value }, expires_at });
  if (error) console.error('[geocode] cache write failed:', error.message);
  // Occasionally sweep expired rows so the table stays small.
  if (Math.random() < 0.02) await db().from('geocode_cache').delete().lt('expires_at', new Date().toISOString());
}

// ---------------------------------------------------------------- throttle
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Claims an app-wide request slot for the provider, retrying briefly. */
async function claimSlot(p: Provider): Promise<boolean> {
  for (let i = 0; i < p.attempts; i++) {
    const { data, error } = await db().rpc('claim_geocoder_slot', { p_provider: p.name, p_interval_ms: p.intervalMs });
    if (error) {
      console.error('[geocode] slot claim failed:', error.message);
      return false;
    }
    if (data === true) return true;
    await sleep(p.intervalMs / 2 + Math.random() * 150);
  }
  return false;
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'en' },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`${new URL(url).host} ${res.status}`);
  return res.json() as Promise<T>;
}

// ---------------------------------------------------------------- providers
type NominatimPlace = { display_name: string; lat: string; lon: string; error?: string };
type PhotonFeature = { properties: Record<string, string | undefined>; geometry: { coordinates: [number, number] } };

/** Photon returns parts; join them into one readable line, most specific first. */
export function photonLabel(p: Record<string, string | undefined>): string {
  const street = [p.housenumber, p.street].filter(Boolean).join(' ');
  const parts = [p.name, street, p.district, p.city ?? p.town ?? p.village, p.county, p.state, p.postcode, p.country];
  return [...new Set(parts.filter((x): x is string => !!x && x.trim() !== ''))].join(', ');
}

const fromPhoton = (f: PhotonFeature): Place => ({
  label: photonLabel(f.properties),
  lat: f.geometry.coordinates[1],
  lon: f.geometry.coordinates[0],
});

async function search(p: Provider, q: string): Promise<Place[]> {
  const e = encodeURIComponent(q);
  if (p.name === 'nominatim') {
    const raw = await getJson<NominatimPlace[]>(`https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=0&limit=5&q=${e}`);
    return raw.map((r) => ({ label: r.display_name, lat: Number(r.lat), lon: Number(r.lon) }));
  }
  const raw = await getJson<{ features: PhotonFeature[] }>(`https://photon.komoot.io/api/?limit=5&lang=en&q=${e}`);
  return raw.features.map(fromPhoton);
}

async function reverse(p: Provider, lat: number, lon: number): Promise<Place | null> {
  if (p.name === 'nominatim') {
    const raw = await getJson<NominatimPlace>(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&lat=${lat}&lon=${lon}`);
    return raw.error ? null : { label: raw.display_name, lat: Number(raw.lat), lon: Number(raw.lon) };
  }
  const raw = await getJson<{ features: PhotonFeature[] }>(`https://photon.komoot.io/reverse?lang=en&lat=${lat}&lon=${lon}`);
  return raw.features[0] ? fromPhoton(raw.features[0]) : null;
}

/** Tries each provider in order; throws only when all of them are unavailable. */
async function withFallback<T>(task: (p: Provider) => Promise<T>): Promise<T> {
  let lastError: unknown = new Error('no geocoder slot available');
  for (const p of PROVIDERS) {
    if (!(await claimSlot(p))) continue;
    try {
      return await task(p);
    } catch (e) {
      lastError = e;
      console.warn(`[geocode] ${p.name} failed:`, e instanceof Error ? e.message : e);
    }
  }
  throw lastError;
}

// ---------------------------------------------------------------- public API
export async function searchPlaces(query: string): Promise<Place[]> {
  const q = query.trim().replace(/\s+/g, ' ');
  const key = `s:${q.toLowerCase()}`;
  const cached = await fromCache<Place[]>(key);
  if (cached) return cached;
  const places = await withFallback((p) => search(p, q));
  await remember(key, places);
  return places;
}

export async function reversePlace(lat: number, lon: number): Promise<Place | null> {
  // ~11 m precision is plenty for an address and makes the cache effective.
  const key = `r:${lat.toFixed(4)},${lon.toFixed(4)}`;
  const cached = await fromCache<Place | null>(key);
  if (cached !== undefined) return cached;
  const place = await withFallback((p) => reverse(p, lat, lon));
  await remember(key, place);
  return place;
}
