/**
 * Turns the model's answer into a TripPlan (pure, unit-tested).
 *
 * Trust rules applied here:
 * - A place exists only if its catalogue id exists; unknown ids are dropped and reported.
 * - Names, coordinates, hours and links come from the catalogue, not from the model.
 * - An "activity" without a catalogue place becomes an unverified free-time suggestion.
 * - URLs, e-mail addresses and phone numbers are removed from model text (it must not invent them).
 * - Each place is used once per trip.
 * - Costs from the model are labelled estimates; Travora room prices are labelled as listing prices.
 */
import { computeBudget, planCostLines } from './budget';
import type { CatalogPlace } from './catalog';
import { estimateLeg, haversineKm, MODE_LABEL } from './geo';
import type { ModelDay, ModelItem, ModelPlan } from './model-output';
import { parseOpeningHours } from './opening-hours';
import { scheduleDay } from './schedule';
import {
  type CostLine,
  type IntercityLeg,
  type PlaceRef,
  type PlanDay,
  type PlanItem,
  type PlanWarning,
  type StayPlan,
  type TripPlan,
  type TripRequest,
  tripLength,
  travellerCount,
} from './schema';
import { shortLabel, townLabel, type Skeleton } from './skeleton';

const URL_RE = /\b(?:https?:\/\/|www\.)\S+/gi;
const EMAIL_RE = /\b[\w.+-]+@[\w-]+\.[\w.]+\b/g;
const PHONE_RE = /(?:\+?\d[\d\s-]{8,}\d)/g;

export function cleanText(s: string, max = 300): string {
  return s.replace(URL_RE, '').replace(EMAIL_RE, '').replace(PHONE_RE, '').replace(/\s{2,}/g, ' ').trim().slice(0, max);
}

export function toPlaceRef(p: CatalogPlace): PlaceRef {
  const { catalogId, name, lat, lon, category, address, website, openingHours, wikipedia, source, travora } = p;
  return { catalogId, name, lat, lon, category, address, website, openingHours, wikipedia, source, travora };
}

let seq = 0;
export const newItemId = () => `i${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const CATEGORY_OF: Record<PlanItem['kind'], CostLine['category']> = {
  activity: 'activities',
  meal: 'food',
  checkin: 'other',
  free: 'other',
  rest: 'other',
  transfer: 'intercity',
};

function itemCost(mi: Pick<ModelItem, 'cost' | 'costBasis' | 'title'>, kind: PlanItem['kind']): CostLine | undefined {
  if (mi.cost === null || mi.cost <= 0) return undefined;
  return {
    category: CATEGORY_OF[kind],
    label: cleanText(mi.title, 120),
    amount: Math.round(mi.cost),
    basis: mi.costBasis ?? 'per_person',
    quantity: 1,
    source: 'estimate',
  };
}

export interface AssembleContext {
  req: TripRequest;
  skeleton: Skeleton;
  catalog: CatalogPlace[];
  /** INR → trip currency, or null when rates are unavailable. */
  inrRate: number | null;
}

/** Converts one model day. `used` tracks catalogue ids already placed elsewhere in the trip. */
export function assembleDay(md: ModelDay | undefined, day: Skeleton['days'][number], ctx: AssembleContext, used: Set<string>, notices: string[]): PlanItem[] {
  if (!md) {
    notices.push(`Day ${day.dayNumber} could not be planned automatically; it is left free.`);
    return [];
  }
  const byId = new Map(ctx.catalog.map((p) => [p.catalogId, p]));
  const stop = ctx.skeleton.stops[day.stopIndex];
  const items: PlanItem[] = [];
  for (const mi of [...md.items].sort((a, b) => a.start.localeCompare(b.start))) {
    let kind: PlanItem['kind'] = mi.kind;
    let place: PlaceRef | undefined;
    if (mi.ref) {
      const p = byId.get(mi.ref.toUpperCase());
      if (!p || p.kind === 'agency') {
        notices.push(`An unknown place (“${cleanText(mi.title, 60)}”) suggested for day ${day.dayNumber} was removed because it isn't in our data.`);
        continue;
      }
      if (used.has(p.catalogId)) continue; // no repeats across the trip
      if (haversineKm(stop, p) > 80) {
        notices.push(`“${p.name}” was removed from day ${day.dayNumber} because it is far from ${shortLabel(stop.label)}.`);
        continue;
      }
      used.add(p.catalogId);
      place = toPlaceRef(p);
    } else if (kind === 'activity') {
      kind = 'free'; // not a verified place: keep it as a suggestion
    }
    items.push({
      id: newItemId(),
      kind,
      title: place ? place.name : cleanText(mi.title, 120) || 'Free time',
      start: mi.start,
      durationMin: mi.durationMinutes,
      reason: cleanText(mi.reason),
      place,
      cost: itemCost(mi, kind),
      hoursCheck: place ? 'unknown' : 'n/a',
    });
  }
  return items;
}

