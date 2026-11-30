import { z } from 'zod';
import { requireUser } from '@/lib/server/auth';
import { aiEnabled, AiUnavailable } from '@/lib/server/ai';
import { badRequest, ok, parseJson, route, uuidParam } from '@/lib/server/http';
import { rateLimit } from '@/lib/server/rate-limit';
import { regenerateDay } from '@/lib/server/trip/plan';
import { ownTrip, recordPlanAppearances, saveTrip, toClientTrip } from '@/lib/server/trip/store';

export const maxDuration = 90;

type Ctx = { params: Promise<{ id: string; day: string }> };

const body = z.object({
  version: z.number().int().min(1),
  instruction: z.string().trim().max(300).default(''),
  keepEdited: z.boolean().default(true),
});

/** Re-plans one day with the AI; the rest of the trip is unchanged. */
export const POST = route<Ctx>(async (req, { params }) => {
  const me = requireUser(req);
  const { day } = await params;
  const id = await uuidParam(params);
  const dayNumber = Number(day);
  if (!Number.isInteger(dayNumber) || dayNumber < 1 || dayNumber > 14) throw badRequest('Invalid day.');
  const input = await parseJson(req, body);
  if (!aiEnabled()) throw new AiUnavailable('The trip planner isn’t switched on yet.');
  await rateLimit('tripPlan', me.userId);

  const trip = await ownTrip(me.userId, id);
  if (trip.version !== input.version) await saveTrip(me.userId, id, input.version, {}); // 409
  const plan = await regenerateDay(me.userId, trip.request, trip.plan, trip.catalog, dayNumber, { instruction: input.instruction, keepEdited: input.keepEdited });
  const saved = await saveTrip(me.userId, id, input.version, { plan });
  await recordPlanAppearances(plan, trip.plan);
  return ok({ trip: toClientTrip(saved) });
});
