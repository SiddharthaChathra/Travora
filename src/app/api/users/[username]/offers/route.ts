import { db, must } from '@/lib/server/db';
import { badRequest, ok, route } from '@/lib/server/http';
import { findBusiness, toOffer, type OfferRow } from '@/lib/server/business';
import { usernameSchema } from '@/lib/validations';

type Ctx = { params: Promise<{ username: string }> };

/** Offers running right now (public). Expired and future offers are not shown. */
export const GET = route<Ctx>(async (_req, ctx) => {
  const name = usernameSchema.safeParse((await ctx.params).username);
  if (!name.success) throw badRequest('Invalid username.');
  const biz = await findBusiness(name.data);
  const now = new Date().toISOString();
  const rows = must(
    await db().from('business_offers').select('*').eq('business_id', biz.id).lte('starts_at', now).gt('ends_at', now).order('ends_at').limit(50),
  ) as OfferRow[];
  return ok({ offers: rows.map(toOffer) });
});
