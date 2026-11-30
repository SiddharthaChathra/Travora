// Live end-to-end checks for the AI trip planner against a running server, the real database,
// the real free providers (Wikipedia, Overpass, OSRM, MET Norway) and Gemini.
// Usage: BASE_URL=http://localhost:3100 node tests/e2e/trip-smoke.mjs
// It creates accounts named smoke_tp_* and deletes them (and their trips) at the end.
import fs from 'fs';
import { createClient } from '@supabase/supabase-js';

const BASE = process.env.BASE_URL ?? 'http://localhost:3100';
const origin = new URL(BASE).origin;
const run = Math.random().toString(36).slice(2, 7);
const PASSWORD = 'Sm0ke!Test#2026';
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(',')) : null;
const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l && !l.startsWith('#') && l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
);
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

let failures = 0;
const check = (name, cond, extra = '') => {
  console.log(`  ${cond ? '✓' : '✗'} ${name}${cond || !extra ? '' : ` — ${typeof extra === 'string' ? extra : JSON.stringify(extra).slice(0, 400)}`}`);
  if (!cond) failures++;
};

class Client {
  jar = new Map();
  async call(method, path, body) {
    const headers = { Origin: origin };
    if (this.jar.size) headers.Cookie = [...this.jar].map(([k, v]) => `${k}=${v}`).join('; ');
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const t = Date.now();
    const res = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual', signal: AbortSignal.timeout(180_000) });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      const i = pair.indexOf('=');
      const v = pair.slice(i + 1);
      if (v && !/max-age=0/i.test(c)) this.jar.set(pair.slice(0, i).trim(), v);
      else this.jar.delete(pair.slice(0, i).trim());
    }
    const text = await res.text();
    let json;
    try { json = JSON.parse(text); } catch { json = { raw: text.slice(0, 200) }; }
    return { status: res.status, json, ms: Date.now() - t };
  }
}

async function signup(c, username) {
  const r = await c.call('POST', '/api/auth/signup', { role: 'traveller', travellerType: 'normal', username, email: `${username}@example.test`, password: PASSWORD, fullName: `Smoke ${username}` });
  if (r.status !== 201) throw new Error(`signup ${username}: ${r.status} ${JSON.stringify(r.json)}`);
}

const isoIn = (days) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
const BLR = { label: '12, MG Road, Shivajinagar, Bengaluru, Karnataka, 560001, India', lat: 12.9756, lon: 77.6066 };
const UDUPI = { label: 'Udupi, Karnataka, India', lat: 13.3409, lon: 74.7421 };
const MYSURU = { label: 'Mysuru, Karnataka, India', lat: 12.3052, lon: 76.6552 };
const MADIKERI = { label: 'Madikeri, Kodagu, Karnataka, India', lat: 12.4244, lon: 75.7382 };
const LEH = { label: 'Leh, Ladakh, India', lat: 34.1526, lon: 77.5771 };

const base = (over = {}) => ({
  origin: BLR,
  stops: [UDUPI],
  startDate: isoIn(5),
  endDate: isoIn(7),
  adults: 2,
  children: 0,
  budget: { amount: 40000, currency: 'INR' },
  travelMode: 'own_car',
  interests: ['beaches', 'heritage', 'food'],
  ...over,
});

const LINE_UNITS = (line, b) => (line.basis === 'per_person' ? b.travellers : line.basis === 'per_room_night' ? b.rooms : line.basis === 'per_vehicle' ? b.vehicles : 1);
function recomputeTotal(plan) {
  const b = plan.budget;
  const lines = [
    ...plan.stays.flatMap((s) => (s.cost ? [s.cost] : [])),
    ...plan.intercity.flatMap((j) => (j.cost ? [j.cost] : [])),
    ...plan.days.flatMap((d) => d.items.flatMap((i) => (i.cost ? [i.cost] : []))),
    ...plan.extras,
  ];
  const sub = Math.round(lines.reduce((a, l) => a + l.amount * LINE_UNITS(l, b) * l.quantity, 0));
  return sub + Math.round(sub * b.contingencyRate);
}

