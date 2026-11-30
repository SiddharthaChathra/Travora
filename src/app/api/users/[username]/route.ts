import { badRequest, ok, route } from '@/lib/server/http';
import { currentUser } from '@/lib/server/auth';
import { publicProfile } from '@/lib/server/profiles';
import { recordProfileView } from '@/lib/server/business';
import { usernameSchema } from '@/lib/validations';

type Ctx = { params: Promise<{ username: string }> };

/** Public profile header. Works logged out; private accounts show the header without posts. */
export const GET = route<Ctx>(async (req, ctx) => {
  const parsed = usernameSchema.safeParse(decodeURIComponent((await ctx.params).username).replace(/^@/, ''));
  if (!parsed.success) throw badRequest('Invalid username.');
  const viewerId = currentUser(req)?.userId ?? null;
  const profile = await publicProfile(parsed.data, viewerId);
  // Business analytics: one view per viewer per 30 minutes, anonymised (see business.ts).
  if (profile.business) await recordProfileView(req, profile.id, viewerId);
  return ok({ profile });
});
