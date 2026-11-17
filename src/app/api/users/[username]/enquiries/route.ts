import { db, must } from '@/lib/server/db';
import { badRequest, forbidden, ok, parseJson, route } from '@/lib/server/http';
import { requireUser } from '@/lib/server/auth';
import { rateLimit } from '@/lib/server/rate-limit';
import { notify, requireNotBlocked } from '@/lib/server/social';
import { findBusiness, toEnquiry, type EnquiryRow } from '@/lib/server/business';
import { enquirySchema, usernameSchema } from '@/lib/validations';

type Ctx = { params: Promise<{ username: string }> };

/** A traveller sends an enquiry (lead) to a business. */
export const POST = route<Ctx>(async (req, ctx) => {
  const me = requireUser(req);
  const name = usernameSchema.safeParse((await ctx.params).username);
  if (!name.success) throw badRequest('Invalid username.');
  const biz = await findBusiness(name.data);
  if (biz.id === me.userId) throw forbidden('You can’t send an enquiry to yourself.');
  await requireNotBlocked(me.userId, biz.id);
  await rateLimit('enquiry', me.userId);
  const input = await parseJson(req, enquirySchema);

  // The offering / offer must belong to this business.
  if (input.offeringId) {
    const o = must(await db().from('business_offerings').select('id').eq('id', input.offeringId).eq('business_id', biz.id).maybeSingle());
    if (!o) throw badRequest('That package or room isn’t offered by this business.');
  }
  if (input.offerId) {
    const o = must(await db().from('business_offers').select('id').eq('id', input.offerId).eq('business_id', biz.id).maybeSingle());
    if (!o) throw badRequest('That offer isn’t from this business.');
  }

  const row = must(
    await db()
      .from('enquiries')
      .insert({
        business_id: biz.id,
        traveller_id: me.userId,
        offering_id: input.offeringId ?? null,
        offer_id: input.offerId ?? null,
        travel_date: input.travelDate ?? null,
        nights: input.nights ?? null,
        adults: input.adults,
        children: input.children,
        message: input.message,
        contact_phone: input.contactPhone || null,
      })
      .select('*')
      .single(),
  ) as EnquiryRow;
  await notify(biz.id, me.userId, 'enquiry');
  return ok({ enquiry: toEnquiry(row) }, { status: 201 });
});
