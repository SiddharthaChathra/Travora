import { z } from 'zod';
import { db, must } from '@/lib/server/db';
import { badRequest, ok, route } from '@/lib/server/http';
import { requireAdmin } from '@/lib/server/admin';
import { loadAuthors } from '@/lib/server/social';

const query = z.object({ status: z.enum(['open', 'actioned', 'dismissed']).default('open') });

interface ReportRow {
  id: string;
  reporter_id: string;
  target_type: 'review' | 'post' | 'comment' | 'user';
  target_id: string;
  reason: string;
  details: string | null;
  status: string;
  created_at: string;
}

/** Moderation queue, grouped by reported item (most-reported first), with a preview of each item. */
export const GET = route(async (req) => {
  await requireAdmin(req);
  const parsed = query.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!parsed.success) throw badRequest('Invalid status.');
  const rows = must(await db().from('reports').select('*').eq('status', parsed.data.status).order('created_at').limit(1000)) as ReportRow[];

  const groups = new Map<string, { targetType: ReportRow['target_type']; targetId: string; reports: ReportRow[] }>();
  for (const r of rows) {
    const k = `${r.target_type}:${r.target_id}`;
    if (!groups.has(k)) groups.set(k, { targetType: r.target_type, targetId: r.target_id, reports: [] });
    groups.get(k)!.reports.push(r);
  }

  const ids = (t: ReportRow['target_type']) => [...groups.values()].filter((g) => g.targetType === t).map((g) => g.targetId);
  const none = Promise.resolve({ data: [], error: null });
  const [reviews, posts, comments, users] = await Promise.all([
    ids('review').length ? db().from('reviews').select('id, rating, text, status, author_id, business_id').in('id', ids('review')) : none,
    ids('post').length ? db().from('posts').select('id, caption, media, author_id').in('id', ids('post')) : none,
    ids('comment').length ? db().from('comments').select('id, text, author_id').in('id', ids('comment')) : none,
    ids('user').length ? db().from('users').select('id, username, full_name, bio').in('id', ids('user')) : none,
  ]);
  const reviewRows = must(reviews) as { id: string; rating: number; text: string; status: string; author_id: string; business_id: string }[];
  const postRows = must(posts) as { id: string; caption: string; media: { url: string; type: string }[]; author_id: string }[];
  const commentRows = must(comments) as { id: string; text: string; author_id: string }[];
  const userRows = must(users) as { id: string; username: string; full_name: string; bio: string | null }[];
  const people = await loadAuthors([
    ...rows.map((r) => r.reporter_id),
    ...reviewRows.flatMap((r) => [r.author_id, r.business_id]),
    ...postRows.map((p) => p.author_id),
    ...commentRows.map((c) => c.author_id),
  ]);
  const name = (id: string) => people.get(id)?.username ?? 'deleted account';

  const preview = (type: ReportRow['target_type'], id: string) => {
    if (type === 'review') {
      const r = reviewRows.find((x) => x.id === id);
      return r ? { title: `${r.rating}★ review of @${name(r.business_id)} by @${name(r.author_id)}`, body: r.text, hidden: r.status === 'hidden', link: `/u/${name(r.business_id)}` } : null;
    }
    if (type === 'post') {
      const p = postRows.find((x) => x.id === id);
      return p ? { title: `Post by @${name(p.author_id)}`, body: p.caption, image: p.media[0]?.type === 'image' ? p.media[0].url : null, link: `/u/${name(p.author_id)}` } : null;
    }
    if (type === 'comment') {
      const c = commentRows.find((x) => x.id === id);
      return c ? { title: `Comment by @${name(c.author_id)}`, body: c.text, link: `/u/${name(c.author_id)}` } : null;
    }
    const u = userRows.find((x) => x.id === id);
    return u ? { title: `Account @${u.username} (${u.full_name})`, body: u.bio ?? '', link: `/u/${u.username}` } : null;
  };

  const items = [...groups.values()]
    .map((g) => ({
      key: `${g.targetType}:${g.targetId}`,
      reportId: g.reports[0].id,
      targetType: g.targetType,
      targetId: g.targetId,
      count: g.reports.length,
      reasons: [...new Set(g.reports.map((r) => r.reason))],
      details: g.reports.filter((r) => r.details).map((r) => ({ by: name(r.reporter_id), text: r.details! })).slice(0, 5),
      firstReportedAt: g.reports[0].created_at,
      preview: preview(g.targetType, g.targetId),
    }))
    .sort((a, b) => b.count - a.count || a.firstReportedAt.localeCompare(b.firstReportedAt));
  return ok({ items });
});