function inspectPlan(label, trip, { days }) {
  const p = trip.plan;
  check(`${label}: ${days} days returned`, p.days.length === days, p.days.length);
  const items = p.days.flatMap((d) => d.items);
  const places = items.filter((i) => i.place);
  check(`${label}: has real places`, places.length >= days, places.length);
  check(`${label}: every place comes from the retrieved catalogue`, places.every((i) => trip.catalog.some((c) => c.catalogId === i.place.catalogId && c.name === i.place.name)));
  check(`${label}: every place has a source with provider and time`, places.every((i) => i.place.source?.provider && i.place.source.retrievedAt));
  check(`${label}: no place repeats`, new Set(places.map((i) => i.place.catalogId)).size === places.length);
  check(`${label}: budget equals the sum of its lines (+ contingency)`, recomputeTotal(p) === p.budget.total, { recomputed: recomputeTotal(p), total: p.budget.total });
  check(`${label}: every cost line is labelled travora / estimate / user`, [...p.extras, ...items.flatMap((i) => (i.cost ? [i.cost] : []))].every((l) => ['travora', 'estimate', 'user'].includes(l.source)));
  check(`${label}: legs say where their numbers came from`, items.filter((i) => i.travelFromPrev).every((i) => ['osrm', 'geoapify', 'estimate'].includes(i.travelFromPrev.source)));
  check(`${label}: times are in order within each day`, p.days.every((d) => d.items.every((it, k) => k === 0 || it.start >= d.items[k - 1].start || it.kind === 'transfer')));
  check(`${label}: attribution present`, p.attribution.length >= 2, p.attribution);
  const text = JSON.stringify([p.summary, p.tips, p.assumptions, items.map((i) => i.reason)]);
  check(`${label}: no phone numbers or links in model text`, !/https?:\/\/|\+?\d[\d\s-]{8,}\d/.test(text));
  console.log(`     ${p.title} · ${places.length} places · total ${p.budget.total} ${p.budget.currency} (${p.budget.status}) · warnings: ${p.warnings.map((w) => w.code).join(', ') || 'none'} · model ${p.model}`);
  if (p.notices.length) console.log(`     notices: ${p.notices.join(' | ').slice(0, 300)}`);
}

const want = (name) => !ONLY || ONLY.has(name);

