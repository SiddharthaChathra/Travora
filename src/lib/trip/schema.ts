/**
 * Trip planner data model (shared by browser and server, unit-tested).
 *
 * - `tripRequestSchema` is what a traveller submits.
 * - `TripPlan` is what we store and render. The server builds it; the model never writes it
 *   directly (see src/lib/server/trip/plan.ts).
 */
import { z } from 'zod';

export const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'THB', 'AUD', 'CAD', 'JPY', 'NPR', 'LKR'] as const;
export type Currency = (typeof CURRENCIES)[number];

export const INTERESTS = [
  'beaches', 'mountains', 'trekking', 'heritage', 'nature', 'wildlife', 'food',
  'shopping', 'nightlife', 'adventure', 'culture', 'spiritual',
] as const;
export const DIETS = ['vegetarian', 'vegan', 'jain', 'halal', 'gluten_free', 'no_alcohol'] as const;
export const TRAVEL_MODES = ['public', 'own_car', 'taxi', 'mixed'] as const;
export const PACES = ['relaxed', 'balanced', 'packed'] as const;
export const STAY_STYLES = ['budget', 'mid', 'premium', 'any'] as const;
export const GROUP_TYPES = ['solo', 'couple', 'family', 'friends'] as const;

export const MAX_TRIP_DAYS = 14;
export const MAX_STOPS = 3;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export const placeInput = z.object({
  label: z.string().trim().min(2, 'Choose a place from the list.').max(200),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
});
export type PlaceInput = z.infer<typeof placeInput>;

const stopInput = placeInput.extend({ nights: z.number().int().min(0).max(MAX_TRIP_DAYS).optional() });

const money = z.number().finite().nonnegative().max(100_000_000);

/** Whole days between two ISO dates (UTC, so time zones and DST can't shift it). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

export function addDays(iso: string, n: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

export const todayIso = (now = new Date()) => now.toISOString().slice(0, 10);

export const tripRequestBase = z.object({
  origin: placeInput,
  stops: z.array(stopInput).min(1, 'Add a destination.').max(MAX_STOPS, `Up to ${MAX_STOPS} destinations.`),
  startDate: z.string().regex(ISO_DATE, 'Pick a start date.'),
  endDate: z.string().regex(ISO_DATE, 'Pick an end date.'),
  adults: z.number().int().min(1, 'At least one adult.').max(20),
  children: z.number().int().min(0).max(10).default(0),
  budget: z.object({
    amount: money.positive('Enter your total budget.'),
    currency: z.enum(CURRENCIES),
    stay: money.optional(),
    food: money.optional(),
    transport: money.optional(),
  }),
  travelMode: z.enum(TRAVEL_MODES),
  allowFlights: z.boolean().default(false),
  pace: z.enum(PACES).default('balanced'),
  interests: z.array(z.enum(INTERESTS)).max(INTERESTS.length).default([]),
  stayStyle: z.enum(STAY_STYLES).default('any'),
  roomOccupancy: z.number().int().min(1).max(4).default(2),
  diet: z.array(z.enum(DIETS)).max(DIETS.length).default([]),
  groupType: z.enum(GROUP_TYPES).default('friends'),
  stepFree: z.boolean().default(false),
  mustVisit: z.array(z.string().trim().min(2).max(80)).max(5).default([]),
  notes: z.string().trim().max(500).default(''),
  flexibleDates: z.boolean().default(false),
});

/** Cross-field rules. `today` is injectable for tests. */
export function tripRequestRules(today: () => string = () => todayIso()) {
  return (r: z.infer<typeof tripRequestBase>, ctx: z.RefinementCtx) => {
    const issue = (path: (string | number)[], message: string) => ctx.addIssue({ code: 'custom', path, message });
    const length = daysBetween(r.startDate, r.endDate);
    if (Number.isNaN(length)) return issue(['endDate'], 'Pick valid dates.');
    if (length < 0) issue(['endDate'], 'The end date must be on or after the start date.');
    if (length + 1 > MAX_TRIP_DAYS) issue(['endDate'], `Trips can be up to ${MAX_TRIP_DAYS} days. Plan longer journeys in parts.`);
    // One day of slack for time zones ahead of UTC.
    if (daysBetween(today(), r.startDate) < -1) issue(['startDate'], 'The start date is in the past.');
    if (daysBetween(today(), r.startDate) > 730) issue(['startDate'], 'Pick a start date within the next two years.');

    const nights = Math.max(0, length);
    const given = r.stops.map((s) => s.nights);
    if (given.every((n) => n !== undefined)) {
      const sum = given.reduce<number>((a, n) => a + (n ?? 0), 0);
      if (sum !== nights) issue(['stops'], `Nights at your stops add up to ${sum}, but the trip has ${nights}.`);
    }
    if (r.stops.length > 1 && r.stops.length > nights) issue(['stops'], 'Each destination needs at least one night. Add days or remove a destination.');
    if (r.stops.length > 1 && r.stops.some((s) => s.nights === 0)) issue(['stops'], 'Each destination needs at least one night.');

    const travellers = r.adults + r.children;
    if (r.groupType === 'solo' && travellers !== 1) issue(['groupType'], 'A solo trip is for one traveller. Change the group type or the number of travellers.');
    if (r.groupType === 'couple' && r.adults !== 2) issue(['groupType'], 'A couple trip needs exactly two adults.');
    if (r.groupType === 'family' && travellers < 2) issue(['groupType'], 'A family trip needs at least two travellers.');

    const parts = (r.budget.stay ?? 0) + (r.budget.food ?? 0) + (r.budget.transport ?? 0);
    if (parts > r.budget.amount) issue(['budget'], 'Your stay, food and transport budgets add up to more than the total budget.');
  };
}

