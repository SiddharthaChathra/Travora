import 'server-only';

/**
 * Address search via OpenStreetMap Nominatim (free). Its usage policy requires
 * an identifying User-Agent, at most 1 request per second, and caching:
 * https://operations.osmfoundation.org/policies/nominatim/
 * Requests are serialised per server instance and cached in memory.
 */

const ENDPOINT = 'https://nominatim.openstreetmap.org';
const USER_AGENT = 'Travora/1.0 (travel social app; https://github.com/SiddharthaChathra/Traveholic)';
const MIN_INTERVAL_MS = 1100;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const CACHE_MAX = 500;

export interface Place {
  label: string;
  lat: number;
  lon: number;
}

const cache = new Map<string, { at: number; value: unknown }>();
let queue: Promise<unknown> = Promise.resolve();
let lastRequestAt = 0;

function fromCache<T>(key: string): T | undefined {
  const hit = cache.get(key);
  if (!hit) return undefined;
  if (Date.now() - hit.at > CACHE_TTL_MS) {
    cache.delete(key);
    return undefined;
  }
  return hit.value as T;
}

function remember(key: string, value: unknown) {
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
  cache.set(key, { at: Date.now(), value });
}

/** Runs requests one at a time, at least MIN_INTERVAL_MS apart. */
function throttled<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(async () => {
    const wait = lastRequestAt + MIN_INTERVAL_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastRequestAt = Date.now();
    return task();
  });
  queue = run.catch(() => undefined);
  return run;
}

async function nominatim<T>(path: string): Promise<T> {
  const res = await fetch(`${ENDPOINT}${path}`, {
    headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'en' },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Nominatim ${res.status}`);
  return res.json() as Promise<T>;
}

type RawPlace = { display_name: string; lat: string; lon: string };

export async function searchPlaces(query: string): Promise<Place[]> {
  const q = query.trim().replace(/\s+/g, ' ');
  const key = `s:${q.toLowerCase()}`;
  const cached = fromCache<Place[]>(key);
  if (cached) return cached;
  const raw = await throttled(() => nominatim<RawPlace[]>(`/search?format=jsonv2&addressdetails=0&limit=5&q=${encodeURIComponent(q)}`));
  const places = raw.map((p) => ({ label: p.display_name, lat: Number(p.lat), lon: Number(p.lon) }));
  remember(key, places);
  return places;
}

export async function reversePlace(lat: number, lon: number): Promise<Place | null> {
  // ~11 m precision is plenty for an address and makes the cache effective.
  const key = `r:${lat.toFixed(4)},${lon.toFixed(4)}`;
  const cached = fromCache<Place | null>(key);
  if (cached !== undefined) return cached;
  const raw = await throttled(() => nominatim<RawPlace & { error?: string }>(`/reverse?format=jsonv2&zoom=18&lat=${lat}&lon=${lon}`));
  const place = raw.error ? null : { label: raw.display_name, lat: Number(raw.lat), lon: Number(raw.lon) };
  remember(key, place);
  return place;
}
