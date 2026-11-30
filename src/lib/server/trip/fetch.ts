import 'server-only';
import { db } from '../db';

/**
 * Shared plumbing for the planner's external providers: an identifying User-Agent (required by
 * OpenStreetMap, Wikimedia and MET Norway), timeouts, and a two-level cache (memory, then the
 * Postgres `provider_cache` table shared by every server instance).
 */

export const USER_AGENT = 'Travora/1.0 (travel social app; https://github.com/SiddharthaChathra/Traveholic)';

export class ProviderError extends Error {
  constructor(public provider: string, message: string, public status?: number) {
    super(`${provider}: ${message}`);
  }
}

export async function fetchJson<T>(provider: string, url: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<{ data: T; headers: Headers }> {
  const { timeoutMs = 10_000, headers, ...rest } = init;
  let res: Response;
  try {
    res = await fetch(url, {
      ...rest,
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', 'Accept-Language': 'en', ...headers },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    throw new ProviderError(provider, e instanceof Error ? e.message : 'network error');
  }
  if (!res.ok) throw new ProviderError(provider, `HTTP ${res.status}`, res.status);
  try {
    return { data: (await res.json()) as T, headers: res.headers };
  } catch {
    throw new ProviderError(provider, 'invalid JSON');
  }
}

const memory = new Map<string, { expires: number; value: unknown }>();
const MEMORY_MAX = 300;

export async function readCache<T>(key: string): Promise<T | undefined> {
  const hit = memory.get(key);
  if (hit && hit.expires > Date.now()) return hit.value as T;
  const { data, error } = await db().from('provider_cache').select('value, expires_at').eq('key', key).maybeSingle();
  if (error || !data) return undefined;
  const expires = new Date(data.expires_at).getTime();
  if (expires < Date.now()) return undefined;
  remember(key, data.value, expires);
  return data.value as T;
}

function remember(key: string, value: unknown, expires: number) {
  if (memory.size >= MEMORY_MAX) memory.delete(memory.keys().next().value!);
  memory.set(key, { expires, value });
}

export async function writeCache(key: string, value: unknown, ttlSeconds: number) {
  const expires = Date.now() + ttlSeconds * 1000;
  remember(key, value, expires);
  const { error } = await db().from('provider_cache').upsert({ key, value, expires_at: new Date(expires).toISOString() });
  if (error) console.error('[trip] cache write failed:', error.message);
  if (Math.random() < 0.02) await db().from('provider_cache').delete().lt('expires_at', new Date().toISOString());
}

/** Returns the cached value, or runs `load` and caches what it returns. Errors are not cached. */
export async function cached<T>(key: string, ttlSeconds: number, load: () => Promise<T>): Promise<T> {
  const hit = await readCache<T>(key);
  if (hit !== undefined) return hit;
  const value = await load();
  await writeCache(key, value, ttlSeconds);
  return value;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** App-wide request slot (Postgres), so all instances together respect a provider's rate policy. */
export async function claimSlot(provider: 'osrm' | 'overpass', intervalMs: number, attempts = 4): Promise<boolean> {
  for (let i = 0; i < attempts; i++) {
    const { data, error } = await db().rpc('claim_geocoder_slot', { p_provider: provider, p_interval_ms: intervalMs });
    if (error) {
      console.error(`[trip] ${provider} slot claim failed:`, error.message);
      return true; // fail open, like the rate limiter
    }
    if (data === true) return true;
    await sleep(intervalMs / 2 + Math.random() * 200);
  }
  return false;
}

/** Rounds coordinates for cache keys (≈100 m), so nearby requests share results. */
export const coordKey = (lat: number, lon: number, digits = 3) => `${lat.toFixed(digits)},${lon.toFixed(digits)}`;
