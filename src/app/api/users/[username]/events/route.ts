import { badRequest, clientIp, ok, parseJson, route } from '@/lib/server/http';
import { currentUser } from '@/lib/server/auth';
import { rateLimit } from '@/lib/server/rate-limit';
import { findBusiness, recordEvent, viewerKey } from '@/lib/server/business';
import { businessEventSchema, usernameSchema } from '@/lib/validations';

type Ctx = { params: Promise<{ username: string }> };

/** Browser-reported analytics: button clicks, offering/offer views, website clicks. Anonymous. */
export const POST = route<Ctx>(async (req, ctx) => {
  const name = usernameSchema.safeParse((await ctx.params).username);
  if (!name.success) throw badRequest('Invalid username.');
  const viewerId = currentUser(req)?.userId ?? null;
  await rateLimit('event', viewerId ?? clientIp(req));
  const biz = await findBusiness(name.data);
  const input = await parseJson(req, businessEventSchema);
  // A business clicking its own buttons doesn't count.
  if (viewerId !== biz.id) {
    await recordEvent(biz.id, input.type, { detail: input.detail, postId: input.postId, viewerKey: viewerKey(req, biz.id, viewerId) });
  }
  return ok({});
});
