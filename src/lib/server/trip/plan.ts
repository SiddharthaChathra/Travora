import 'server-only';
import { assembleDay, finalizePlan, withTransfers, assemblePlan, type AssembleContext } from '@/lib/trip/assemble';
import type { CatalogPlace } from '@/lib/trip/catalog';
import { haversineKm, localMode } from '@/lib/trip/geo';
import { modelDay, modelDayJsonSchema, modelPlan, modelPlanJsonSchema, type ModelPlan } from '@/lib/trip/model-output';
import type { PlanDay, TripPlan, TripRequest } from '@/lib/trip/schema';
import { buildSkeleton, type Skeleton } from '@/lib/trip/skeleton';
import { AiUnavailable, generateJson } from '../ai';
import { ApiError } from '../http';
import { dayPrompt, planPrompt, PLANNER_SYSTEM, type PromptContext } from './compose';
import { inrRate } from './providers/rates';
import { legFor, routeLegs } from './providers/routing';
import { forecast } from './providers/weather';
import { retrieve } from './retrieve';
import { getPrefs } from '../settings';
import { PLAN_LANGUAGES } from '@/lib/settings-prefs';

/** The language the traveller chose in Settings → Language, as a name the model understands. */
async function planLanguage(userId: string): Promise<string> {
  try {
    return PLAN_LANGUAGES[(await getPrefs(userId)).planLanguage].split(' (')[0];
  } catch {
    return 'English'; // a settings lookup failing shouldn't stop a trip being planned
  }
}

/**
 * The trip-planning pipeline (docs/TRIP_PLANNER.md §2):
 * validate → frame (skeleton) → retrieve places, weather, journey routes, rates → compose with
 * the model (catalogue ids only) → validate and repair once → assemble → route each day →
 * schedule against opening hours → deterministic budget.
 */

/** Per model attempt; a model that's overloaded sometimes hangs instead of answering 503. */
const PLAN_TIMEOUT_MS = 40_000;
/** All AI work for one plan (attempts, fallbacks and the one repair) must finish within this. */
const AI_BUDGET_MS = 80_000;
/**
 * Flash-Lite first: on 2026-11-17 the Flash models often answered "high demand" (503) or hung for
 * up to 2 minutes, while Flash-Lite returned valid plans in 3–20 s. Override with TRIP_PLANNER_MODELS.
 */
const PLANNER_MODELS = (process.env.TRIP_PLANNER_MODELS ?? 'gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-3.6-flash')
  .split(',')
  .map((m) => m.trim())
  .filter(Boolean);

function log(event: string, data: Record<string, unknown>) {
  // Request tracking without personal data or secrets.
  console.info(`[trip] ${event}`, JSON.stringify(data));
}

/** Where the traveller starts each day: their stay if we know it, else the stop's centre. */
function dayStart(plan: TripPlan, day: PlanDay) {
  const stay = plan.stays.find((s) => s.stopIndex === day.stopIndex)?.place;
  return stay ?? plan.stops[day.stopIndex];
}

/** Computes the travel leg before each located item of one day (one routing request per day). */
export async function routeDay(plan: TripPlan, dayIndex: number, req: TripRequest): Promise<PlanDay> {
  const day = plan.days[dayIndex];
  let cur: { lat: number; lon: number } = dayStart(plan, day);
  const points = [cur];
  const located: number[] = []; // item index for each leg
  day.items.forEach((item, idx) => {
    if (item.kind === 'transfer') {
      const j = plan.intercity.find((x) => x.day === day.dayNumber && item.title.endsWith(x.toLabel));
      // After arriving, you're at the stop; the trip home ends the day.
      if (j && idx === 0) {
        cur = plan.stops[day.stopIndex];
        points.length = 0;
        points.push(cur);
      }
      return;
    }
    if (!item.place) return;
    points.push(item.place);
    located.push(idx);
    cur = item.place;
  });
  const road = located.length ? await routeLegs(points, 'car') : [];
  const items = day.items.map((i) => ({ ...i, travelFromPrev: undefined as PlanDay['items'][number]['travelFromPrev'] }));
  located.forEach((itemIdx, k) => {
    const a = points[k];
    const b = points[k + 1];
    const straight = haversineKm(a, b);
    if (straight < 0.05) return;
    items[itemIdx].travelFromPrev = legFor(localMode(straight, req.travelMode, req.stepFree), a, b, road?.[k] ?? null);
  });
  return { ...day, items };
}

async function routeAllDays(plan: TripPlan, req: TripRequest): Promise<TripPlan> {
  const days: PlanDay[] = [];
  // Sequential on purpose: the public routing server allows one request per second.
  for (let i = 0; i < plan.days.length; i++) days.push(await routeDay(plan, i, req));
  return { ...plan, days };
}

