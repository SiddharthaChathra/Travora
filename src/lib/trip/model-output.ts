/**
 * The only shape the model's itinerary answer may take (pure, shared with tests).
 * It chooses places only by catalogue id and supplies times, reasons and cost *estimates*;
 * names, locations, hours, links and totals are filled in by our code.
 */
import { z } from 'zod';
import { COST_BASES, HHMM_RE } from './schema';

const text = (max: number) => z.string().trim().max(max);
const basis = z.enum(COST_BASES);
export const MODEL_ITEM_KINDS = ['activity', 'meal', 'checkin', 'free', 'rest'] as const;

export const modelItem = z.object({
  kind: z.enum(MODEL_ITEM_KINDS),
  ref: z.string().trim().max(8).nullable(),
  title: text(120).min(1),
  start: z.string().regex(HHMM_RE),
  durationMinutes: z.number().int().min(10).max(600),
  reason: text(300),
  cost: z.number().finite().min(0).max(10_000_000).nullable(),
  costBasis: basis.nullable(),
});
export type ModelItem = z.infer<typeof modelItem>;

export const modelDay = z.object({
  dayNumber: z.number().int().min(1).max(14),
  theme: text(80),
  items: z.array(modelItem).max(12),
});
export type ModelDay = z.infer<typeof modelDay>;

export const modelPlan = z.object({
  title: text(80).min(1),
  summary: text(600),
  assumptions: z.array(text(200)).max(8),
  tips: z.array(text(200)).max(6),
  stays: z
    .array(z.object({ stopIndex: z.number().int().min(0).max(2), ref: z.string().trim().max(8).nullable(), title: text(120).min(1), perRoomNight: z.number().finite().min(0).max(10_000_000).nullable(), note: text(200) }))
    .max(3),
  intercity: z.array(z.object({ index: z.number().int().min(0).max(4), suggestion: text(200), cost: z.number().finite().min(0).max(10_000_000).nullable(), costBasis: basis })).max(5),
  localTransport: z.object({ amountPerDay: z.number().finite().min(0).max(10_000_000), basis }),
  foodPerPersonPerDay: z.number().finite().min(0).max(10_000_000),
  days: z.array(modelDay).min(1).max(14),
});
export type ModelPlan = z.infer<typeof modelPlan>;

const nullable = (t: string) => ({ type: [t, 'null'] });
const itemJson = {
  type: 'object',
  properties: {
    kind: { type: 'string', enum: MODEL_ITEM_KINDS },
    ref: { ...nullable('string'), description: 'Catalogue id such as A3, F2, S1 for a real place; null for free time, rest, or a generic meal.' },
    title: { type: 'string', description: 'Short title. For a catalogue place, use its name.' },
    start: { type: 'string', description: 'Local start time HH:MM (24 h).' },
    durationMinutes: { type: 'integer' },
    reason: { type: 'string', description: 'One sentence: why this fits the traveller. No prices, phone numbers or links.' },
    cost: { ...nullable('number'), description: 'Your estimate in the trip currency, or null if free / unknown.' },
    costBasis: { ...nullable('string'), description: `One of ${COST_BASES.join(', ')}; null when cost is null.` },
  },
  required: ['kind', 'ref', 'title', 'start', 'durationMinutes', 'reason', 'cost', 'costBasis'],
};
const dayJson = {
  type: 'object',
  properties: { dayNumber: { type: 'integer' }, theme: { type: 'string' }, items: { type: 'array', items: itemJson } },
  required: ['dayNumber', 'theme', 'items'],
};
export const modelPlanJsonSchema = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'Trip title under 60 characters.' },
    summary: { type: 'string', description: '2–3 sentences.' },
    assumptions: { type: 'array', items: { type: 'string' }, description: 'Assumptions you made (e.g. room sharing, meal style).' },
    tips: { type: 'array', items: { type: 'string' }, description: 'Practical tips; no invented facts.' },
    stays: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          stopIndex: { type: 'integer' },
          ref: { ...nullable('string'), description: 'S… or a Travora stay id, or null for a generic suggestion.' },
          title: { type: 'string' },
          perRoomNight: { ...nullable('number'), description: 'Estimated price per room per night in the trip currency.' },
          note: { type: 'string' },
        },
        required: ['stopIndex', 'ref', 'title', 'perRoomNight', 'note'],
      },
    },
    intercity: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          index: { type: 'integer', description: 'Index of the journey in the JOURNEYS list.' },
          suggestion: { type: 'string', description: 'How to make this journey. Never invent schedules, train numbers or flight times.' },
          cost: { ...nullable('number'), description: 'Estimated fare or fuel+tolls in the trip currency.' },
          costBasis: { type: 'string', enum: COST_BASES },
        },
        required: ['index', 'suggestion', 'cost', 'costBasis'],
      },
    },
    localTransport: {
      type: 'object',
      properties: { amountPerDay: { type: 'number' }, basis: { type: 'string', enum: COST_BASES } },
      required: ['amountPerDay', 'basis'],
    },
    foodPerPersonPerDay: { type: 'number', description: 'Estimated food spend per person per day for meals not listed as items.' },
    days: { type: 'array', items: dayJson },
  },
  required: ['title', 'summary', 'assumptions', 'tips', 'stays', 'intercity', 'localTransport', 'foodPerPersonPerDay', 'days'],
};

export const modelDayJsonSchema = dayJson;

