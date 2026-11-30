import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { allocateNights, tripRequestBase, tripRequestRules, type CostLine, type PlanDay, type PlanItem } from '@/lib/trip/schema';
import { computeBudget, lineTotal, roomsFor, vehiclesFor } from '@/lib/trip/budget';
import { checkHours, fromBusinessHours, nextFit, parseOpeningHours, toOsmText } from '@/lib/trip/opening-hours';
import { scheduleDay } from '@/lib/trip/schedule';
import { estimateLeg, haversineKm, intercityMode, localMode } from '@/lib/trip/geo';

const schema = tripRequestBase.superRefine(tripRequestRules(() => '2026-11-17'));
const base = {
  origin: { label: 'Bengaluru, Karnataka, India', lat: 12.97, lon: 77.59 },
  stops: [{ label: 'Mysuru, Karnataka, India', lat: 12.3, lon: 76.65 }],
  startDate: '2026-12-10',
  endDate: '2026-12-12',
  adults: 2,
  children: 0,
  budget: { amount: 30000, currency: 'INR' },
  travelMode: 'own_car',
};
const errorsOf = (input: unknown) => {
  const r = schema.safeParse(input);
  return r.success ? {} : z.flattenError(r.error).fieldErrors as Record<string, string[]>;
};

describe('trip request validation', () => {
  it('accepts a feasible domestic trip and fills defaults', () => {
    const r = schema.parse(base);
    expect(r.pace).toBe('balanced');
    expect(r.roomOccupancy).toBe(2);
  });

  it('rejects an end date before the start date', () => {
    expect(errorsOf({ ...base, endDate: '2026-12-09' }).endDate?.[0]).toMatch(/on or after the start date/);
  });

  it('rejects a start date in the past and trips longer than 14 days', () => {
    expect(errorsOf({ ...base, startDate: '2026-11-01', endDate: '2026-11-03' }).startDate?.[0]).toMatch(/past/);
    expect(errorsOf({ ...base, endDate: '2026-12-31' }).endDate?.[0]).toMatch(/up to 14 days/);
  });

  it('requires a starting location', () => {
    const { origin: _omit, ...noOrigin } = base;
    expect(errorsOf(noOrigin).origin).toBeDefined();
    expect(errorsOf({ ...base, origin: { label: '', lat: 0, lon: 0 } }).origin).toBeDefined();
  });

  it('rejects zero or negative budgets and impossible budget splits instead of reinterpreting them', () => {
    expect(errorsOf({ ...base, budget: { amount: 0, currency: 'INR' } }).budget).toBeDefined();
    expect(errorsOf({ ...base, budget: { amount: -5, currency: 'INR' } }).budget).toBeDefined();
    expect(errorsOf({ ...base, budget: { amount: 10000, currency: 'INR', stay: 8000, food: 4000 } }).budget?.[0]).toMatch(/more than the total/);
  });

  it('rejects conflicting group types and traveller counts', () => {
    expect(errorsOf({ ...base, groupType: 'solo' }).groupType?.[0]).toMatch(/one traveller/);
    expect(errorsOf({ ...base, adults: 3, groupType: 'couple' }).groupType?.[0]).toMatch(/two adults/);
    expect(errorsOf({ ...base, adults: 0 }).adults).toBeDefined();
  });

  it('checks nights per stop add up', () => {
    const stops = [
      { ...base.stops[0], nights: 1 },
      { label: 'Coorg', lat: 12.42, lon: 75.74, nights: 3 },
    ];
    expect(errorsOf({ ...base, stops }).stops?.[0]).toMatch(/add up to 4, but the trip has 2/);
    expect(allocateNights([{}, {}, {}], 5)).toEqual([2, 2, 1]);
    expect(allocateNights([{ nights: 3 }, {}], 4)).toEqual([3, 1]);
  });
});

const line = (p: Partial<CostLine>): CostLine => ({ category: 'food', label: 'x', amount: 100, basis: 'per_person', quantity: 1, source: 'estimate', ...p });

