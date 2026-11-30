/**
 * Traveller edits to a saved plan (pure). The server applies one, re-routes the day,
 * re-schedules and re-budgets (finalizePlan), all before saving.
 */
import { z } from 'zod';
import { newItemId, toPlaceRef } from './assemble';
import type { CatalogPlace } from './catalog';
import { hhmmToMin, minToHhmm } from './opening-hours';
import { COST_BASES, HHMM_RE, type CostLine, type PlanItem, type TripPlan } from './schema';

const itemId = z.string().min(1).max(80);
const day = z.number().int().min(1).max(14);
const costInput = z
  .object({ amount: z.number().finite().min(0).max(10_000_000), basis: z.enum(COST_BASES) })
  .nullable();

export const editOp = z.discriminatedUnion('op', [
  z.object({ op: z.literal('move'), day, itemId, toIndex: z.number().int().min(0).max(30) }),
  z.object({ op: z.literal('moveDay'), day, itemId, toDay: day }),
  z.object({ op: z.literal('remove'), day, itemId }),
  z.object({ op: z.literal('replace'), day, itemId, catalogId: z.string().regex(/^[AFSG]\d{1,3}$/) }),
  z.object({ op: z.literal('addPlace'), day, catalogId: z.string().regex(/^[AFSG]\d{1,3}$/), durationMin: z.number().int().min(10).max(600).default(90) }),
  z.object({
    op: z.literal('addCustom'),
    day,
    title: z.string().trim().min(1).max(120),
    start: z.string().regex(HHMM_RE),
    durationMin: z.number().int().min(10).max(600),
    cost: costInput.default(null),
  }),
  z.object({ op: z.literal('update'), day, itemId, start: z.string().regex(HHMM_RE).optional(), durationMin: z.number().int().min(10).max(600).optional(), cost: costInput.optional() }),
]);
export type EditOp = z.infer<typeof editOp>;

export class EditError extends Error {}

const CATEGORY: Record<PlanItem['kind'], CostLine['category']> = { activity: 'activities', meal: 'food', checkin: 'other', free: 'other', rest: 'other', transfer: 'intercity' };

function userCost(item: Pick<PlanItem, 'kind' | 'title'>, c: { amount: number; basis: CostLine['basis'] } | null): CostLine | undefined {
  if (!c || c.amount <= 0) return undefined;
  return { category: CATEGORY[item.kind], label: item.title, amount: Math.round(c.amount), basis: c.basis, quantity: 1, source: 'user' };
}

const endOf = (i: PlanItem) => hhmmToMin(i.start) + i.durationMin;

/** Start for an item placed at `index`: right after the previous item (the scheduler adds travel). */
function startAt(items: PlanItem[], index: number, fallback = '10:00'): string {
  const prev = items[index - 1];
  return prev ? minToHhmm(Math.min(endOf(prev), 23 * 60)) : items[index]?.start ?? fallback;
}

/** Returns the edited plan and the day numbers that need re-routing. */
export function applyEdit(plan: TripPlan, catalog: CatalogPlace[], op: EditOp): { plan: TripPlan; touched: number[] } {
  const days = plan.days.map((d) => ({ ...d, items: [...d.items] }));
  const d = days.find((x) => x.dayNumber === op.day);
  if (!d) throw new EditError('That day is not in this trip.');
  const find = (id: string) => {
    const i = d.items.findIndex((x) => x.id === id);
    if (i < 0) throw new EditError('That item is no longer in this day. Refresh and try again.');
    if (d.items[i].kind === 'transfer') throw new EditError('Journeys between destinations can’t be edited here; change your trip details instead.');
    return i;
  };
  const place = (id: string) => {
    const p = catalog.find((x) => x.catalogId === id);
    if (!p) throw new EditError('That place is not available for this trip.');
    if (p.kind === 'agency') throw new EditError('Travel agencies can’t be added as a stop.');
    return p;
  };
  const usedIds = () => new Set(days.flatMap((x) => x.items.map((i) => i.place?.catalogId).filter(Boolean)));
  const touched = [op.day];

  switch (op.op) {
    case 'move': {
      const from = find(op.itemId);
      const [item] = d.items.splice(from, 1);
      const to = Math.min(op.toIndex, d.items.length);
      d.items.splice(to, 0, { ...item, start: startAt(d.items, to, item.start), edited: true });
      break;
    }
    case 'moveDay': {
      const target = days.find((x) => x.dayNumber === op.toDay);
      if (!target) throw new EditError('That day is not in this trip.');
      const [item] = d.items.splice(find(op.itemId), 1);
      target.items.push({ ...item, start: startAt(target.items, target.items.length, item.start), edited: true });
      touched.push(op.toDay);
      break;
    }
    case 'remove':
      d.items.splice(find(op.itemId), 1);
      break;
    case 'replace': {
      const i = find(op.itemId);
      const p = place(op.catalogId);
      if (usedIds().has(p.catalogId) && d.items[i].place?.catalogId !== p.catalogId) throw new EditError(`${p.name} is already in your trip.`);
      const old = d.items[i];
      const kind: PlanItem['kind'] = p.kind === 'food' ? 'meal' : p.kind === 'stay' ? 'checkin' : 'activity';
      // The old item's cost estimate belonged to the old place, so it's dropped (the traveller can add one).
      d.items[i] = { id: newItemId(), kind, title: p.name, start: old.start, durationMin: old.durationMin, reason: 'Added by you.', place: toPlaceRef(p), hoursCheck: 'unknown', edited: true };
      break;
    }
    case 'addPlace': {
      const p = place(op.catalogId);
      if (usedIds().has(p.catalogId)) throw new EditError(`${p.name} is already in your trip.`);
      const kind: PlanItem['kind'] = p.kind === 'food' ? 'meal' : p.kind === 'stay' ? 'checkin' : 'activity';
      // Before the trip home on the last day, otherwise at the end.
      const at = d.items.length && d.items[d.items.length - 1].kind === 'transfer' && d.items.length > 1 ? d.items.length - 1 : d.items.length;
      d.items.splice(at, 0, { id: newItemId(), kind, title: p.name, start: startAt(d.items, at), durationMin: op.durationMin, reason: 'Added by you.', place: toPlaceRef(p), hoursCheck: 'unknown', edited: true });
      break;
    }
    case 'addCustom': {
      const item: PlanItem = { id: newItemId(), kind: 'free', title: op.title, start: op.start, durationMin: op.durationMin, reason: 'Added by you.', hoursCheck: 'n/a', edited: true };
      item.cost = userCost(item, op.cost);
      const at = d.items.findIndex((x) => x.start > op.start);
      d.items.splice(at < 0 ? d.items.length : at, 0, item);
      break;
    }
    case 'update': {
      const i = find(op.itemId);
      const it = { ...d.items[i], edited: true };
      if (op.start) it.start = op.start;
      if (op.durationMin) it.durationMin = op.durationMin;
      if (op.cost !== undefined) it.cost = userCost(it, op.cost);
      d.items.splice(i, 1);
      // Keep the day in time order after a time change.
      const at = op.start ? d.items.findIndex((x) => x.start > it.start && x.kind !== 'transfer') : i;
      d.items.splice(at < 0 ? d.items.length : at, 0, it);
      break;
    }
  }
  return { plan: { ...plan, days }, touched };
}
