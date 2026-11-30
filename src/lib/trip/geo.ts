/** Distance and travel-time estimates (pure). Used when no routing engine answers, always labelled "estimate". */
import type { Leg, LegMode, TripRequest } from './schema';

const R = 6371;
const rad = (d: number) => (d * Math.PI) / 180;

export function haversineKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Roads are longer than straight lines; these factors and speeds are deliberately conservative. */
export function estimateLeg(straightKm: number, mode: LegMode): Leg {
  const km = Math.max(0, straightKm);
  let distanceKm: number;
  let durationMin: number;
  switch (mode) {
    case 'walk':
      distanceKm = km * 1.3;
      durationMin = (distanceKm / 4.5) * 60;
      break;
    case 'drive': {
      distanceKm = km * 1.35;
      const speed = distanceKm < 20 ? 22 : distanceKm < 150 ? 40 : 50;
      durationMin = (distanceKm / speed) * 60;
      break;
    }
    case 'transit': {
      distanceKm = km * 1.35;
      const speed = distanceKm < 20 ? 15 : 35;
      durationMin = (distanceKm / speed) * 60 + 10;
      break;
    }
    case 'train':
      distanceKm = km * 1.25;
      durationMin = (distanceKm / 50) * 60 + 30;
      break;
    case 'flight':
      distanceKm = km;
      // Gate-to-gate plus getting to and through two airports.
      durationMin = (km / 700) * 60 + 180;
      break;
  }
  return { mode, distanceKm: round1(distanceKm), durationMin: Math.max(1, Math.round(durationMin)), source: 'estimate' };
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** How to get between two places in the same destination, given the traveller's preference. */
export function localMode(straightKm: number, pref: TripRequest['travelMode'], stepFree = false): LegMode {
  if (straightKm <= (stepFree ? 0.6 : 1.2)) return 'walk';
  return pref === 'public' ? 'transit' : 'drive';
}

/** Default way to cover a long hop; the traveller still sees official links, never a schedule. */
export function intercityMode(straightKm: number, pref: TripRequest['travelMode'], allowFlights: boolean): LegMode {
  if (allowFlights && straightKm > 700) return 'flight';
  if (pref === 'own_car' || pref === 'taxi') return straightKm > 900 && allowFlights ? 'flight' : 'drive';
  return straightKm > 120 ? 'train' : 'drive';
}

export const MODE_LABEL: Record<LegMode, string> = {
  walk: 'Walk',
  drive: 'Drive',
  transit: 'Public transport',
  train: 'Train',
  flight: 'Flight',
};

export function formatDuration(min: number): string {
  const m = Math.round(min);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}
