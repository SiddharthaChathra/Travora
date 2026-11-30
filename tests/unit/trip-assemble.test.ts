import { describe, expect, it } from 'vitest';
import { assemblePlan, cleanText, finalizePlan, withTransfers } from '@/lib/trip/assemble';
import type { CatalogPlace } from '@/lib/trip/catalog';
import { applyEdit, editOp } from '@/lib/trip/edits';
import { modelPlan, type ModelPlan } from '@/lib/trip/model-output';
import { tripRequestBase, type TripRequest } from '@/lib/trip/schema';
import { buildSkeleton, shortLabel, townLabel } from '@/lib/trip/skeleton';
import { planProblems } from '@/lib/server/trip/plan';
import { redactOrigin } from '@/lib/server/trip/store';

const req: TripRequest = tripRequestBase.parse({
  origin: { label: '12, MG Road, Shivajinagar, Bengaluru, Karnataka, 560001, India', lat: 12.975, lon: 77.605 },
  stops: [{ label: 'Mysuru, Karnataka, India', lat: 12.3052, lon: 76.6552 }],
  startDate: '2026-12-14',
  endDate: '2026-12-15',
  adults: 2,
  budget: { amount: 20000, currency: 'INR' },
  travelMode: 'own_car',
});

const src = { provider: 'openstreetmap' as const, retrievedAt: '2026-11-17T00:00:00Z', status: 'listed' as const };
const catalog: CatalogPlace[] = [
  { catalogId: 'A1', kind: 'attraction', stopIndex: 0, name: 'Mysore Palace', lat: 12.3051, lon: 76.6551, category: 'palace', distanceKm: 0, openingHours: 'Mo-Su 10:00-17:30', source: src },
  { catalogId: 'A2', kind: 'attraction', stopIndex: 0, name: 'Chamundi Hills', lat: 12.272, lon: 76.67, category: 'hill', distanceKm: 4, source: src },
  { catalogId: 'A4', kind: 'attraction', stopIndex: 0, name: 'St. Philomena’s Cathedral', lat: 12.32, lon: 76.658, category: 'church', distanceKm: 1.6, source: src },
  { catalogId: 'A3', kind: 'attraction', stopIndex: 0, name: 'Far Away Fort', lat: 15.0, lon: 76.0, category: 'fort', distanceKm: 300, source: src },
  { catalogId: 'F1', kind: 'food', stopIndex: 0, name: 'Gayatri Tiffin Room', lat: 12.31, lon: 76.65, category: 'restaurant', distanceKm: 1, openingHours: 'Mo off; Tu-Su 07:00-11:00,15:30-20:00', source: src },
  {
    catalogId: 'S1', kind: 'stay', stopIndex: 0, name: 'Hotel Travora Demo', lat: 12.3, lon: 76.65, category: 'hotel', distanceKm: 0.6,
    priceFrom: { amount: 3000, unit: 'per night' },
    travora: { username: 'demo_hotel', businessName: 'Hotel Travora Demo', businessType: 'hotel', verified: true, rating: 4.5, reviewCount: 2, rank: 1, priceRange: 2 },
    source: { provider: 'travora', recordId: 'demo_hotel', url: '/u/demo_hotel', retrievedAt: '2026-11-17T00:00:00Z', status: 'verified' },
  },
];