describe('budget engine', () => {
  const ctx = { travellers: 3, roomOccupancy: 2, days: 3, budget: 20000, currency: 'INR' as const };

  it('applies each cost basis correctly instead of multiplying everything by travellers', () => {
    const units = { travellers: 3, rooms: roomsFor(3, 2), vehicles: vehiclesFor(3) };
    expect(units).toEqual({ travellers: 3, rooms: 2, vehicles: 1 });
    expect(lineTotal(line({ amount: 200, basis: 'per_person', quantity: 2 }), units)).toBe(1200);
    expect(lineTotal(line({ amount: 3000, basis: 'per_room_night', quantity: 2 }), units)).toBe(12000);
    expect(lineTotal(line({ amount: 2500, basis: 'per_vehicle', quantity: 1 }), units)).toBe(2500);
    expect(lineTotal(line({ amount: 1500, basis: 'per_group', quantity: 1 }), units)).toBe(1500);
    expect(vehiclesFor(5)).toBe(2);
  });

  it('adds up categories, separates sourced from estimated, and adds contingency', () => {
    const b = computeBudget(
      [
        line({ category: 'stay', amount: 3000, basis: 'per_room_night', quantity: 2, source: 'travora' }),
        line({ category: 'food', amount: 500, basis: 'per_person', quantity: 3 }),
        line({ category: 'activities', amount: 100, basis: 'per_person' }),
      ],
      ctx,
    );
    expect(b.byCategory.stay).toBe(12000);
    expect(b.byCategory.food).toBe(4500);
    expect(b.byCategory.activities).toBe(300);
    expect(b.sourced).toBe(12000);
    expect(b.estimated).toBe(4800);
    expect(b.subtotal).toBe(16800);
    expect(b.contingency).toBe(1680);
    expect(b.total).toBe(18480);
    expect(b.perPerson).toBe(6160);
    expect(b.status).toBe('within');
    expect(b.savings).toEqual([]);
  });

  it('reports an unrealistic budget honestly with concrete savings, never lowering the total', () => {
    const lines = [
      line({ category: 'stay', amount: 6000, basis: 'per_room_night', quantity: 2 }),
      line({ category: 'activities', amount: 1000, basis: 'per_person' }),
    ];
    const b = computeBudget(lines, { ...ctx, budget: 5000 });
    expect(b.total).toBe(Math.round((24000 + 3000) * 1.1));
    expect(b.status).toBe('over');
    expect(b.difference).toBe(b.total - 5000);
    expect(b.savings[0].amount).toBeGreaterThan(0);
    expect(b.savings.map((s) => s.label).join(' ')).toMatch(/third less per night/);
    expect(b.savings.map((s) => s.label).join(' ')).toMatch(/paid activities/);
  });

  it('ignores negative or non-finite amounts', () => {
    const b = computeBudget([line({ amount: -50 }), line({ amount: Number.NaN })], ctx);
    expect(b.total).toBe(0);
  });
});

describe('opening hours', () => {
  // 2026-12-14 is a Monday.
  it('parses common OSM forms', () => {
    const w = parseOpeningHours('Tu-Su 09:00-17:00; Mo off')!;
    expect(checkHours(w, '2026-12-14', '10:00', 60)).toBe('closed');
    expect(checkHours(w, '2026-12-15', '10:00', 60)).toBe('open');
    expect(checkHours(w, '2026-12-15', '16:30', 60)).toBe('closed');
    expect(checkHours(parseOpeningHours('24/7'), '2026-12-14', '03:00', 60)).toBe('open');
    const split = parseOpeningHours('Mo-Sa 10:00-13:00,14:00-18:00')!;
    expect(checkHours(split, '2026-12-14', '13:15', 30)).toBe('closed');
    expect(nextFit(split, '2026-12-14', 13 * 60 + 15, 30)).toBe(14 * 60);
  });

  it('handles hours past midnight', () => {
    const w = parseOpeningHours('Mo-Su 18:00-02:00')!;
    expect(checkHours(w, '2026-12-14', '23:00', 120)).toBe('open');
    expect(checkHours(w, '2026-12-15', '01:00', 30)).toBe('open');
    expect(checkHours(w, '2026-12-15', '03:00', 30)).toBe('closed');
  });

  it('returns unknown instead of guessing for forms it does not understand', () => {
    for (const raw of ['sunrise-sunset', 'Jan-Mar Mo-Fr 09:00-17:00', 'PH off', '"by appointment"', 'Mo-Fr', '']) {
      expect(checkHours(parseOpeningHours(raw), '2026-12-14', '10:00', 60)).toBe('unknown');
    }
  });

  it('reads Travora business hours and treats empty hours as not set', () => {
    const w = fromBusinessHours({ mon: [['09:00', '17:00']] })!;
    expect(checkHours(w, '2026-12-14', '09:00', 60)).toBe('open');
    expect(checkHours(w, '2026-12-15', '09:00', 60)).toBe('closed');
    expect(fromBusinessHours({ mon: [], tue: [] })).toBeNull();
    expect(toOsmText(w)).toMatch(/^Mo 09:00-17:00; Tu off/);
  });
});

