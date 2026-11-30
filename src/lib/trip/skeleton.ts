/**
 * The fixed frame of a trip (pure): which stop each day belongs to, and the journeys
 * (home → first stop, between stops, last stop → home) with the day each one happens.
 */
import { estimateLeg, haversineKm, intercityMode } from './geo';
import { addDays, allocateNights, daysBetween, type IntercityLeg, type PlaceInput, type TripRequest } from './schema';

export interface SkeletonStop extends PlaceInput {
  nights: number;
  firstDay: number;
  lastDay: number;
}

export interface Skeleton {
  stops: SkeletonStop[];
  days: { dayNumber: number; date: string; stopIndex: number }[];
  journeys: (Omit<IntercityLeg, 'suggestion' | 'cost' | 'links'> & { from: PlaceInput; to: PlaceInput })[];
}

/** Journeys shorter than this are part of local travel, not a separate journey. */
export const MIN_JOURNEY_KM = 8;

export function buildSkeleton(req: TripRequest): Skeleton {
  const totalDays = daysBetween(req.startDate, req.endDate) + 1;
  const nights = allocateNights(req.stops, totalDays - 1);

  let first = 1;
  const stops: SkeletonStop[] = req.stops.map((s, i) => {
    const stop = { label: s.label, lat: s.lat, lon: s.lon, nights: nights[i], firstDay: first, lastDay: first + nights[i] };
    first += nights[i];
    return stop;
  });

  const days = Array.from({ length: totalDays }, (_, k) => {
    const dayNumber = k + 1;
    // A day belongs to the stop where you sleep that night; the last day to the last stop.
    let stopIndex = stops.findIndex((s) => dayNumber >= s.firstDay && dayNumber < s.firstDay + s.nights);
    if (stopIndex < 0) stopIndex = stops.length - 1;
    return { dayNumber, date: addDays(req.startDate, k), stopIndex };
  });

  const journeys: Skeleton['journeys'] = [];
  // Home is named by its town only (the start may be a street address).
  const name = (p: PlaceInput) => (p === req.origin ? townLabel(p.label) : shortLabel(p.label));
  const add = (from: PlaceInput, to: PlaceInput, day: number) => {
    const km = haversineKm(from, to);
    if (km < MIN_JOURNEY_KM) return;
    const mode = intercityMode(km, req.travelMode, req.allowFlights);
    journeys.push({ from, to, fromLabel: name(from), toLabel: name(to), day, leg: estimateLeg(km, mode) });
  };
  add(req.origin, stops[0], 1);
  for (let i = 1; i < stops.length; i++) add(stops[i - 1], stops[i], stops[i].firstDay);
  add(stops[stops.length - 1], req.origin, totalDays);

  return { stops, days, journeys };
}

const parts = (label: string) => label.split(',').map((p) => p.trim()).filter(Boolean);

/** "Mysuru, Mysuru Taluk, Karnataka, 570001, India" → "Mysuru"; skips house numbers. */
export const shortLabel = (label: string) => parts(label).find((p) => !/\d/.test(p)) ?? parts(label)[0] ?? label;

/**
 * Town-level name for showing someone's starting point to others:
 * "12, MG Road, Shivajinagar, Bengaluru, Karnataka, 560001, India" → "Bengaluru".
 */
export function townLabel(label: string): string {
  const named = parts(label).filter((p) => !/\d/.test(p));
  return named.length >= 3 ? named[named.length - 3] : named[0] ?? 'Home';
}