const model: ModelPlan = modelPlan.parse({
  title: 'Royal Mysuru weekend',
  summary: 'Palaces and hills. Call +91 98765 43210 or visit https://fake.example for tickets.',
  assumptions: ['Two people share one room.'],
  tips: ['Carry cash for parking.'],
  stays: [{ stopIndex: 0, ref: 'S1', title: 'Hotel Travora Demo', perRoomNight: 9999, note: 'Central.' }],
  intercity: [
    { index: 0, suggestion: 'Drive via the expressway.', cost: 1500, costBasis: 'per_vehicle' },
    { index: 1, suggestion: 'Drive back.', cost: 1500, costBasis: 'per_vehicle' },
  ],
  localTransport: { amountPerDay: 500, basis: 'per_vehicle' },
  foodPerPersonPerDay: 900,
  days: [
    {
      dayNumber: 1,
      theme: 'Palace day',
      items: [
        { kind: 'activity', ref: 'A1', title: 'Palace (wrong name)', start: '10:00', durationMinutes: 120, reason: 'Iconic.', cost: 200, costBasis: 'per_person' },
        { kind: 'meal', ref: 'F1', title: 'Lunch', start: '13:00', durationMinutes: 60, reason: 'Local food.', cost: 300, costBasis: 'per_person' },
        { kind: 'activity', ref: 'Z9', title: 'Invented Temple', start: '15:00', durationMinutes: 60, reason: 'Made up.', cost: null, costBasis: null },
        { kind: 'activity', ref: null, title: 'Stroll the old market', start: '17:00', durationMinutes: 60, reason: 'Atmosphere.', cost: null, costBasis: null },
        { kind: 'activity', ref: 'A3', title: 'Far Away Fort', start: '18:30', durationMinutes: 60, reason: 'Too far.', cost: null, costBasis: null },
      ],
    },
    {
      dayNumber: 2,
      theme: 'Hills',
      items: [
        { kind: 'activity', ref: 'A2', title: 'Chamundi Hills', start: '08:00', durationMinutes: 120, reason: 'Views.', cost: null, costBasis: null },
        { kind: 'activity', ref: 'A1', title: 'Palace again', start: '11:00', durationMinutes: 60, reason: 'Repeat.', cost: null, costBasis: null },
      ],
    },
  ],
});

const build = () => {
  const skeleton = buildSkeleton(req);
  const plan = withTransfers(assemblePlan(model, { req, skeleton, catalog, inrRate: 1 }, { model: 'test-model', notices: [] }));
  return { skeleton, plan: finalizePlan(plan, req) };
};

describe('trip skeleton', () => {
  it('frames days, stops and journeys', () => {
    const sk = buildSkeleton(req);
    expect(sk.days.map((d) => [d.dayNumber, d.date, d.stopIndex])).toEqual([
      [1, '2026-12-14', 0],
      [2, '2026-12-15', 0],
    ]);
    expect(sk.journeys.map((j) => [j.fromLabel, j.toLabel, j.day])).toEqual([
      ['Bengaluru', 'Mysuru', 1],
      ['Mysuru', 'Bengaluru', 2],
    ]);
  });

  it('spreads a multi-city trip across stops with travel days', () => {
    const multi = tripRequestBase.parse({
      ...req,
      endDate: '2026-12-19',
      stops: [req.stops[0], { label: 'Madikeri, Karnataka, India', lat: 12.42, lon: 75.74 }],
    });
    const sk = buildSkeleton(multi);
    expect(sk.stops.map((s) => [s.nights, s.firstDay])).toEqual([
      [3, 1],
      [2, 4],
    ]);
    expect(sk.journeys.map((j) => j.day)).toEqual([1, 4, 6]);
    expect(sk.days.map((d) => d.stopIndex)).toEqual([0, 0, 0, 1, 1, 1]);
  });
});