async function main() {
  console.log(`Trip planner smoke run ${run} against ${BASE}\n`);
  await db.from('rate_limits').delete().like('key', 'trip%');
  await db.from('rate_limits').delete().like('key', 'ai%');
  await db.from('rate_limits').delete().like('key', 'signup%');
  const owner = new Client(), other = new Client(), anon = new Client();
  await signup(owner, `smoke_tp_o_${run}`);
  await signup(other, `smoke_tp_x_${run}`);

  console.log('Validation');
  let r = await owner.call('POST', '/api/trips', base({ endDate: isoIn(3) }));
  check('end date before start date is rejected (400)', r.status === 400 && /on or after/.test(JSON.stringify(r.json.details)), r.json);
  const { origin: _o, ...noOrigin } = base();
  r = await owner.call('POST', '/api/trips', noOrigin);
  check('missing starting location is rejected (400)', r.status === 400 && r.json.details?.origin, r.json);
  r = await owner.call('POST', '/api/trips', base({ budget: { amount: 0, currency: 'INR' } }));
  check('zero budget is rejected (400)', r.status === 400 && r.json.details?.budget, r.json);
  r = await anon.call('POST', '/api/trips', base());
  check('logged-out planning is refused (401)', r.status === 401);

  let trip;
  if (want('feasible')) {
    console.log('\nFeasible domestic trip: Bengaluru → Udupi, 3 days, ₹40,000');
    const { data: sv } = await db.from('users').select('id').eq('username', 'smoke_demo_seaview').maybeSingle();
    const countAppearances = async () =>
      sv ? (await db.from('business_events').select('id', { count: 'exact', head: true }).eq('business_id', sv.id).eq('type', 'ai_plan_appearance')).count ?? 0 : 0;
    const appearancesBefore = await countAppearances();
    r = await owner.call('POST', '/api/trips', base());
    check('plan created (201)', r.status === 201, r.json);
    if (r.status === 201) {
      trip = r.json.trip;
      const usesSeaview = JSON.stringify(trip.plan).includes('"username":"smoke_demo_seaview"');
      const appearancesAfter = await countAppearances();
      check(`plan appearance counted for the business only when the plan uses it (used: ${usesSeaview})`, appearancesAfter - appearancesBefore === (usesSeaview ? 1 : 0), { appearancesBefore, appearancesAfter });
      console.log(`     took ${Math.round(r.ms / 1000)} s`);
      inspectPlan('feasible', trip, { days: 3 });
      const seaview = trip.catalog.find((c) => c.travora?.username === 'smoke_demo_seaview');
      check('Travora verified hotel near Udupi is in the catalogue with a real profile link', !!seaview && seaview.source.url === '/u/smoke_demo_seaview' && seaview.source.status === 'verified', trip.catalog.filter((c) => c.travora).map((c) => c.name));
      const tvStay = trip.plan.stays.find((s) => s.place?.travora);
      if (tvStay) check('a chosen Travora stay is priced from its listing', tvStay.cost?.source === 'travora', tvStay.cost);
      const hours = trip.plan.days.flatMap((d) => d.items).filter((i) => i.place);
      check('opening hours are checked or marked "confirm" (never guessed)', hours.every((i) => ['open', 'closed', 'unknown', 'n/a'].includes(i.hoursCheck)));
      console.log(`     hours checks: ${JSON.stringify(hours.reduce((a, i) => ({ ...a, [i.hoursCheck]: (a[i.hoursCheck] ?? 0) + 1 }), {}))}`);
      check('first journey is routed or a labelled estimate', ['osrm', 'geoapify', 'estimate'].includes(trip.plan.intercity[0]?.leg.source), trip.plan.intercity[0]);
      check('shared view hides the street address of home', !JSON.stringify(trip.plan.intercity).includes('MG Road'));
    }
  }

  if (trip) {
    console.log('\nSaving, reopening, editing and access control');
    r = await owner.call('GET', '/api/trips');
    check('trip appears in my list', r.json.trips?.some((t) => t.id === trip.id));
    r = await owner.call('GET', `/api/trips/${trip.id}`);
    check('reopened trip is identical', r.status === 200 && r.json.trip.version === trip.version && JSON.stringify(r.json.trip.plan) === JSON.stringify(trip.plan));

    for (const [m, body] of [['GET'], ['PATCH', { version: trip.version, title: 'hijack' }], ['DELETE']]) {
      const x = await other.call(m, `/api/trips/${trip.id}`, body);
      check(`another user ${m} on my private trip → 404`, x.status === 404, x.status);
    }
    r = await other.call('GET', '/api/trips');
    check("another user's list doesn't include my trip", !r.json.trips?.some((t) => t.id === trip.id));
    r = await anon.call('GET', `/api/trips/${trip.id}`);
    check('logged-out read → 401', r.status === 401);

    const day1 = trip.plan.days[0];
    const target = day1.items.find((i) => i.kind !== 'transfer' && i.cost) ?? day1.items.find((i) => i.kind !== 'transfer');
    r = await owner.call('PATCH', `/api/trips/${trip.id}`, { version: trip.version, edit: { op: 'remove', day: 1, itemId: target.id } });
    check('remove an item (200, version +1)', r.status === 200 && r.json.trip.version === trip.version + 1, r.json);
    if (r.status === 200) {
      const after = r.json.trip;
      check('item is gone', !after.plan.days[0].items.some((i) => i.id === target.id));
      check('budget recalculated and still adds up', recomputeTotal(after.plan) === after.plan.budget.total);
      if (target.cost) check('total went down', after.plan.budget.total < trip.plan.budget.total, { before: trip.plan.budget.total, after: after.plan.budget.total });
      const stale = await owner.call('PATCH', `/api/trips/${trip.id}`, { version: trip.version, title: 'stale' });
      check('stale version → 409 conflict', stale.status === 409, stale.json);

      const custom = await owner.call('PATCH', `/api/trips/${trip.id}`, { version: after.version, edit: { op: 'addCustom', day: 2, title: 'Boat ride', start: '16:00', durationMin: 60, cost: { amount: 1200, basis: 'per_group' } } });
      check('add a custom item with my own cost', custom.status === 200 && custom.json.trip.plan.days[1].items.some((i) => i.title === 'Boat ride' && i.cost?.source === 'user'), custom.json);
      trip = custom.status === 200 ? custom.json.trip : after;

      const unused = trip.catalog.find((c) => c.kind === 'attraction' && !trip.plan.days.some((d) => d.items.some((i) => i.place?.catalogId === c.catalogId)));
      const swap = trip.plan.days[1].items.find((i) => i.kind === 'activity');
      if (unused && swap) {
        const rep = await owner.call('PATCH', `/api/trips/${trip.id}`, { version: trip.version, edit: { op: 'replace', day: 2, itemId: swap.id, catalogId: unused.catalogId } });
        check('replace an activity with another real place', rep.status === 200 && rep.json.trip.plan.days[1].items.some((i) => i.place?.catalogId === unused.catalogId), rep.json);
        if (rep.status === 200) trip = rep.json.trip;
      }
      const forged = await owner.call('PATCH', `/api/trips/${trip.id}`, { version: trip.version, edit: { op: 'addPlace', day: 1, catalogId: 'A999' } });
      check('adding a place that was never retrieved is refused (400)', forged.status === 400, forged.json);
    }

    console.log('\nSharing');
    r = await owner.call('PATCH', `/api/trips/${trip.id}`, { version: trip.version, visibility: 'link' });
    const token = r.json.trip?.shareToken;
    check('share link created', r.status === 200 && typeof token === 'string' && token.length >= 24, r.json);
    trip = r.json.trip ?? trip;
    r = await anon.call('GET', `/api/trips/shared/${token}`);
    check('anyone with the link can read it', r.status === 200 && r.json.trip.plan.days.length === 3);
    check('shared copy has no catalogue, notes or home address', r.status === 200 && !('catalog' in r.json.trip) && !('request' in r.json.trip) && !JSON.stringify(r.json.trip).includes('MG Road'));
    r = await owner.call('PATCH', `/api/trips/${trip.id}`, { version: trip.version, visibility: 'private' });
    trip = r.json.trip ?? trip;
    r = await anon.call('GET', `/api/trips/shared/${token}`);
    check('turning sharing off kills the old link (404)', r.status === 404);
    r = await anon.call('GET', `/api/trips/shared/${'x'.repeat(32)}`);
    check('guessed share token → 404', r.status === 404);

    if (want('regenerate')) {
      console.log('\nRegenerate one day');
      const day1Before = JSON.stringify(trip.plan.days[0]);
      r = await owner.call('POST', `/api/trips/${trip.id}/days/2`, { version: trip.version, instruction: 'More time at the beach, fewer temples.', keepEdited: true });
      check('day 2 regenerated (200)', r.status === 200, r.json);
      if (r.status === 200) {
        check('day 1 untouched', JSON.stringify(r.json.trip.plan.days[0]) === day1Before);
        check('my custom item on day 2 was kept', r.json.trip.plan.days[1].items.some((i) => i.title === 'Boat ride'));
        check('budget still adds up', recomputeTotal(r.json.trip.plan) === r.json.trip.plan.budget.total);
        trip = r.json.trip;
      }
    }

    r = await owner.call('DELETE', `/api/trips/${trip.id}`);
    check('delete my trip', r.status === 200);
    r = await owner.call('GET', `/api/trips/${trip.id}`);
    check('deleted trip is gone (404)', r.status === 404);
  }

  if (want('tight')) {
    console.log('\nUnrealistic budget: Bengaluru → Udupi, 3 days, ₹1,500 for two');
    r = await owner.call('POST', '/api/trips', base({ budget: { amount: 1500, currency: 'INR' } }));
    check('plan created (201)', r.status === 201, r.json);
    if (r.status === 201) {
      const b = r.json.trip.plan.budget;
      check('reported as over budget, not lowered to fit', b.status === 'over' && b.total > 1500, b);
      check('concrete ways to save are offered', b.savings.length > 0, b.savings);
      check('over-budget warning shown', r.json.trip.plan.warnings.some((w) => w.code === 'over_budget'));
    }
  }

  if (want('multi')) {
    console.log('\nMulti-city: Bengaluru → Mysuru → Madikeri, 5 days, public transport');
    r = await owner.call('POST', '/api/trips', base({ stops: [MYSURU, MADIKERI], endDate: isoIn(9), travelMode: 'public', budget: { amount: 50000, currency: 'INR' } }));
    check('plan created (201)', r.status === 201, r.json);
    if (r.status === 201) {
      const t = r.json.trip;
      inspectPlan('multi', t, { days: 5 });
      check('three journeys (out, between, home)', t.plan.intercity.length === 3, t.plan.intercity.map((j) => `${j.fromLabel}→${j.toLabel}`));
      check('days are split across both stops', t.plan.days.some((d) => d.stopIndex === 0) && t.plan.days.some((d) => d.stopIndex === 1));
      const km = (a, b) => { const r = (x) => (x * Math.PI) / 180; const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lon - a.lon) / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
      check('places on each day are within 80 km of that day’s stop', t.plan.days.every((d) => d.items.filter((i) => i.place).every((i) => km(i.place, t.plan.stops[d.stopIndex]) <= 80)));
      check('public transport legs are labelled estimates', t.plan.days.flatMap((d) => d.items).filter((i) => i.travelFromPrev?.mode === 'transit').every((i) => i.travelFromPrev.source === 'estimate'));
    }
  }

  if (want('long')) {
    console.log('\nToo long for the time: Bengaluru → Leh in 2 days, driving, no flights');
    r = await owner.call('POST', '/api/trips', base({ stops: [LEH], endDate: isoIn(6), travelMode: 'own_car', allowFlights: false, interests: ['mountains'] }));
    check('plan created (201) or refused with a clear reason', r.status === 201 || r.status === 503, r.json);
    if (r.status === 201) {
      const t = r.json.trip;
      const codes = t.plan.warnings.map((w) => w.code);
      check('flags the journey as too long', codes.includes('long_journey') || codes.includes('too_much_travel') || codes.includes('overrun'), codes);
      check('no Travora businesses near Leh, so none are shown', !t.catalog.some((c) => c.travora));
    } else console.log(`     ${r.json.message}`);
  }

  console.log(`\n${failures ? `✗ ${failures} check(s) failed` : '✓ all checks passed'}`);
}

try {
  await main();
} finally {
  const { data: users } = await db.from('users').select('id').like('username', 'smoke\\_tp\\_%');
  if (users?.length) await db.from('users').delete().in('id', users.map((u) => u.id));
  console.log(`Cleaned up ${users?.length ?? 0} test accounts (their trips cascade).`);
}
process.exit(failures ? 1 : 0);
