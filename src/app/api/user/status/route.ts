import { requireUser } from '@/lib/server/auth';
import { db, must } from '@/lib/server/db';
import { ok, route } from '@/lib/server/http';

type R = { reason: string; status: 'open' | 'actioned' | 'dismissed'; created_at: string; resolved_at: string | null };

/**
 * Your account standing, from real moderation records: reports about you or your posts that staff
 * acted on, and how many are waiting for review. Who reported is never shown.
 */
export const GET = route(async (req) => {
  const me = requireUser(req);
  const postIds = (must(await db().from('posts').select('id').eq('author_id', me.userId).limit(5000)) as { id: string }[]).map((p) => p.id);
  const aboutMe = must(await db().from('reports').select('reason, status, created_at, resolved_at').eq('target_type', 'user').eq('target_id', me.userId)) as R[];
  const aboutPosts = postIds.length
    ? (must(await db().from('reports').select('reason, status, created_at, resolved_at').eq('target_type', 'post').in('target_id', postIds)) as R[])
    : [];
  const account = must(await db().from('users').select('created_at, is_verified').eq('id', me.userId).single()) as { created_at: string; is_verified: boolean };

  const all = [...aboutMe.map((r) => ({ ...r, about: 'account' as const })), ...aboutPosts.map((r) => ({ ...r, about: 'post' as const }))];
  const actioned = all.filter((r) => r.status === 'actioned').sort((a, b) => (b.resolved_at ?? '').localeCompare(a.resolved_at ?? ''));
  return ok({
    standing: actioned.length === 0 ? 'good' : 'warned',
    memberSince: account.created_at,
    verified: account.is_verified,
    actioned: actioned.map((r) => ({ about: r.about, reason: r.reason, decidedAt: r.resolved_at })),
    openReports: all.filter((r) => r.status === 'open').length,
  });
});