describe('assembling the model answer', () => {
  it('keeps only catalogue places, with catalogue names, and reports what it removed', () => {
    const { plan } = build();
    const day1 = plan.days[0].items.filter((i) => i.kind !== 'transfer');
    expect(day1.map((i) => i.title)).toEqual(['Mysore Palace', 'Gayatri Tiffin Room', 'Stroll the old market']);
    expect(day1[2].kind).toBe('free'); // no place: unverified suggestion
    expect(day1[2].place).toBeUndefined();
    expect(plan.notices.join(' ')).toMatch(/Invented Temple.*removed/);
    expect(plan.notices.join(' ')).toMatch(/Far Away Fort.*far from Mysuru/);
  });

  it('uses each place once per trip', () => {
    const { plan } = build();
    const day2 = plan.days[1].items.filter((i) => i.kind !== 'transfer');
    expect(day2.map((i) => i.title)).toEqual(['Chamundi Hills']);
  });

  it('strips phone numbers and links the model was not allowed to invent', () => {
    const { plan } = build();
    expect(plan.summary).not.toMatch(/98765|https?:/);
    expect(cleanText('Book at www.x.com or mail a@b.co')).toBe('Book at or mail');
  });

  it('prices a Travora stay from its listing, not the model, and labels the source', () => {
    const { plan } = build();
    expect(plan.stays[0].cost).toMatchObject({ amount: 3000, basis: 'per_room_night', quantity: 1, source: 'travora' });
    expect(plan.stays[0].place?.travora?.username).toBe('demo_hotel');
  });

  it('adds journeys as timed transfers and links official sources', () => {
    const { plan } = build();
    expect(plan.days[0].items[0].kind).toBe('transfer');
    expect(plan.days[1].items.at(-1)!.kind).toBe('transfer');
    expect(plan.intercity[0].links[0].url).toMatch(/openstreetmap\.org\/directions/);
  });

  it('computes the budget deterministically from the lines', () => {
    const { plan } = build();
    const b = plan.budget;
    // stay 3000×1 room×1 night; journeys 1500+1500 per vehicle; tickets 200×2; lunch 300×2;
    // local transport 500×2 days; other meals: 6 − 1 listed = 5 × (900/3) × 2 people.
    expect(b.byCategory.stay).toBe(3000);
    expect(b.byCategory.intercity).toBe(3000);
    expect(b.byCategory.activities).toBe(400);
    expect(b.byCategory.food).toBe(600 + 3000);
    expect(b.byCategory.local_transport).toBe(1000);
    expect(b.subtotal).toBe(3000 + 3000 + 400 + 3600 + 1000);
    expect(b.sourced).toBe(3000);
    expect(b.total).toBe(Math.round(b.subtotal * 1.1));
  });

  it('flags a missing day for one repair attempt and unknown ids', () => {
    const sk = buildSkeleton(req);
    const broken = { ...model, days: [model.days[0]] };
    expect(planProblems(broken, sk, catalog).join(' ')).toMatch(/Days missing: 2/);
  });
});

describe('editing a saved plan', () => {
  it('reorders, removes, replaces and adds, marking edits', () => {
    const { plan } = build();
    const day1 = plan.days[0];
    const palace = day1.items.find((i) => i.title === 'Mysore Palace')!;
    const moved = applyEdit(plan, catalog, editOp.parse({ op: 'move', day: 1, itemId: palace.id, toIndex: 3 }));
    expect(moved.plan.days[0].items[3].id).toBe(palace.id);
    expect(moved.plan.days[0].items[3].edited).toBe(true);

    // Chamundi Hills is already on day 2, so it can't replace the palace.
    expect(() => applyEdit(plan, catalog, editOp.parse({ op: 'replace', day: 1, itemId: palace.id, catalogId: 'A2' }))).toThrow(/already in your trip/);
    const replaced = applyEdit(plan, catalog, editOp.parse({ op: 'replace', day: 1, itemId: palace.id, catalogId: 'A4' }));
    const swapped = replaced.plan.days[0].items.find((i) => i.place?.catalogId === 'A4')!;
    expect(swapped).toMatchObject({ title: 'St. Philomena’s Cathedral', start: palace.start, edited: true });
    expect(swapped.cost).toBeUndefined(); // the old estimate belonged to the old place
    expect(() => applyEdit(replaced.plan, catalog, editOp.parse({ op: 'addPlace', day: 2, catalogId: 'A4' }))).toThrow(/already in your trip/);

    const removed = applyEdit(plan, catalog, editOp.parse({ op: 'remove', day: 1, itemId: palace.id }));
    expect(removed.plan.days[0].items.some((i) => i.id === palace.id)).toBe(false);

    const custom = applyEdit(plan, catalog, editOp.parse({ op: 'addCustom', day: 2, title: 'Silk shopping', start: '12:00', durationMin: 60, cost: { amount: 2000, basis: 'per_group' } }));
    const added = custom.plan.days[1].items.find((i) => i.title === 'Silk shopping')!;
    expect(added.cost).toMatchObject({ source: 'user', amount: 2000 });
    expect(finalizePlan(custom.plan, req).budget.total).toBeGreaterThan(plan.budget.total);
  });

  it('refuses to edit journeys or unknown items', () => {
    const { plan } = build();
    const transfer = plan.days[0].items[0];
    expect(() => applyEdit(plan, catalog, editOp.parse({ op: 'remove', day: 1, itemId: transfer.id }))).toThrow(/Journeys/);
    expect(() => applyEdit(plan, catalog, editOp.parse({ op: 'remove', day: 1, itemId: 'nope' }))).toThrow(/no longer/);
    expect(() => applyEdit(plan, catalog, editOp.parse({ op: 'addPlace', day: 1, catalogId: 'A99' }))).toThrow(/not available/);
  });
});

