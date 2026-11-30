import { db, must } from '@/lib/server/db';
import { badRequest, ok, route } from '@/lib/server/http';
import { findBusiness, toOffering, type OfferingRow } from '@/lib/server/business';
import { usernameSchema } from '@/lib/validations';

type Ctx = { params: Promise<{ username: string }> };

/** Active packages / rooms / menu items of a business (public). */
export const GET = route<Ctx>(async (_req, ctx) => {
  const name = usernameSchema.safeParse((await ctx.params).username);
  if (!name.success) throw badRequest('Invalid username.');
  const biz = await findBusiness(name.data);
  const rows = must(
    await db().from('business_offerings').select('*').eq('business_id', biz.id).eq('is_active', true).order('sort_order').order('created_at').limit(100),
  ) as OfferingRow[];
  return ok({ offerings: rows.map(toOffering) });
});
