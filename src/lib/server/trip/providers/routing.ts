import 'server-only';
import { estimateLeg, haversineKm } from '@/lib/trip/geo';
import type { Leg, LegMode } from '@/lib/trip/schema';
import { cached, claimSlot, fetchJson } from '../fetch';

/**
 * Road routing for itinerary legs. One request per day covers all its stops (waypoints).
 *
 * Order: Geoapify (if GEOAPIFY_API_KEY is set; free tier allows commercial use with attribution)
 * → OSRM (default: FOSSGIS routing.openstreetmap.de, ≤1 request/second, NON-COMMERCIAL; set
 * OSRM_URL to a self-hosted server before launch) → straight-line estimate.
 * Every leg says which one produced it. Public transport is never "routed": we have no free
 * schedule data, so transit legs are always estimates derived from road distance.
 */

const OSRM_URL = process.env.OSRM_URL ?? 'https://routing.openstreetmap.de';
const TTL = 30 * 24 * 3600;
const MAX_WAYPOINTS = 25;

type Pt = { lat: number; lon: number };
type Profile = 'car' | 'foot';
type RawLeg = { distanceKm: number; durationMin: number; source: 'osrm' | 'geoapify' };

const ptKey = (p: Pt) => `${p.lon.toFixed(5)},${p.lat.toFixed(5)}`;

async function osrm(points: Pt[], profile: Profile): Promise<RawLeg[]> {
  if (!(await claimSlot('osrm', 1100, 4))) throw new Error('osrm busy');
  const path = profile === 'car' ? 'routed-car/route/v1/driving' : 'routed-foot/route/v1/foot';
  const base = OSRM_URL.replace(/\/$/, '');
  // A self-hosted OSRM has no profile prefix; FOSSGIS needs it.
  const url = base.includes('routing.openstreetmap.de')
    ? `${base}/${path}/${points.map(ptKey).join(';')}?overview=false`
    : `${base}/route/v1/${profile === 'car' ? 'driving' : 'foot'}/${points.map(ptKey).join(';')}?overview=false`;
  const { data } = await fetchJson<{ code: string; routes?: { legs: { distance: number; duration: number }[] }[] }>('osrm', url, { timeoutMs: 10_000 });
  if (data.code !== 'Ok' || !data.routes?.[0]) throw new Error(`osrm ${data.code}`);
  return data.routes[0].legs.map((l) => ({ distanceKm: l.distance / 1000, durationMin: l.duration / 60, source: 'osrm' as const }));
}

async function geoapify(points: Pt[], profile: Profile): Promise<RawLeg[]> {
  const key = process.env.GEOAPIFY_API_KEY!;
  const url = `https://api.geoapify.com/v1/routing?waypoints=${points.map((p) => `${p.lat},${p.lon}`).join('|')}&mode=${profile === 'car' ? 'drive' : 'walk'}&apiKey=${encodeURIComponent(key)}`;
  const { data } = await fetchJson<{ features?: { properties: { legs: { distance: number; time: number }[] } }[] }>('geoapify', url, { timeoutMs: 10_000 });
  const legs = data.features?.[0]?.properties.legs;
  if (!legs?.length) throw new Error('geoapify no route');
  return legs.map((l) => ({ distanceKm: l.distance / 1000, durationMin: l.time / 60, source: 'geoapify' as const }));
}

/** Legs between consecutive points by road (car profile) or on foot, or null when no engine answered. */
export async function routeLegs(points: Pt[], profile: Profile = 'car'): Promise<RawLeg[] | null> {
  if (points.length < 2) return [];
  if (points.length > MAX_WAYPOINTS) return null;
  const key = `route:v1:${profile}:${points.map(ptKey).join(';')}`;
  try {
    return await cached(key, TTL, async () => {
      if (process.env.GEOAPIFY_API_KEY) {
        try {
          return await geoapify(points, profile);
        } catch (e) {
          console.warn('[trip] geoapify routing failed:', e instanceof Error ? e.message : e);
        }
      }
      return await osrm(points, profile);
    });
  } catch (e) {
    console.warn('[trip] routing unavailable, using estimates:', e instanceof Error ? e.message : e);
    return null;
  }
}

/** Turns a routed (or missing) road leg into the leg for the chosen mode. */
export function legFor(mode: LegMode, a: Pt, b: Pt, road: RawLeg | null): Leg {
  const straight = haversineKm(a, b);
  if (!road || mode === 'flight') return estimateLeg(straight, mode);
  const km = Math.round(road.distanceKm * 10) / 10;
  switch (mode) {
    case 'drive':
      return { mode, distanceKm: km, durationMin: Math.max(1, Math.round(road.durationMin)), source: road.source };
    case 'walk':
      return { mode, distanceKm: km, durationMin: Math.max(1, Math.round((road.distanceKm / 4.5) * 60)), source: 'estimate' };
    case 'transit':
      // Buses and metros are slower than driving and need waiting time; no schedules are known.
      return { mode, distanceKm: km, durationMin: Math.round(road.durationMin * 1.6 + 10), source: 'estimate' };
    case 'train':
      return { mode, distanceKm: km, durationMin: Math.round((road.distanceKm / 50) * 60 + 30), source: 'estimate' };
  }
}
