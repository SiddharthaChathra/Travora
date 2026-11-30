/**
 * Deterministic trip budget (never computed by the model).
 *
 * Every cost is a CostLine with a basis:
 *   per_person      × travellers × quantity   (entry tickets, meals, train seats)
 *   per_group       × 1          × quantity   (a guide for the whole group, parking)
 *   per_room_night  × rooms      × quantity   (quantity = nights)
 *   per_vehicle     × vehicles   × quantity   (a taxi or a rental car; 4 travellers per vehicle)
 * Children are counted as full travellers (a stated assumption: many attractions charge less).
 */
import {
  COST_CATEGORIES,
  type BudgetResult,
  type CostCategory,
  type CostLine,
  type Currency,
  type TripPlan,
} from './schema';

export const DEFAULT_CONTINGENCY = 0.1;
export const SEATS_PER_VEHICLE = 4;

export interface BudgetContext {
  travellers: number;
  roomOccupancy: number;
  days: number;
  budget: number;
  currency: Currency;
  contingencyRate?: number;
}

export const roomsFor = (travellers: number, occupancy: number) => Math.max(1, Math.ceil(travellers / Math.max(1, occupancy)));
export const vehiclesFor = (travellers: number) => Math.max(1, Math.ceil(travellers / SEATS_PER_VEHICLE));

const round = (n: number) => Math.round(n);

export function lineTotal(line: CostLine, ctx: { travellers: number; rooms: number; vehicles: number }): number {
  if (!Number.isFinite(line.amount) || line.amount < 0 || !Number.isFinite(line.quantity) || line.quantity < 0) return 0;
  const units =
    line.basis === 'per_person' ? ctx.travellers : line.basis === 'per_room_night' ? ctx.rooms : line.basis === 'per_vehicle' ? ctx.vehicles : 1;
  return line.amount * units * line.quantity;
}

/** Every cost line in a plan, in display order. */
export function planCostLines(plan: Pick<TripPlan, 'days' | 'stays' | 'intercity' | 'extras'>): CostLine[] {
  return [
    ...plan.stays.flatMap((s) => (s.cost ? [s.cost] : [])),
    ...plan.intercity.flatMap((l) => (l.cost ? [l.cost] : [])),
    ...plan.days.flatMap((d) => d.items.flatMap((i) => (i.cost ? [i.cost] : []))),
    ...plan.extras,
  ];
}

export function computeBudget(lines: CostLine[], ctx: BudgetContext): BudgetResult {
  const travellers = Math.max(1, ctx.travellers);
  const rooms = roomsFor(travellers, ctx.roomOccupancy);
  const vehicles = vehiclesFor(travellers);
  const units = { travellers, rooms, vehicles };

  const byCategory = Object.fromEntries(COST_CATEGORIES.map((c) => [c, 0])) as Record<CostCategory, number>;
  let sourced = 0;
  let estimated = 0;
  for (const line of lines) {
    const t = lineTotal(line, units);
    byCategory[line.category] += t;
    if (line.source === 'estimate') estimated += t;
    else sourced += t;
  }
  for (const c of COST_CATEGORIES) byCategory[c] = round(byCategory[c]);

  const subtotal = round(sourced + estimated);
  const contingencyRate = ctx.contingencyRate ?? DEFAULT_CONTINGENCY;
  const contingency = round(subtotal * contingencyRate);
  const total = subtotal + contingency;
  const difference = total - round(ctx.budget);

  return {
    currency: ctx.currency,
    travellers,
    rooms,
    vehicles,
    byCategory,
    sourced: round(sourced),
    estimated: round(estimated),
    subtotal,
    contingencyRate,
    contingency,
    total,
    perPerson: round(total / travellers),
    perDay: round(total / Math.max(1, ctx.days)),
    budget: round(ctx.budget),
    difference,
    status: difference > 0 ? 'over' : 'within',
    savings: difference > 0 ? savingsIdeas(lines, units, ctx, contingencyRate) : [],
  };
}

/**
 * Concrete ways to cut cost, each computed from the plan's own lines (nothing invented).
 * Sorted by size, largest first.
 */
export function savingsIdeas(
  lines: CostLine[],
  units: { travellers: number; rooms: number; vehicles: number },
  ctx: Pick<BudgetContext, 'days'>,
  contingencyRate: number,
): { label: string; amount: number }[] {
  const withBuffer = (n: number) => round(n * (1 + contingencyRate));
  const sum = (pred: (l: CostLine) => boolean) => lines.filter(pred).reduce((a, l) => a + lineTotal(l, units), 0);
  const ideas: { label: string; amount: number }[] = [];

  const paid = sum((l) => l.category === 'activities');
  if (paid > 0) ideas.push({ label: 'Skip the paid activities and keep the free ones', amount: withBuffer(paid) });

  const stay = sum((l) => l.category === 'stay');
  const nights = lines.filter((l) => l.category === 'stay').reduce((a, l) => a + l.quantity, 0);
  if (stay > 0) ideas.push({ label: 'Choose a stay that costs a third less per night', amount: withBuffer(stay / 3) });

  const perDayVariable = sum((l) => l.category === 'food' || l.category === 'local_transport' || l.category === 'activities') / Math.max(1, ctx.days);
  if (nights > 1) {
    const perNight = stay / nights;
    ideas.push({ label: 'Shorten the trip by one night', amount: withBuffer(perNight + perDayVariable) });
  }

  const taxi = sum((l) => l.category === 'local_transport' && l.basis === 'per_vehicle');
  if (taxi > 0) ideas.push({ label: 'Use buses, metro or shared rides instead of a private vehicle (saves part of this)', amount: withBuffer(taxi / 2) });

  const flights = sum((l) => l.category === 'intercity' && /flight/i.test(l.label));
  if (flights > 0) ideas.push({ label: 'Take the train or a bus instead of flying (saves part of this)', amount: withBuffer(flights / 2) });

  return ideas.filter((i) => i.amount > 0).sort((a, b) => b.amount - a.amount);
}

/** Recomputes the plan's budget in place from its lines (used after every edit). */
export function rebudget(plan: TripPlan, ctx: Omit<BudgetContext, 'currency' | 'budget'>): TripPlan {
  return { ...plan, budget: computeBudget(planCostLines(plan), { ...ctx, currency: plan.budget.currency, budget: plan.budget.budget }) };
}

export function formatMoney(amount: number, currency: Currency): string {
  try {
    return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en', { style: 'currency', currency, maximumFractionDigits: 0 }).format(amount);
  } catch {
    return `${currency} ${Math.round(amount)}`;
  }
}

export const BASIS_LABEL: Record<CostLine['basis'], string> = {
  per_person: 'per person',
  per_group: 'for the group',
  per_room_night: 'per room per night',
  per_vehicle: 'per vehicle',
};