export const tripRequestSchema = tripRequestBase.superRefine(tripRequestRules());
export type TripRequest = z.infer<typeof tripRequestBase>;
export type TripRequestInput = z.input<typeof tripRequestBase>;

export const tripLength = (r: Pick<TripRequest, 'startDate' | 'endDate'>) => daysBetween(r.startDate, r.endDate) + 1;
export const travellerCount = (r: Pick<TripRequest, 'adults' | 'children'>) => r.adults + r.children;

/** Splits the trip's nights across stops: given nights win, the rest is shared out evenly (earlier stops first). */
export function allocateNights(stops: { nights?: number }[], totalNights: number): number[] {
  const fixed = stops.map((s) => s.nights);
  const free = fixed.filter((n) => n === undefined).length;
  const remaining = Math.max(0, totalNights - fixed.reduce<number>((a, n) => a + (n ?? 0), 0));
  const base = free ? Math.floor(remaining / free) : 0;
  let extra = free ? remaining - base * free : 0;
  return fixed.map((n) => {
    if (n !== undefined) return n;
    const v = base + (extra > 0 ? 1 : 0);
    extra--;
    return v;
  });
}

// ---------------------------------------------------------------- stored plan
export const SOURCE_PROVIDERS = ['openstreetmap', 'wikipedia', 'geoapify', 'travora', 'met_norway', 'osrm', 'estimate', 'user', 'ai'] as const;
export type SourceProvider = (typeof SOURCE_PROVIDERS)[number];

export interface Source {
  provider: SourceProvider;
  /** Record id at the provider (e.g. "node/123", a Travora username). */
  recordId?: string;
  url?: string;
  retrievedAt: string;
  /** verified: from a trusted record; listed: from community data (OSM), may be out of date; unverified: not checked. */
  status: 'verified' | 'listed' | 'unverified';
  fields?: string[];
}

export interface TravoraRef {
  username: string;
  businessName: string;
  businessType: 'agency' | 'hotel' | 'restaurant';
  verified: boolean;
  rating: number | null;
  reviewCount: number;
  rank: number | null;
  priceRange: number | null;
}