describe('scheduling', () => {
  const place = (id: string, hours?: string) => ({
    catalogId: id,
    name: id,
    lat: 0,
    lon: 0,
    category: 'museum',
    openingHours: hours,
    source: { provider: 'openstreetmap' as const, retrievedAt: '2026-11-17T00:00:00Z', status: 'listed' as const },
  });
  const item = (p: Partial<PlanItem>): PlanItem => ({ id: Math.random().toString(36), kind: 'activity', title: 'X', start: '09:00', durationMin: 60, reason: '', hoursCheck: 'n/a', ...p });
  const day = (items: PlanItem[]): PlanDay => ({ dayNumber: 1, date: '2026-12-14', stopIndex: 0, theme: '', items });
  const hoursOf = (i: PlanItem) => parseOpeningHours(i.place?.openingHours);

  it('pushes conflicting items later to fit real travel time', () => {
    const r = scheduleDay(
      day([
        item({ title: 'A', start: '09:00', durationMin: 120 }),
        item({ title: 'B', start: '10:30', durationMin: 60, travelFromPrev: { mode: 'drive', distanceKm: 30, durationMin: 50, source: 'osrm' } }),
      ]),
      { hoursOf },
    );
    // 09:00 + 120 min + 50 min travel + 10 min buffer = 12:00
    expect(r.items[1].start).toBe('12:00');
    expect(r.warnings.map((w) => w.code)).toContain('shifted');
  });

  it('moves a visit to opening time, or flags it as closed', () => {
    const r = scheduleDay(day([item({ title: 'Museum', start: '08:00', place: place('m', 'Mo-Su 10:00-17:00') })]), { hoursOf });
    expect(r.items[0].start).toBe('10:00');
    expect(r.items[0].hoursCheck).toBe('open');
    const closed = scheduleDay(day([item({ title: 'Museum', start: '10:00', place: place('m', 'Tu-Su 10:00-17:00; Mo off') })]), { hoursOf });
    expect(closed.items[0].hoursCheck).toBe('closed');
    expect(closed.warnings[0].code).toBe('closed');
  });

  it('marks missing hours as unknown so the traveller confirms them', () => {
    const r = scheduleDay(day([item({ place: place('m') })]), { hoursOf });
    expect(r.items[0].hoursCheck).toBe('unknown');
  });

  it('flags a day that overruns because of a long route', () => {
    const r = scheduleDay(
      day([
        item({ start: '09:00', durationMin: 240 }),
        item({ start: '14:00', durationMin: 120, travelFromPrev: { mode: 'drive', distanceKm: 400, durationMin: 480, source: 'osrm' } }),
      ]),
      { hoursOf },
    );
    const codes = r.warnings.map((w) => w.code);
    expect(codes).toContain('overrun');
    expect(codes).toContain('long_travel');
  });
});

describe('geo estimates', () => {
  it('computes distances and labels estimates', () => {
    const d = haversineKm({ lat: 12.97, lon: 77.59 }, { lat: 12.3, lon: 76.65 });
    expect(d).toBeGreaterThan(120);
    expect(d).toBeLessThan(135);
    const leg = estimateLeg(d, 'drive');
    expect(leg.source).toBe('estimate');
    expect(leg.distanceKm).toBeGreaterThan(d);
    expect(localMode(0.5, 'own_car')).toBe('walk');
    expect(localMode(5, 'public')).toBe('transit');
    expect(intercityMode(1500, 'public', true)).toBe('flight');
    expect(intercityMode(1500, 'public', false)).toBe('train');
  });
});
