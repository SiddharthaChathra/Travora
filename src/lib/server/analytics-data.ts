import 'server-only';
import { db, must } from './db';
import { aggregateAnalytics, type EventRow } from '@/lib/analytics';
import { ageBand } from '@/lib/demographics';

const EVENT_CAP = 50_000;

/** Loads and aggregates a business's analytics for the last `days` days. */
export async function loadAnalytics(businessId: string, days: number) {
  const me = { userId: businessId };
  const now = new Date();
  const since = new Date(now.getTime() - days * 86_400_000).toISOString();
  const previousSince = new Date(now.getTime() - 2 * days * 86_400_000).toISOString();

  const [events, previousEvents, follows, followersTotal, enquiries, reviews, posts] = await Promise.all([
    db().from('business_events').select('type, detail, post_id, viewer_key, viewer_country, viewer_age_band, viewer_gender, created_at').eq('business_id', me.userId).gte('created_at', since).limit(EVENT_CAP),
    db().from('business_events').select('type, detail, post_id, viewer_key, viewer_country, created_at').eq('business_id', me.userId).gte('created_at', previousSince).lt('created_at', since).in('type', ['profile_view', 'promo_impression']).limit(EVENT_CAP),
    db().from('follows').select('created_at, users!follows_follower_id_fkey(country, birth_year, gender)').eq('following_id', me.userId).eq('status', 'accepted').gte('created_at', since).limit(10_000),
    db().from('follows').select('follower_id', { count: 'exact', head: true }).eq('following_id', me.userId).eq('status', 'accepted'),
    db().from('enquiries').select('status, created_at, replied_at').eq('business_id', me.userId).gte('created_at', since).limit(10_000),
    db().from('reviews').select('rating, created_at').eq('business_id', me.userId).eq('status', 'visible').gte('created_at', new Date(now.getTime() - 200 * 86_400_000).toISOString()).limit(10_000),
    db().from('posts').select('id, caption, created_at, likes_count, comments_count, promoted_until').eq('author_id', me.userId).order('created_at', { ascending: false }).limit(12),
  ]);
  if (followersTotal.error) throw followersTotal.error;

  const postRows = must(posts) as { id: string; caption: string; created_at: string; likes_count: number; comments_count: number; promoted_until: string | null }[];
  const saves = postRows.length
    ? (must(await db().from('post_saves').select('post_id').in('post_id', postRows.map((p) => p.id)).limit(50_000)) as { post_id: string }[])
    : [];
  const savesByPost = new Map<string, number>();
  for (const s of saves) savesByPost.set(s.post_id, (savesByPost.get(s.post_id) ?? 0) + 1);

  const analytics = aggregateAnalytics({
    days,
    now,
    events: must(events) as EventRow[],
    previousEvents: must(previousEvents) as EventRow[],
    follows: (must(follows) as unknown as { created_at: string; users: { country: string | null; birth_year: number | null; gender: string | null } | null }[]).map((f) => ({
      created_at: f.created_at,
      country: f.users?.country ?? null,
      ageBand: ageBand(f.users?.birth_year),
      gender: f.users?.gender ?? null,
    })),
    followersTotal: followersTotal.count ?? 0,
    enquiries: must(enquiries) as { status: string; created_at: string; replied_at: string | null }[],
    reviews: must(reviews) as { rating: number; created_at: string }[],
    posts: postRows.map((p) => ({
      id: p.id,
      caption: p.caption,
      created_at: p.created_at,
      likes: p.likes_count,
      comments: p.comments_count,
      saves: savesByPost.get(p.id) ?? 0,
      promoted: !!p.promoted_until && new Date(p.promoted_until) > now,
    })),
  });
  return { analytics, truncated: (must(events) as unknown[]).length >= EVENT_CAP };
}