function officialLinks(j: Skeleton['journeys'][number]): IntercityLeg['links'] {
  const osm = { label: 'Route on OpenStreetMap', url: `https://www.openstreetmap.org/directions?route=${j.from.lat}%2C${j.from.lon}%3B${j.to.lat}%2C${j.to.lon}` };
  const inIndia = (p: { lat: number; lon: number }) => p.lat > 6 && p.lat < 37.5 && p.lon > 68 && p.lon < 97.5;
  if (j.leg.mode === 'train' && inIndia(j.from) && inIndia(j.to)) return [{ label: 'Indian Railways (IRCTC)', url: 'https://www.irctc.co.in/' }, osm];
  if (j.leg.mode === 'flight') return [];
  return [osm];
}

function dedupeAgencies(catalog: CatalogPlace[]): PlaceRef[] {
  const seen = new Set<string>();
  return catalog
    .filter((p) => p.kind === 'agency' && p.travora && !seen.has(p.travora.username) && seen.add(p.travora.username))
    .slice(0, 6)
    .map(toPlaceRef);
}

/** Builds the full plan (before routing local legs). */
export function assemblePlan(model: ModelPlan, ctx: AssembleContext, meta: { model: string; notices: string[] }): TripPlan {
  const { req, skeleton } = ctx;
  const notices = [...meta.notices];
  const used = new Set<string>();
  const byDay = new Map(model.days.map((d) => [d.dayNumber, d]));
  const byId = new Map(ctx.catalog.map((p) => [p.catalogId, p]));

  const days: PlanDay[] = skeleton.days.map((d) => ({
    dayNumber: d.dayNumber,
    date: d.date,
    stopIndex: d.stopIndex,
    theme: cleanText(byDay.get(d.dayNumber)?.theme ?? '', 80),
    items: assembleDay(byDay.get(d.dayNumber), d, ctx, used, notices),
    weather: null,
  }));

  const intercity: IntercityLeg[] = skeleton.journeys.map((j, i) => {
    const m = model.intercity.find((x) => x.index === i);
    return {
      fromLabel: j.fromLabel,
      toLabel: j.toLabel,
      day: j.day,
      leg: j.leg,
      suggestion: cleanText(m?.suggestion ?? '', 200) || `${MODE_LABEL[j.leg.mode]} from ${j.fromLabel} to ${j.toLabel}. Check current schedules and fares with the operator.`,
      cost:
        m?.cost && m.cost > 0
          ? { category: 'intercity', label: `${MODE_LABEL[j.leg.mode]}: ${j.fromLabel} → ${j.toLabel}`, amount: Math.round(m.cost), basis: m.costBasis, quantity: 1, source: 'estimate' }
          : undefined,
      links: officialLinks(j),
    };
  });

  const stays: StayPlan[] = skeleton.stops
    .map((s, i): StayPlan | null => {
      if (s.nights === 0) return null;
      const m = model.stays.find((x) => x.stopIndex === i);
      const p = m?.ref ? byId.get(m.ref.toUpperCase()) : undefined;
      const place = p && (p.kind === 'stay') ? toPlaceRef(p) : undefined;
      let cost: CostLine | undefined;
      if (p?.travora && p.priceFrom && ctx.inrRate) {
        cost = {
          category: 'stay',
          label: `${p.name} (${s.nights} night${s.nights > 1 ? 's' : ''})`,
          amount: Math.round(p.priceFrom.amount * ctx.inrRate),
          basis: 'per_room_night',
          quantity: s.nights,
          source: 'travora',
          note: 'Lowest room price listed on Travora. Confirm the rate and availability with the hotel.',
        };
      } else if (m?.perRoomNight && m.perRoomNight > 0) {
        cost = {
          category: 'stay',
          label: `${place?.name ?? 'Stay'} in ${shortLabel(s.label)} (${s.nights} night${s.nights > 1 ? 's' : ''})`,
          amount: Math.round(m.perRoomNight),
          basis: 'per_room_night',
          quantity: s.nights,
          source: 'estimate',
        };
      }
      if (!m) notices.push(`No stay was suggested for ${shortLabel(s.label)}; add your own.`);
      return {
        stopIndex: i,
        title: place?.name ?? cleanText(m?.title ?? `Stay in ${shortLabel(s.label)}`, 120),
        nights: s.nights,
        place,
        cost,
        note: m ? cleanText(m.note, 200) : undefined,
      };
    })
    .filter((s): s is StayPlan => s !== null);

  const tripDays = tripLength(req);
  const extras: CostLine[] = [];
  if (model.localTransport.amountPerDay > 0) {
    extras.push({ category: 'local_transport', label: 'Local transport', amount: Math.round(model.localTransport.amountPerDay), basis: model.localTransport.basis, quantity: tripDays, source: 'estimate', note: 'Per day' });
  }
  // Meals the plan doesn't list as items (3 a day assumed), so food isn't counted twice.
  const listedMeals = days.reduce((a, d) => a + d.items.filter((i) => i.kind === 'meal' && i.cost).length, 0);
  const unlisted = Math.max(0, tripDays * 3 - listedMeals);
  if (unlisted > 0 && model.foodPerPersonPerDay > 0) {
    extras.push({ category: 'food', label: `Other meals and snacks (${unlisted})`, amount: Math.round(model.foodPerPersonPerDay / 3), basis: 'per_person', quantity: unlisted, source: 'estimate' });
  }

  const plan: TripPlan = {
    version: 1,
    title: cleanText(model.title, 80) || `Trip to ${skeleton.stops.map((s) => shortLabel(s.label)).join(', ')}`,
    summary: cleanText(model.summary, 600),
    assumptions: model.assumptions.map((a) => cleanText(a, 200)).filter(Boolean),
    tips: model.tips.map((t) => cleanText(t, 200)).filter(Boolean),
    origin: req.origin,
    stops: skeleton.stops,
    days,
    intercity,
    stays,
    agencies: dedupeAgencies(ctx.catalog),
    extras,
    budget: computeBudget([], { travellers: travellerCount(req), roomOccupancy: req.roomOccupancy, days: tripDays, budget: req.budget.amount, currency: req.budget.currency }),
    warnings: [],
    notices: [...new Set(notices)],
    generatedAt: new Date().toISOString(),
    model: meta.model,
    attribution: [],
  };
  return plan;
}

