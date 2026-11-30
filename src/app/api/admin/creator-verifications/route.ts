import { db, must } from '@/lib/server/db';
import { badRequest, ok, route } from '@/lib/server/http';
import { requireAdmin } from '@/lib/server/admin';
import { verificationListSchema } from '@/lib/validations';

interface Row {
  user_id: string;
  category: string;
  links: string[];
  about: string;
  status: 'pending' | 'verified' | 'rejected';
  review_note: string | null;
  submitted_at: string;
  reviewed_at: string | null;
  users: { username: string; full_name: string; created_at: string } | null;
}

/** Creator verification queue for staff. Oldest pending first. */
export const GET = route(async (req) => {
  await requireAdmin(req);
  const parsed = verificationListSchema.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!parsed.success) throw badRequest('Invalid status filter.');
  const { status } = parsed.data;
  const rows = must(
    await db()
      .from('creator_verifications')
      .select('user_id, category, links, about, status, review_note, submitted_at, reviewed_at, users!creator_verifications_user_id_fkey(username, full_name, created_at)')
      .eq('status', status)
      .order(status === 'pending' ? 'submitted_at' : 'reviewed_at', { ascending: status === 'pending', nullsFirst: false })
      .limit(100),
  ) as unknown as Row[];
  const ids = rows.map((r) => r.user_id);
  const counts = new Map<string, { followers: number; posts: number }>();
  if (ids.length) {
    const [followers, posts] = await Promise.all([
      db().from('follows').select('following_id').in('following_id', ids).eq('status', 'accepted'),
      db().from('posts').select('author_id').in('author_id', ids),
    ]);
    for (const id of ids) counts.set(id, { followers: 0, posts: 0 });
    for (const f of must(followers) as { following_id: string }[]) counts.get(f.following_id)!.followers++;
    for (const p of must(posts) as { author_id: string }[]) counts.get(p.author_id)!.posts++;
  }
  return ok({
    creators: rows.map((r) => ({
      userId: r.user_id,
      username: r.users?.username ?? '',
      name: r.users?.full_name ?? '',
      accountCreatedAt: r.users?.created_at ?? null,
      category: r.category,
      links: r.links,
      about: r.about,
      status: r.status,
      reviewNote: r.review_note,
      submittedAt: r.submitted_at,
      reviewedAt: r.reviewed_at,
      followers: counts.get(r.user_id)?.followers ?? 0,
      posts: counts.get(r.user_id)?.posts ?? 0,
    })),
  });
});
