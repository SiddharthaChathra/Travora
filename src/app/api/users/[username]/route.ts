import { badRequest, ok, route } from '@/lib/server/http';
import { currentUser } from '@/lib/server/auth';
import { publicProfile } from '@/lib/server/profiles';
import { usernameSchema } from '@/lib/validations';

type Ctx = { params: Promise<{ username: string }> };

/** Public profile header. Works logged out; private accounts show the header without posts. */
export const GET = route<Ctx>(async (req, ctx) => {
  const parsed = usernameSchema.safeParse(decodeURIComponent((await ctx.params).username).replace(/^@/, ''));
  if (!parsed.success) throw badRequest('Invalid username.');
  const profile = await publicProfile(parsed.data, currentUser(req)?.userId ?? null);
  return ok({ profile });
});
