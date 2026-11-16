'use client';

import { createLocalStore, isArray } from './local-store';

/** A trip saved from the trip planner (stored per browser until trips move to the database). */
export interface PlannedTrip {
  id: string;
  destination: string;
  stayNights: number;
  startDate: string;
  endDate: string;
  budget: number;
  currency: string;
  flight: { airline: string; price: number; duration: string; stops: string } | null;
  stay: { name: string; price: number; rating: number } | null;
  savedAt: string;
}

const EMPTY: PlannedTrip[] = [];
export const plannedTripsStore = createLocalStore<PlannedTrip[]>('traveholic_planned_trips', EMPTY, isArray);
