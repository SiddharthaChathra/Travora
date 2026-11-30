import { randomUUID } from 'crypto';
import { requireUser } from '@/lib/server/auth';
import { aiEnabled, AiUnavailable } from '@/lib/server/ai';
import { ok, parseJson, route } from '@/lib/server/http';
import { rateLimit } from '@/lib/server/rate-limit';
import { generatePlan } from '@/lib/server/trip/plan';
import { createTrip, listTrips, recordPlanAppearances, toClientTrip } from '@/lib/server/trip/store';
import { tripRequestSchema } from '@/lib/trip/schema';

// Retrieval (≤ ~30 s) + AI (≤ 80 s budget) + routing; allow three minutes.
export const maxDuration = 180;

/** Your saved trips (owner only; never public). */
export const GET = route(async (req) => {
  const me = requireUser(req);
  const rows = await listTrips(me.userId);
  return ok({
    trips: rows.map((r) => ({
      id: r.id,
      title: r.title,
      startDate: r.start_date,
      endDate: r.end_date,
      visibility: r.visibility,
      updatedAt: r.updated_at,
      total: r.total,
      currency: r.currency,
      stops: (r.stops ?? []).map((s) => s.label),
    })),
  });
});

/** Plans a new trip and saves it as a private trip. */
export const POST = route(async (req) => {
  const me = requireUser(req);
  const input = await parseJson(req, tripRequestSchema);
  if (!aiEnabled()) throw new AiUnavailable('The trip planner isn’t switched on yet.');
  await rateLimit('tripPlan', me.userId);
  const requestId = randomUUID();
  const { plan, catalog } = await generatePlan(me.userId, input, requestId);
  const row = await createTrip(me.userId, input, plan, catalog);
  await recordPlanAppearances(plan);
  return ok({ trip: toClientTrip(row) }, { status: 201 });
});
