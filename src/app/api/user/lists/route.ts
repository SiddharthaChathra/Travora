import { requireUser } from '@/lib/server/auth';
import { badRequest, notFound, ok, route } from '@/lib/server/http';
import { findUserByUsername } from '@/lib/server/social';
import { listsFor } from '@/lib/server/settings';
import { usernameSchema } from '@/lib/validations';

/** Which of your lists ?username= is on (for the profile "More" menu). */
export const GET = route(async (req) => {
  const me = requireUser(req);
  const parsed = usernameSchema.safeParse(req.nextUrl.searchParams.get('username') ?? '');
  if (!parsed.success) throw badRequest('Pass ?username=…');
  const target = await findUserByUsername(parsed.data);
  if (!target) throw notFound('No account with that username.');
  return ok({ lists: [...(await listsFor(me.userId, target.id))] });
});
