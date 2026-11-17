import { z } from 'zod';
import { db, must } from '@/lib/server/db';
import { badRequest, ok, route } from '@/lib/server/http';

const query = z.object({
  category: z.enum(['agency', 'stay_food']).default('stay_food'),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

interface Row {
  rank: number;
  score: number;
  bayes_rating: number;
  review_count: number;
  verified_count: number;
  response_rate: number;
  computed_at: string;
  users: {
    username: string;
    avatar_url: string | null;
    business_profiles: { business_name: string; business_type: 'agency' | 'hotel' | 'restaurant'; address: string } | null;
  } | null;
}

/** Leaderboard of verified businesses (refreshed hourly by pg_cron; formula in docs/RANKINGS.md). */
export const GET = route(async (req) => {
  const parsed = query.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!parsed.success) throw badRequest('Invalid query.');
  const rows = must(
    await db()
      .from('business_rankings')
      .select(
        'rank, score, bayes_rating, review_count, verified_count, response_rate, computed_at, users!business_rankings_business_id_fkey(username, avatar_url, business_profiles!business_profiles_user_id_fkey(business_name, business_type, address))',
      )
      .eq('category', parsed.data.category)
      .order('rank')
      .limit(parsed.data.limit),
  ) as unknown as Row[];

  return ok({
    computedAt: rows[0]?.computed_at ?? null,
    businesses: rows
      .filter((r) => r.users?.business_profiles)
      .map((r) => ({
        rank: r.rank,
        username: r.users!.username,
        avatarUrl: r.users!.avatar_url,
        name: r.users!.business_profiles!.business_name,
        businessType: r.users!.business_profiles!.business_type,
        address: r.users!.business_profiles!.address,
        rating: Math.round(r.bayes_rating * 10) / 10,
        reviewCount: r.review_count,
        verifiedReviews: r.verified_count,
        responseRate: Math.round(r.response_rate * 100),
        score: Math.round(r.score * 1000) / 1000,
      })),
  });
});
