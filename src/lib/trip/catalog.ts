/** Places retrieved for a trip. The model may only pick from these (by `catalogId`). */
import type { PlaceRef } from './schema';

export type CatalogKind = 'attraction' | 'food' | 'stay' | 'agency';

export interface CatalogPlace extends PlaceRef {
  kind: CatalogKind;
  stopIndex: number;
  /** Straight-line distance from the stop's centre. */
  distanceKm: number;
  description?: string;
  fee?: string;
  cuisine?: string;
  wheelchair?: string;
  /** Lowest listed price on Travora (rooms for stays), in INR as listed. */
  priceFrom?: { amount: number; unit: string | null };
}

export const KIND_PREFIX: Record<CatalogKind, string> = { attraction: 'A', food: 'F', stay: 'S', agency: 'G' };

export const KIND_LABEL: Record<CatalogKind, string> = {
  attraction: 'Places to visit',
  food: 'Places to eat',
  stay: 'Places to stay',
  agency: 'Travel agencies',
};
