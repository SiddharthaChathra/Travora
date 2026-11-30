import { db, must } from '@/lib/server/db';
import { badRequest, notFound, ok, parseJson, route, uuidParam } from '@/lib/server/http';
import { rateLimit } from '@/lib/server/rate-limit';
import { notify } from '@/lib/server/social';
import { requireBusiness, toEnquiry, type EnquiryRow } from '@/lib/server/business';
import { enquiryUpdateSchema } from '@/lib/validations';

type Ctx = { params: Promise<{ id: string }> };

/**
 * Reply to an enquiry, or mark it completed (the trip/stay/meal happened) or declined.
 * "Completed" is what later lets that traveller's review show as a verified visit.
 */
export const PATCH = route<Ctx>(async (req, ctx) => {
  const me = await requireBusiness(req);
  await rateLimit('write', me.userId);
  const id = await uuidParam(ctx.params, 'enquiry');
  const input = await parseJson(req, enquiryUpdateSchema);
  if (input.status === 'replied' && !input.reply) throw badRequest('Write a reply first.');

  const current = must(await db().from('enquiries').select('*').eq('id', id).eq('business_id', me.userId).maybeSingle()) as EnquiryRow | null;
  if (!current) throw notFound('Enquiry not found.');

  const now = new Date().toISOString();
  const update: Record<string, unknown> = { status: input.status };
  if (input.reply) {
    update.business_reply = input.reply;
    update.replied_at = current.replied_at ?? now; // response time counts from the first reply
  }
  if (input.status === 'completed') update.completed_at = now;

  const row = must(await db().from('enquiries').update(update).eq('id', id).eq('business_id', me.userId).select('*').single()) as EnquiryRow;

  // A completed enquiry upgrades an existing review by this traveller to a verified visit.
  if (input.status === 'completed') {
    must(
      await db()
        .from('reviews')
        .update({ is_verified_visit: true, enquiry_id: id })
        .eq('business_id', me.userId)
        .eq('author_id', current.traveller_id)
        .eq('is_verified_visit', false),
    );
  }
  if (input.reply) await notify(current.traveller_id, me.userId, 'enquiry_reply');
  return ok({ enquiry: toEnquiry(row) });
});
