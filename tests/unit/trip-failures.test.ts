// Provider and AI failures, with every external dependency mocked (deterministic).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CatalogPlace } from '@/lib/trip/catalog';
import { tripRequestSchema } from '@/lib/trip/schema';

const mocks = vi.hoisted(() => ({
  wiki: vi.fn(),
  osm: vi.fn(),
  travora: vi.fn(),
  agencies: vi.fn(),
  routeLegs: vi.fn(),
  forecast: vi.fn(),
  inrRate: vi.fn(),
  generateJson: vi.fn(),
}));

vi.mock('@/lib/server/trip/providers/wikipedia', () => ({ wikipediaAttractions: mocks.wiki }));
vi.mock('@/lib/server/trip/providers/overpass', () => ({ osmPlaces: mocks.osm }));
vi.mock('@/lib/server/trip/travora', () => ({ travoraBusinesses: mocks.travora, travoraAgenciesServing: mocks.agencies }));
vi.mock('@/lib/server/trip/providers/weather', () => ({ forecast: mocks.forecast }));
vi.mock('@/lib/server/trip/providers/rates', () => ({ inrRate: mocks.inrRate }));
vi.mock('@/lib/server/trip/providers/routing', async (orig) => ({ ...(await orig<object>()), routeLegs: mocks.routeLegs }));
vi.mock('@/lib/server/ai', async () => {
  const { ApiError } = await import('@/lib/server/http');
  class AiUnavailable extends ApiError {
    constructor(m = 'AI suggestions are unavailable right now. Please try again in a minute.') {
      super(503, 'AI_UNAVAILABLE', m);
    }
  }
  return { generateJson: mocks.generateJson, AiUnavailable, SAFETY_RULES: '', userContent: (t: string) => t, aiEnabled: () => true };
});

const { retrieve } = await import('@/lib/server/trip/retrieve');
const { generatePlan } = await import('@/lib/server/trip/plan');
const { AiUnavailable } = await import('@/lib/server/ai');

const iso = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString().slice(0, 10);
const req = tripRequestSchema.parse({
  origin: { label: 'Bengaluru, Karnataka, India', lat: 12.97, lon: 77.59 },
  stops: [{ label: 'Udupi, Karnataka, India', lat: 13.34, lon: 74.74 }],
  startDate: iso(5),
  endDate: iso(6),
  adults: 2,
  budget: { amount: 20000, currency: 'INR' },
  travelMode: 'own_car',
});
const src = { provider: 'wikipedia' as const, retrievedAt: 'x', status: 'listed' as const };
const place = (name: string, kind: CatalogPlace['kind'] = 'attraction'): CatalogPlace => ({ catalogId: '', kind, stopIndex: 0, name, lat: 13.34, lon: 74.74, category: 'temple', distanceKm: 0.2, source: src });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.wiki.mockResolvedValue([place('Sri Krishna Matha'), place('Malpe Beach'), place('St Mary’s Island')]);
  mocks.osm.mockResolvedValue([]);
  mocks.travora.mockResolvedValue([]);
  mocks.agencies.mockResolvedValue([]);
  mocks.routeLegs.mockResolvedValue(null);
  mocks.forecast.mockResolvedValue({});
  mocks.inrRate.mockResolvedValue(1);
});

describe('external provider failures', () => {
  it('continues without OpenStreetMap and says so', async () => {
    mocks.osm.mockRejectedValue(new Error('overpass 504'));
    const r = await retrieve(req);
    expect(r.catalog.map((p) => p.catalogId)).toEqual(['A1', 'A2', 'A3']);
    expect(r.notices.join(' ')).toMatch(/OpenStreetMap data was unavailable/);
  });

  it('reports every source that failed', async () => {
    mocks.osm.mockRejectedValue(new Error('down'));
    mocks.wiki.mockRejectedValue(new Error('down'));
    mocks.travora.mockRejectedValue(new Error('db down'));
    const r = await retrieve(req);
    expect(r.catalog).toEqual([]);
    expect(r.notices).toHaveLength(3);
  });

  it('refuses to plan from nothing instead of letting the model invent places', async () => {
    mocks.wiki.mockResolvedValue([place('Only one')]);
    await expect(generatePlan('u', req, 't')).rejects.toMatchObject({ status: 503, code: 'PLACES_UNAVAILABLE' });
    expect(mocks.generateJson).not.toHaveBeenCalled();
  });

  it('falls back to labelled straight-line estimates when routing is down', async () => {
    mocks.generateJson.mockResolvedValue({
      title: 'Udupi', summary: '', assumptions: [], tips: [], stays: [], intercity: [], localTransport: { amountPerDay: 0, basis: 'per_group' }, foodPerPersonPerDay: 0,
      days: [
        { dayNumber: 1, theme: '', items: [{ kind: 'activity', ref: 'A1', title: 'x', start: '12:00', durationMinutes: 60, reason: '', cost: null, costBasis: null }, { kind: 'activity', ref: 'A2', title: 'y', start: '14:00', durationMinutes: 60, reason: '', cost: null, costBasis: null }] },
        { dayNumber: 2, theme: '', items: [{ kind: 'activity', ref: 'A3', title: 'z', start: '09:00', durationMinutes: 60, reason: '', cost: null, costBasis: null }] },
      ],
    });
    mocks.wiki.mockResolvedValue([place('Sri Krishna Matha'), { ...place('Malpe Beach'), lat: 13.35, lon: 74.70 }, place('St Mary’s Island')]);
    const { plan } = await generatePlan('u', req, 't');
    const legs = plan.days.flatMap((d) => d.items).filter((i) => i.travelFromPrev).map((i) => i.travelFromPrev!);
    expect(legs.length).toBeGreaterThan(0);
    expect(legs.every((l) => l.source === 'estimate')).toBe(true);
    expect(plan.intercity.every((j) => j.leg.source === 'estimate')).toBe(true);
  });
});

describe('AI failures', () => {
  it('surfaces an AI timeout as a retryable 503 and fabricates nothing', async () => {
    mocks.generateJson.mockRejectedValue(new AiUnavailable());
    await expect(generatePlan('u', req, 't')).rejects.toMatchObject({ status: 503, code: 'AI_UNAVAILABLE' });
  });

  it('makes at most one repair attempt when the answer is incomplete', async () => {
    const partial = {
      title: 'Udupi', summary: '', assumptions: [], tips: [], stays: [], intercity: [], localTransport: { amountPerDay: 0, basis: 'per_group' }, foodPerPersonPerDay: 0,
      days: [{ dayNumber: 1, theme: '', items: [{ kind: 'activity', ref: 'A1', title: 'x', start: '10:00', durationMinutes: 60, reason: '', cost: null, costBasis: null }] }],
    };
    mocks.generateJson.mockResolvedValue(partial);
    const { plan } = await generatePlan('u', req, 't');
    expect(mocks.generateJson).toHaveBeenCalledTimes(2);
    expect(plan.notices.join(' ')).toMatch(/Day 2 could not be planned/);
    expect(plan.days[1].items.filter((i) => i.kind !== 'transfer')).toEqual([]);
  });
});
