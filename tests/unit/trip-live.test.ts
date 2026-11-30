// Live integration run of the planning pipeline (real providers, real Gemini, real DB reads).
// Skipped unless LIVE=1:  LIVE=1 npx vitest run tests/unit/trip-live.test.ts
import fs from 'fs';
import { describe, expect, it } from 'vitest';

const live = process.env.LIVE === '1';
if (live) {
  for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
    if (l && !l.startsWith('#') && l.includes('=')) process.env[l.slice(0, l.indexOf('=')).trim()] ??= l.slice(l.indexOf('=') + 1).trim();
  }
}

describe.skipIf(!live)('live trip pipeline', () => {
  it('plans Bengaluru → Udupi with timings', { timeout: 300_000 }, async () => {
    const { tripRequestSchema } = await import('@/lib/trip/schema');
    const { generatePlan } = await import('@/lib/server/trip/plan');
    const iso = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString().slice(0, 10);
    const req = tripRequestSchema.parse({
      origin: { label: 'Bengaluru, Karnataka, India', lat: 12.9756, lon: 77.6066 },
      allowFlights: false,
      stops: [{ label: process.env.STOP_LABEL ?? 'Udupi, Karnataka, India', lat: Number(process.env.STOP_LAT ?? 13.3409), lon: Number(process.env.STOP_LON ?? 74.7421) }],
      startDate: iso(5),
      endDate: iso(Number(process.env.LAST_DAY ?? 7)),
      adults: 2,
      budget: { amount: 40000, currency: 'INR' },
      travelMode: 'own_car',
      interests: ['beaches', 'heritage'],
    });
    const lines: string[] = [];
    for (const k of ['info', 'warn', 'error'] as const) {
      const orig = console[k];
      console[k] = (...a: unknown[]) => {
        lines.push(`${k}: ${a.map(String).join(' ')}`);
        orig(...a);
      };
    }
    const t = Date.now();
    const { plan, catalog } = await generatePlan('00000000-0000-0000-0000-000000000000', req, 'live-test');
    process.stdout.write(['', ...lines, `total ${Date.now() - t} ms · model ${plan.model} · catalogue ${catalog.length} · notices ${plan.notices.join(' | ')}`, ''].join('\n'));
    process.stdout.write(['warnings:', ...plan.warnings.map((w) => `  ${w.code}: ${w.message}`), ''].join('\n'));
    expect(plan.days.length).toBeGreaterThan(0);
  });
});