export interface PlaceRef {
  catalogId: string;
  name: string;
  lat: number;
  lon: number;
  category: string;
  address?: string;
  website?: string;
  openingHours?: string;
  wikipedia?: string;
  source: Source;
  travora?: TravoraRef;
}

export const COST_CATEGORIES = ['stay', 'food', 'activities', 'local_transport', 'intercity', 'other'] as const;
export type CostCategory = (typeof COST_CATEGORIES)[number];
export const COST_BASES = ['per_person', 'per_group', 'per_room_night', 'per_vehicle'] as const;
export type CostBasis = (typeof COST_BASES)[number];

export interface CostLine {
  category: CostCategory;
  label: string;
  /** Unit amount in the trip currency. */
  amount: number;
  basis: CostBasis;
  /** Multiplier on top of the basis, e.g. nights for a stay or days for local transport. */
  quantity: number;
  /** travora: the listing's own price · estimate: AI estimate · user: typed by the traveller. */
  source: 'travora' | 'estimate' | 'user';
  note?: string;
}

export type LegMode = 'walk' | 'drive' | 'transit' | 'train' | 'flight';
export interface Leg {
  mode: LegMode;
  distanceKm: number;
  durationMin: number;
  /** Where the numbers came from: a routing engine, or a straight-line estimate. */
  source: 'osrm' | 'geoapify' | 'estimate';
}

export const ITEM_KINDS = ['activity', 'meal', 'checkin', 'free', 'rest', 'transfer'] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];
export type HoursCheck = 'open' | 'closed' | 'unknown' | 'n/a';

export interface PlanItem {
  id: string;
  kind: ItemKind;
  title: string;
  start: string; // HH:MM
  durationMin: number;
  reason: string;
  place?: PlaceRef;
  cost?: CostLine;
  travelFromPrev?: Leg;
  hoursCheck: HoursCheck;
  /** true once the traveller changed it; day regeneration keeps the day's edits only when asked. */
  edited?: boolean;
}

export interface PlanDay {
  dayNumber: number;
  date: string;
  stopIndex: number;
  theme: string;
  items: PlanItem[];
  weather?: { summary: string; minC: number; maxC: number; precipitationMm: number; source: Source } | null;
}

export interface IntercityLeg {
  fromLabel: string;
  toLabel: string;
  day: number;
  leg: Leg;
  /** Suggested way to travel; never a schedule. */
  suggestion: string;
  cost?: CostLine;
  links: { label: string; url: string }[];
}

export interface StayPlan {
  stopIndex: number;
  title: string;
  nights: number;
  place?: PlaceRef;
  cost?: CostLine;
  note?: string;
}

export interface PlanWarning {
  code: string;
  severity: 'info' | 'warn' | 'error';
  message: string;
  day?: number;
  itemId?: string;
}

export interface BudgetResult {
  currency: Currency;
  travellers: number;
  rooms: number;
  vehicles: number;
  byCategory: Record<CostCategory, number>;
  sourced: number;
  estimated: number;
  subtotal: number;
  contingencyRate: number;
  contingency: number;
  total: number;
  perPerson: number;
  perDay: number;
  budget: number;
  /** total − budget (positive means over). */
  difference: number;
  status: 'within' | 'over';
  savings: { label: string; amount: number }[];
}

export interface TripPlan {
  version: 1;
  title: string;
  summary: string;
  assumptions: string[];
  tips: string[];
  origin: PlaceInput;
  stops: (PlaceInput & { nights: number; firstDay: number; lastDay: number })[];
  days: PlanDay[];
  intercity: IntercityLeg[];
  stays: StayPlan[];
  /** Verified Travora travel agencies near or serving the destinations (shown, never scheduled). */
  agencies?: PlaceRef[];
  extras: CostLine[];
  budget: BudgetResult;
  /** Recomputed after every change (schedule, opening hours, budget, feasibility). */
  warnings: PlanWarning[];
  /** Fixed notes from generation: data that was unavailable, places left out and why. */
  notices: string[];
  generatedAt: string;
  model: string;
  attribution: string[];
}

export const HHMM_RE = HHMM;
