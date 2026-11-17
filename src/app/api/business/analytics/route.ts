import { z } from 'zod';
import { badRequest, ok, route } from '@/lib/server/http';
import { requireBusiness } from '@/lib/server/business';
import { loadAnalytics } from '@/lib/server/analytics-data';

const query = z.object({ days: z.coerce.number().int().refine((d) => [7, 30, 90].includes(d), 'Choose 7, 30 or 90 days.').default(30) });

/** Dashboard analytics for the owner's business over the last 7, 30 or 90 days. */
export const GET = route(async (req) => {
  const me = await requireBusiness(req);
  const parsed = query.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!parsed.success) throw badRequest('Invalid period.');
  return ok(await loadAnalytics(me.userId, parsed.data.days));
});
