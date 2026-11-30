/**
 * Business analytics aggregation (pure, unit-tested). The API loads raw rows for the
 * period and this turns them into the dashboard's numbers and daily series.
 */

export interface EventRow {
  type: string;
  detail: string | null;
  post_id: string | null;
  viewer_key: string | null;
  viewer_country: string | null;
  viewer_age_band?: string | null;
  viewer_gender?: string | null;
  created_at: string;
}

export interface AnalyticsInput {
  days: number;
  now: Date;
  events: EventRow[];
  /** Events from the previous period of the same length, for "vs previous period". */
  previousEvents: EventRow[];
  follows: { created_at: string; country: string | null; ageBand?: string | null; gender?: string | null }[];
  followersTotal: number;
  enquiries: { status: string; created_at: string; replied_at: string | null }[];
  reviews: { rating: number; created_at: string }[];
  posts: { id: string; caption: string; created_at: string; likes: number; comments: number; saves: number; promoted: boolean }[];
}

import { AGE_BANDS, GENDERS, MIN_GROUP_SIZE } from './demographics';

const dayKey = (d: Date | string) => new Date(d).toISOString().slice(0, 10);

/** Every day in the period, oldest first, as YYYY-MM-DD (UTC). */
export function periodDays(days: number, now: Date): string[] {
  const out: string[] = [];
  for (let i = days - 1; i >= 0; i--) out.push(dayKey(new Date(now.getTime() - i * 86_400_000)));
  return out;
}

function series(rows: { created_at: string }[], days: string[]) {
  const counts = new Map(days.map((d) => [d, 0]));
  for (const r of rows) {
    const k = dayKey(r.created_at);
    if (counts.has(k)) counts.set(k, counts.get(k)! + 1);
  }
  return days.map((d) => ({ date: d, value: counts.get(d)! }));
}

const pctChange = (now: number, before: number) => (before === 0 ? (now === 0 ? 0 : null) : Math.round(((now - before) / before) * 100));

/**
 * Share of people per group. Nothing is shown until at least MIN_GROUP_SIZE people have shared
 * this detail, so a business can't work out who a single visitor or follower is.
 */
export function breakdown(values: (string | null | undefined)[], order?: readonly string[], limit = 6) {
  const counts = new Map<string, number>();
  let known = 0;
  for (const v of values) {
    if (!v) continue;
    known++;
    counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  const enough = known >= MIN_GROUP_SIZE;
  const entries = order ? order.filter((k) => counts.has(k)).map((k) => [k, counts.get(k)!] as const) : [...counts.entries()].sort((x, y) => y[1] - x[1]);
  return {
    known,
    unknown: values.length - known,
    enough,
    items: enough ? entries.slice(0, limit).map(([label, count]) => ({ label, count, share: Math.round((count / known) * 100) })) : [],
  };
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export function aggregateAnalytics(input: AnalyticsInput) {
  const days = periodDays(input.days, input.now);
  const of = (rows: EventRow[], type: string) => rows.filter((e) => e.type === type);

  const views = of(input.events, 'profile_view');
  const promoImpressions = of(input.events, 'promo_impression');
  const reachKeys = new Set([...views, ...promoImpressions].map((e) => e.viewer_key).filter(Boolean));
  const previousReach = new Set(
    [...of(input.previousEvents, 'profile_view'), ...of(input.previousEvents, 'promo_impression')].map((e) => e.viewer_key).filter(Boolean),
  );

  const ctaClicks = of(input.events, 'cta_click');
  const ctaByKind: Record<string, number> = {};
  for (const c of ctaClicks) ctaByKind[c.detail ?? 'other'] = (ctaByKind[c.detail ?? 'other'] ?? 0) + 1;

  const websiteClicks = of(input.events, 'website_click').length;
  const promoClicks = of(input.events, 'promo_click').length;

  const replyHours = input.enquiries
    .filter((e) => e.replied_at)
    .map((e) => (new Date(e.replied_at!).getTime() - new Date(e.created_at).getTime()) / 3_600_000);

  // Reviews by month (last 6 months, including this one).
  const months: string[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(Date.UTC(input.now.getUTCFullYear(), input.now.getUTCMonth() - i, 1));
    months.push(d.toISOString().slice(0, 7));
  }
  const reviewTrend = months.map((m) => {
    const rs = input.reviews.filter((r) => r.created_at.slice(0, 7) === m);
    return { month: m, count: rs.length, average: rs.length ? Math.round((rs.reduce((t, r) => t + r.rating, 0) / rs.length) * 10) / 10 : null };
  });

  // Per-post interactions; impressions are only known for promoted posts (promo_impression events).
  const impressionsByPost = new Map<string, number>();
  for (const e of promoImpressions) if (e.post_id) impressionsByPost.set(e.post_id, (impressionsByPost.get(e.post_id) ?? 0) + 1);
  const posts = input.posts.map((p) => {
    const interactions = p.likes + p.comments + p.saves;
    const impressions = impressionsByPost.get(p.id) ?? null;
    return { ...p, interactions, impressions, engagementRate: impressions ? Math.round((interactions / impressions) * 1000) / 10 : null };
  });

  return {
    days: input.days,
    totals: {
      profileViews: views.length,
      profileViewsChange: pctChange(views.length, of(input.previousEvents, 'profile_view').length),
      reach: reachKeys.size,
      reachChange: pctChange(reachKeys.size, previousReach.size),
      impressions: views.length + promoImpressions.length,
      followers: input.followersTotal,
      newFollowers: input.follows.length,
      ctaClicks: ctaClicks.length,
      enquiries: input.enquiries.length,
      websiteClicks,
      promoClicks,
      aiPlanAppearances: of(input.events, 'ai_plan_appearance').length,
      medianReplyHours: median(replyHours) === null ? null : Math.round(median(replyHours)! * 10) / 10,
      repliedShare: input.enquiries.length ? Math.round((replyHours.length / input.enquiries.length) * 100) : null,
    },
    series: {
      profileViews: series(views, days),
      newFollowers: series(input.follows, days),
      enquiries: series(input.enquiries, days),
    },
    ctaByKind,
    enquiriesByStatus: input.enquiries.reduce<Record<string, number>>((acc, e) => ({ ...acc, [e.status]: (acc[e.status] ?? 0) + 1 }), {}),
    reviewTrend,
    posts,
    // Demographics count people (one per anonymous viewer key), not page views.
    audience: (() => {
      const people = new Map<string, EventRow>();
      for (const v of views) if (v.viewer_key && !people.has(v.viewer_key)) people.set(v.viewer_key, v);
      const viewers = [...people.values()];
      const genderOrder = GENDERS.map(([g]) => g);
      return {
        viewers: {
          countries: breakdown(viewers.map((v) => v.viewer_country)),
          ageBands: breakdown(viewers.map((v) => v.viewer_age_band), AGE_BANDS),
          genders: breakdown(viewers.map((v) => v.viewer_gender), genderOrder),
        },
        followers: {
          countries: breakdown(input.follows.map((f) => f.country)),
          ageBands: breakdown(input.follows.map((f) => f.ageBand), AGE_BANDS),
          genders: breakdown(input.follows.map((f) => f.gender), genderOrder),
        },
      };
    })(),
  };
}
export type Analytics = ReturnType<typeof aggregateAnalytics>;