/** Upgrades the skeleton's estimated journeys with real road routes where they exist. */
async function routeJourneys(sk: Skeleton): Promise<Skeleton> {
  const journeys = [];
  for (const j of sk.journeys) {
    if (j.leg.mode === 'flight') {
      journeys.push(j);
      continue;
    }
    const road = await routeLegs([j.from, j.to], 'car');
    journeys.push({ ...j, leg: legFor(j.leg.mode, j.from, j.to, road?.[0] ?? null) });
  }
  return { ...sk, journeys };
}

function attribution(plan: TripPlan): string[] {
  const providers = new Set<string>();
  const add = (p?: string) => p && providers.add(p);
  for (const d of plan.days) {
    for (const i of d.items) {
      add(i.place?.source.provider);
      add(i.travelFromPrev?.source);
      if (i.place?.openingHours && i.place.source.provider === 'wikipedia') add('openstreetmap');
    }
    if (d.weather) add('met_norway');
  }
  for (const s of plan.stays) add(s.place?.source.provider);
  for (const j of plan.intercity) add(j.leg.source);
  const out: string[] = [];
  if (providers.has('openstreetmap')) out.push('Places and opening hours © OpenStreetMap contributors (ODbL)');
  if (providers.has('wikipedia')) out.push('Place descriptions from Wikipedia and Wikidata');
  if (providers.has('osrm')) out.push('Road routes by OSRM on OpenStreetMap data (FOSSGIS)');
  if (providers.has('geoapify')) out.push('Powered by Geoapify');
  if (providers.has('met_norway')) out.push('Weather forecast from MET Norway (CC BY 4.0)');
  if (plan.stays.some((s) => s.cost?.source === 'travora')) out.push('Rates By Exchange Rate API');
  out.push(`Itinerary drafted with Google Gemini (${plan.model}) and checked by Travora`);
  return out;
}

/** Problems that justify one more attempt (anything else is fixed or reported by assembly). */
export function planProblems(m: ModelPlan, sk: Skeleton, catalog: CatalogPlace[]): string[] {
  const problems: string[] = [];
  const nums = new Set(m.days.map((d) => d.dayNumber));
  const missingDays = sk.days.filter((d) => !nums.has(d.dayNumber)).map((d) => d.dayNumber);
  if (missingDays.length) problems.push(`Days missing: ${missingDays.join(', ')}. Return every day from 1 to ${sk.days.length}.`);
  const ids = new Set(catalog.map((p) => p.catalogId));
  const refs = m.days.flatMap((d) => d.items.map((i) => i.ref).filter((r): r is string => !!r));
  const unknown = refs.filter((r) => !ids.has(r.toUpperCase()));
  if (refs.length && unknown.length / refs.length > 0.2) problems.push(`These ids are not in the catalogue: ${[...new Set(unknown)].slice(0, 10).join(', ')}. Use only catalogue ids.`);
  if (m.days.some((d) => d.items.length === 0) && sk.days.length > 1) problems.push('Some days have no items.');
  return problems;
}

export interface Generated {
  plan: TripPlan;
  catalog: CatalogPlace[];
}

