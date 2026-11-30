import { z } from 'zod';
import { requireUser } from '@/lib/server/auth';
import { badRequest, ok, parseJson, route, uuidParam } from '@/lib/server/http';
import { rateLimit } from '@/lib/server/rate-limit';
import { routeDay } from '@/lib/server/trip/plan';
import { deleteTrip, ownTrip, saveTrip, setVisibility, toClientTrip } from '@/lib/server/trip/store';
import { finalizePlan, withTransfers } from '@/lib/trip/assemble';
import { applyEdit, editOp, EditError } from '@/lib/trip/edits';

type Ctx = { params: Promise<{ id: string }> };

/** One of your trips. Someone else's trip, or a missing one, is 404. */
export const GET = route<Ctx>(async (req, { params }) => {
  const me = requireUser(req);
  const id = await uuidParam(params);
  return ok({ trip: toClientTrip(await ownTrip(me.userId, id)) });
});

const patch = z
  .object({
    version: z.number().int().min(1),
    edit: editOp.optional(),
    title: z.string().trim().min(1).max(120).optional(),
    visibility: z.enum(['private', 'link']).optional(),
  })
  .refine((b) => [b.edit, b.title, b.visibility].filter((x) => x !== undefined).length === 1, 'Send exactly one change.');

/**
 * Edits a trip: one itinerary edit (re-routed, re-scheduled and re-budgeted on the server),
 * a new title, or sharing on/off. Edits must name the version they were made on.
 */
export const PATCH = route<Ctx>(async (req, { params }) => {
  const me = requireUser(req);
  const id = await uuidParam(params);
  const body = await parseJson(req, patch);
  await rateLimit('tripEdit', me.userId);

  if (body.visibility) return ok({ trip: toClientTrip(await setVisibility(me.userId, id, body.visibility)) });

  const trip = await ownTrip(me.userId, id);
  if (trip.version !== body.version) {
    return ok({ trip: toClientTrip(await saveTrip(me.userId, id, body.version, {})) }); // throws 409
  }
  if (body.title) {
    const plan = { ...trip.plan, title: body.title };
    return ok({ trip: toClientTrip(await saveTrip(me.userId, id, body.version, { title: body.title, plan })) });
  }

  let edited;
  try {
    edited = applyEdit(trip.plan, trip.catalog, body.edit!);
  } catch (e) {
    if (e instanceof EditError) throw badRequest(e.message);
    throw e;
  }
  let plan = withTransfers(edited.plan);
  for (const dayNumber of edited.touched) {
    const idx = plan.days.findIndex((d) => d.dayNumber === dayNumber);
    plan.days[idx] = await routeDay(plan, idx, trip.request);
  }
  plan = finalizePlan(plan, trip.request);
  return ok({ trip: toClientTrip(await saveTrip(me.userId, id, body.version, { plan })) });
});

export const DELETE = route<Ctx>(async (req, { params }) => {
  const me = requireUser(req);
  const id = await uuidParam(params);
  await deleteTrip(me.userId, id);
  return ok({});
});
