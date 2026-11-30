/** Shapes the trip API returns to the browser. */
import type { CatalogPlace } from './catalog';
import type { HoursCheck, PlanItem, Source, TripPlan, TripRequest } from './schema';

export interface ClientTrip {
  id: string;
  title: string;
  startDate: string;
  endDate: string;
  request: TripRequest;
  plan: TripPlan;
  catalog: CatalogPlace[];
  visibility: 'private' | 'link';
  shareToken: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface SharedTrip {
  title: string;
  startDate: string;
  endDate: string;
  plan: TripPlan;
  travellers: number;
}

export const HOURS_LABEL: Record<Exclude<HoursCheck, 'n/a'>, string> = {
  open: 'Open at this time (listed hours)',
  closed: 'Listed as closed at this time',
  unknown: 'Confirm opening hours',
};

export const SOURCE_NAME: Record<Source['provider'], string> = {
  openstreetmap: 'OpenStreetMap',
  wikipedia: 'Wikipedia',
  geoapify: 'Geoapify',
  travora: 'Travora',
  met_norway: 'MET Norway',
  osrm: 'OSRM',
  estimate: 'Estimate',
  user: 'You',
  ai: 'AI',
};

export const KIND_ICON: Record<PlanItem['kind'], string> = {
  activity: '📍',
  meal: '🍽️',
  checkin: '🛏️',
  free: '✨',
  rest: '☕',
  transfer: '🧭',
};

const fmtDate = (iso: string, opts: Intl.DateTimeFormatOptions) => new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, opts);
export const shortDate = (iso: string) => fmtDate(iso, { day: 'numeric', month: 'short' });
export const longDate = (iso: string) => fmtDate(iso, { weekday: 'short', day: 'numeric', month: 'short' });
