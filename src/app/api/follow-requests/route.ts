import { db, must } from '@/lib/server/db';
import { ok, route } from '@/lib/server/http';
import { requireUser } from '@/lib/server/auth';
import { loadAuthors } from '@/lib/server/social';

/** Pending follow requests sent to the current user. */
export const GET = route(async (req) => {
  const me = requireUser(req);
  const rows = must(
    await db()
      .from('follows')
      .select('follower_id, created_at')
      .eq('following_id', me.userId)
      .eq('status', 'pending')
      .order('created_at', { ascending: false })
      .limit(100),
  ) as { follower_id: string; created_at: string }[];
  const authors = await loadAuthors(rows.map((r) => r.follower_id));
  return ok({
    requests: rows.flatMap((r) => {
      const user = authors.get(r.follower_id);
      return user ? [{ user, requestedAt: r.created_at }] : [];
    }),
  });
});
