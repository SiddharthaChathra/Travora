import 'server-only';
import { db, must } from './db';
import { loadAuthors } from './social';
import type { ReviewRow } from './business';

export async function toClientReviews(rows: ReviewRow[], viewerId: string | null) {
  const authors = await loadAuthors(rows.map((r) => r.author_id));
  return rows.map((r) => ({
    id: r.id,
    rating: r.rating,
    text: r.text,
    photos: r.photos,
    visitedOn: r.visited_on,
    isVerifiedVisit: r.is_verified_visit,
    reply: r.reply,
    repliedAt: r.replied_at,
    hidden: r.status === 'hidden',
    createdAt: r.created_at,
    edited: new Date(r.updated_at).getTime() - new Date(r.created_at).getTime() > 60_000,
    author: authors.get(r.author_id) ?? null,
    mine: viewerId === r.author_id,
  }));
}

/** A completed enquiry between this traveller and business makes the review a verified visit. */
export async function completedEnquiryId(businessId: string, travellerId: string): Promise<string | null> {
  const row = must(
    await db()
      .from('enquiries')
      .select('id')
      .eq('business_id', businessId)
      .eq('traveller_id', travellerId)
      .eq('status', 'completed')
      .order('completed_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ) as { id: string } | null;
  return row?.id ?? null;
}