export async function generatePlan(userId: string, req: TripRequest, requestId: string): Promise<Generated> {
  const t0 = Date.now();
  const base = buildSkeleton(req);

  const timed = async <T,>(name: string, p: Promise<T>) => {
    const s = Date.now();
    try {
      return await p;
    } finally {
      timings[name] = Date.now() - s;
    }
  };
  const timings: Record<string, number> = {};
  const [retrieval, skeleton, weather, rate] = await Promise.all([
    timed('retrieve', retrieve(req)),
    timed('journeys', routeJourneys(base)),
    timed('weather', Promise.all(req.stops.map((s) => forecast(s.lat, s.lon)))),
    timed('rates', inrRate(req.budget.currency)),
  ]);
  log('retrieved', { requestId, ms: Date.now() - t0, timings, places: retrieval.catalog.length, notices: retrieval.notices.length });

  const usable = retrieval.catalog.filter((p) => p.kind === 'attraction' || p.kind === 'food').length;
  if (usable < 3) {
    throw new ApiError(
      503,
      'PLACES_UNAVAILABLE',
      'We couldn’t load enough place information for this destination right now, so we won’t guess. Please try again in a few minutes, or choose a nearby larger town.',
    );
  }

  const daysWithWeather = skeleton.days.map((d) => ({ ...d, weather: weather[d.stopIndex][d.date] ?? null }));
  const ctx: PromptContext = { req, days: daysWithWeather, journeys: skeleton.journeys, catalog: retrieval.catalog, missing: retrieval.missing, language: await planLanguage(userId) };

  let modelName = '';
  const aiDeadline = Date.now() + AI_BUDGET_MS;
  const ask = (extra = '') =>
    generateJson({
      userId,
      system: PLANNER_SYSTEM,
      input: planPrompt(ctx) + extra,
      jsonSchema: modelPlanJsonSchema,
      schema: modelPlan,
      maxOutputTokens: 4000 + skeleton.days.length * 1200,
      timeoutMs: PLAN_TIMEOUT_MS,
      deadline: aiDeadline,
      models: PLANNER_MODELS,
      onModel: (m) => (modelName = m),
    });

  const tAi = Date.now();
  let model = await ask();
  timings.ai = Date.now() - tAi;
  let problems = planProblems(model, skeleton, retrieval.catalog);
  if (problems.length) {
    // One bounded repair attempt; after that we keep what's usable and report the rest.
    log('repair', { requestId, problems: problems.length });
    try {
      const second = await ask(`\n\nYOUR PREVIOUS ANSWER HAD PROBLEMS. Fix them:\n- ${problems.join('\n- ')}`);
      const p2 = planProblems(second, skeleton, retrieval.catalog);
      if (p2.length <= problems.length) {
        model = second;
        problems = p2;
      }
    } catch (e) {
      if (!(e instanceof AiUnavailable)) throw e;
    }
  }

  const actx: AssembleContext = { req, skeleton, catalog: retrieval.catalog, inrRate: rate };
  let plan = assemblePlan(model, actx, { model: modelName, notices: [...retrieval.notices, ...retrieval.missing.map((m) => `“${m}” wasn't found near your destinations, so it isn't in the plan.`)] });
  if (rate === null && retrieval.catalog.some((p) => p.travora && p.priceFrom)) {
    plan.notices.push('Exchange rates were unavailable, so Travora listing prices are shown in their listings only.');
  }
  plan.days = plan.days.map((d) => ({ ...d, weather: weather[d.stopIndex][d.date] ?? null }));
  plan = withTransfers(plan);
  const tRoute = Date.now();
  plan = await routeAllDays(plan, req);
  timings.routeDays = Date.now() - tRoute;
  plan = finalizePlan(plan, req);
  plan.attribution = attribution(plan);
  log('generated', { requestId, ms: Date.now() - t0, timings, model: modelName, days: plan.days.length, warnings: plan.warnings.length, repairs: problems.length });
  return { plan, catalog: retrieval.catalog };
}

/** Re-plans one day. Other days are untouched; the day's edited items are kept when asked. */
export async function regenerateDay(
  userId: string,
  req: TripRequest,
  plan: TripPlan,
  catalog: CatalogPlace[],
  dayNumber: number,
  opts: { instruction: string; keepEdited: boolean },
): Promise<TripPlan> {
  const idx = plan.days.findIndex((d) => d.dayNumber === dayNumber);
  if (idx < 0) throw new ApiError(404, 'NOT_FOUND', 'That day is not in this trip.');
  const skeleton = buildSkeleton(req);
  const day = plan.days[idx];
  const kept = opts.keepEdited ? day.items.filter((i) => i.edited && i.kind !== 'transfer') : [];
  const usedElsewhere = plan.days.filter((d) => d.dayNumber !== dayNumber).flatMap((d) => d.items.map((i) => i.place?.catalogId).filter((x): x is string => !!x));

  const ctx: PromptContext = {
    req,
    days: [{ dayNumber, date: day.date, stopIndex: day.stopIndex, weather: day.weather }],
    journeys: plan.intercity.filter((j) => j.day === dayNumber).map((j) => ({ fromLabel: j.fromLabel, toLabel: j.toLabel, day: j.day, leg: j.leg })),
    catalog: catalog.filter((p) => p.stopIndex === day.stopIndex && !usedElsewhere.includes(p.catalogId)),
    missing: [],
    language: await planLanguage(userId),
  };
  const keptNote = kept.length ? `\nKeep these items the traveller added (don't repeat them): ${kept.map((k) => `${k.start} ${k.title}`).join('; ')}.` : '';
  const md = await generateJson({
    userId,
    system: PLANNER_SYSTEM,
    input: dayPrompt(ctx, dayNumber, usedElsewhere, opts.instruction) + keptNote,
    jsonSchema: modelDayJsonSchema,
    schema: modelDay,
    maxOutputTokens: 3000,
    timeoutMs: 40_000,
    deadline: Date.now() + 60_000,
    models: PLANNER_MODELS,
  });

  const used = new Set([...usedElsewhere, ...kept.map((k) => k.place?.catalogId).filter((x): x is string => !!x)]);
  const notices: string[] = [];
  const fresh = assembleDay({ ...md, dayNumber }, { dayNumber, date: day.date, stopIndex: day.stopIndex }, { req, skeleton, catalog, inrRate: null }, used, notices);
  const items = [...kept, ...fresh].sort((a, b) => a.start.localeCompare(b.start));

  let next: TripPlan = { ...plan, days: plan.days.map((d, i) => (i === idx ? { ...d, theme: md.theme.slice(0, 80) || d.theme, items } : d)) };
  next = withTransfers(next);
  next.days[idx] = await routeDay(next, idx, req);
  next = finalizePlan(next, req);
  next.notices = [...new Set([...plan.notices, ...notices])];
  next.attribution = attribution(next);
  return next;
}