/** When journeys leave: first day, between stops, and the trip home on the last day. */
export const DEPART = { first: '07:00', between: '09:00', home: '17:00' } as const;

/** Adds the journeys to their days as timed "transfer" items (start of day, or end on the last day). */
export function withTransfers(plan: TripPlan): TripPlan {
  const days = plan.days.map((d) => {
    const items = d.items.filter((i) => i.kind !== 'transfer');
    const last = plan.days.length;
    for (const j of plan.intercity.filter((x) => x.day === d.dayNumber)) {
      const isReturn = d.dayNumber === last && j.toLabel === townLabel(plan.origin.label);
      const t: PlanItem = {
        id: `transfer-${d.dayNumber}-${j.toLabel}`,
        kind: 'transfer',
        title: `${MODE_LABEL[j.leg.mode]} to ${j.toLabel}`,
        start: isReturn ? DEPART.home : d.dayNumber === 1 ? DEPART.first : DEPART.between,
        durationMin: j.leg.durationMin,
        reason: j.suggestion,
        hoursCheck: 'n/a',
      };
      if (isReturn) items.push(t);
      else items.unshift(t);
    }
    return { ...d, items };
  });
  return { ...plan, days };
}

/** Schedules every day, recomputes the budget and the feasibility warnings. Pure. */
export function finalizePlan(plan: TripPlan, req: TripRequest): TripPlan {
  const warnings: PlanWarning[] = [];
  const hoursOf = (i: PlanItem) => parseOpeningHours(i.place?.openingHours);
  const days = plan.days.map((d) => {
    const r = scheduleDay(d, { hoursOf });
    warnings.push(...r.warnings);
    if (!r.items.some((i) => i.kind === 'activity') && d.items.length === 0) {
      warnings.push({ code: 'empty_day', severity: 'info', day: d.dayNumber, message: `Day ${d.dayNumber} has nothing planned yet.` });
    }
    return { ...d, items: r.items };
  });

  for (const j of plan.intercity) {
    if (j.leg.durationMin > 10 * 60 && j.leg.mode !== 'flight') {
      warnings.push({
        code: 'long_journey',
        severity: 'warn',
        day: j.day,
        message: `${j.fromLabel} → ${j.toLabel} takes about ${Math.round(j.leg.durationMin / 60)} hours. Consider an overnight train, a flight, or an extra travel day.`,
      });
    }
  }
  const journeyMin = plan.intercity.reduce((a, j) => a + j.leg.durationMin, 0);
  const awakeMin = plan.days.length * 14 * 60;
  if (journeyMin > awakeMin * 0.4) {
    // A concrete revision: enough extra days that journeys take at most ~40% of waking time,
    // and flying when it's switched off and the hops are long. Both are estimates.
    const extraDays = Math.max(1, Math.ceil(journeyMin / (14 * 60 * 0.4)) - plan.days.length);
    const longHops = plan.intercity.filter((j) => j.leg.mode !== 'flight' && j.leg.distanceKm > 900);
    const flyHours = longHops.reduce((a, j) => a + estimateLeg(j.leg.distanceKm / 1.35, 'flight').durationMin, 0) / 60;
    const options = [`add about ${extraDays} more day${extraDays > 1 ? 's' : ''} for travel`];
    if (!req.allowFlights && longHops.length) options.push(`allow flights (about ${Math.round(flyHours)} hours door to door for the long hops instead of ${Math.round(longHops.reduce((a, j) => a + j.leg.durationMin, 0) / 60)})`);
    if (plan.stops.length > 1) options.push('drop a destination');
    warnings.push({
      code: 'too_much_travel',
      severity: 'warn',
      message: `This trip doesn't fit its dates: about ${Math.round(journeyMin / 60)} hours go on journeys between places. To make it work, ${options.join(', or ')}.`,
    });
  }

  const stayless = plan.stays.filter((s) => !s.cost && s.nights > 0);
  for (const s of stayless) {
    warnings.push({ code: 'stay_cost_missing', severity: 'info', message: `No price yet for your stay in ${shortLabel(plan.stops[s.stopIndex].label)}; the total leaves it out.` });
  }

  const next = { ...plan, days };
  const budget = computeBudget(planCostLines(next), {
    travellers: travellerCount(req),
    roomOccupancy: req.roomOccupancy,
    days: plan.days.length,
    budget: req.budget.amount,
    currency: req.budget.currency,
  });
  if (budget.status === 'over') {
    warnings.push({
      code: 'over_budget',
      severity: 'warn',
      message: `The estimated total is above your budget. See the ways to save below; the estimate has not been lowered to fit.`,
    });
  }
  if (budget.estimated > 0) {
    warnings.push({ code: 'estimates', severity: 'info', message: 'Most prices are estimates. Confirm fares, tickets and room rates before you book.' });
  }
  return { ...next, budget, warnings };
}