describe('sharing', () => {
  it('never reveals the home address in a shared trip', () => {
    const { plan } = build();
    const shared = redactOrigin(plan);
    const json = JSON.stringify(shared);
    expect(json).not.toMatch(/MG Road|560001|Shivajinagar/);
    expect(shared.origin.label).toBe('Bengaluru');
    expect(shortLabel('12, MG Road, Bengaluru')).toBe('MG Road');
    expect(townLabel('Mysuru, Karnataka, India')).toBe('Mysuru');
  });
});

describe('feasibility', () => {
  it('explains a trip that cannot fit its dates and offers concrete revisions', () => {
    const far = tripRequestBase.parse({ ...req, stops: [{ label: 'Leh, Ladakh, India', lat: 34.15, lon: 77.58 }] });
    const skeleton = buildSkeleton(far);
    const plan = finalizePlan(withTransfers(assemblePlan({ ...model, days: [] }, { req: far, skeleton, catalog, inrRate: 1 }, { model: 't', notices: [] })), far);
    const w = plan.warnings.find((x) => x.code === 'too_much_travel')!;
    expect(w.message).toMatch(/doesn't fit its dates/);
    expect(w.message).toMatch(/add about \d+ more days? for travel/);
    expect(w.message).toMatch(/allow flights/);
    expect(plan.warnings.some((x) => x.code === 'long_journey')).toBe(true);
  });
});

describe('agency destinations', () => {
  it('matches an agency to a stop by place name, not by partial words', async () => {
    const { servesStop } = await import('@/lib/server/trip/travora');
    expect(servesStop(['Coorg', 'Mysuru'], 'Mysuru, Karnataka, India')).toBe(true);
    expect(servesStop(['coorg'], 'Coorg, Kodagu, Karnataka, India')).toBe(true);
    expect(servesStop(['Goa'], 'Gokarna, Karnataka, India')).toBe(false);
    expect(servesStop(['Leh'], '12, MG Road, Bengaluru')).toBe(false);
    expect(servesStop([], 'Mysuru')).toBe(false);
  });

  it('keeps agencies out of the itinerary but lists them with the plan', () => {
    const agency: CatalogPlace = {
      catalogId: 'G1', kind: 'agency', stopIndex: 0, name: 'Kodagu Trails', lat: 12.4, lon: 75.7, category: 'travel agency', distanceKm: 90,
      travora: { username: 'kodagu_trails', businessName: 'Kodagu Trails', businessType: 'agency', verified: true, rating: null, reviewCount: 0, rank: null, priceRange: null },
      source: { provider: 'travora', recordId: 'kodagu_trails', url: '/u/kodagu_trails', retrievedAt: 'x', status: 'verified' },
    };
    const withAgencyStop = { ...model, days: [{ ...model.days[0], items: [{ kind: 'activity' as const, ref: 'G1', title: 'Agency', start: '10:00', durationMinutes: 60, reason: '', cost: null, costBasis: null }] }, model.days[1]] };
    const plan = assemblePlan(withAgencyStop, { req, skeleton: buildSkeleton(req), catalog: [...catalog, agency], inrRate: 1 }, { model: 't', notices: [] });
    expect(plan.days[0].items.some((i) => i.place?.catalogId === 'G1')).toBe(false);
    expect(plan.agencies?.map((a) => a.travora?.username)).toEqual(['kodagu_trails']);
  });
});
