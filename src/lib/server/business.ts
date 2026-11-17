import 'server-only';
import { createHmac } from 'crypto';
import type { NextRequest } from 'next/server';
import { db, must } from './db';
import { forbidden, notFound } from './http';
import { deviceIdFrom, requireUser } from './auth';
import { serverEnv } from './env';
import { firstInWindow } from './rate-limit';
import { isOwnMediaUrl } from './storage';
import { badRequest } from './http';
import { ageBand } from '@/lib/demographics';

export type BusinessType = 'agency' | 'hotel' | 'restaurant';

/** The signed-in user, who must be a business account. */
export async function requireBusiness(req: NextRequest) {
  const me = requireUser(req);
  const row = must(await db().from('business_profiles').select('business_type, verification_status').eq('user_id', me.userId).maybeSingle()) as
    | { business_type: BusinessType; verification_status: string }
    | null;
  if (!row) throw forbidden('Only business accounts can do this.');
  return { userId: me.userId, businessType: row.business_type, verificationStatus: row.verification_status };
}

/** Looks up a business account by username (404 for travellers or unknown names). */
export async function findBusiness(username: string) {
  const user = must(await db().from('users').select('id, username, role').eq('username', username.toLowerCase()).maybeSingle()) as
    | { id: string; username: string; role: string }
    | null;
  if (!user || user.role !== 'business') throw notFound('Business not found.');
  return user;
}

/** Media attached to business content must be files we stored (validated, EXIF-stripped). */
export function assertOwnMedia(items: { url: string }[] | undefined) {
  if (items?.some((m) => !isOwnMediaUrl(m.url))) throw badRequest('Please upload photos through Travora.');
}

// ---------------------------------------------------------------- row → client shapes
export interface OfferingRow {
  id: string; business_id: string; kind: 'package' | 'room' | 'menu_item' | 'service'; title: string; description: string;
  price_from: string | number | null; price_to: string | number | null; price_unit: string | null; duration_days: number | null;
  photos: { url: string; type: 'image' }[]; is_active: boolean; sort_order: number; created_at: string;
}
const num = (v: string | number | null) => (v === null ? null : Number(v));
export const toOffering = (r: OfferingRow) => ({
  id: r.id, kind: r.kind, title: r.title, description: r.description,
  priceFrom: num(r.price_from), priceTo: num(r.price_to), priceUnit: r.price_unit, durationDays: r.duration_days,
  photos: r.photos, isActive: r.is_active, sortOrder: r.sort_order,
});

export interface OfferRow {
  id: string; business_id: string; title: string; description: string; discount_label: string | null; code: string | null;
  offering_id: string | null; starts_at: string; ends_at: string; created_at: string;
}
export const toOffer = (r: OfferRow) => ({
  id: r.id, title: r.title, description: r.description, discountLabel: r.discount_label, code: r.code,
  offeringId: r.offering_id, startsAt: r.starts_at, endsAt: r.ends_at,
});

export interface ReviewRow {
  id: string; business_id: string; author_id: string; rating: number; text: string; photos: { url: string; type: 'image' }[];
  visited_on: string | null; is_verified_visit: boolean; reply: string | null; replied_at: string | null; status: string;
  created_at: string; updated_at: string;
}

export interface EnquiryRow {
  id: string; business_id: string; traveller_id: string; offering_id: string | null; offer_id: string | null;
  travel_date: string | null; nights: number | null; adults: number; children: number; message: string; contact_phone: string | null;
  status: 'new' | 'replied' | 'completed' | 'declined'; business_reply: string | null; replied_at: string | null; completed_at: string | null; created_at: string;
}
export const toEnquiry = (r: EnquiryRow) => ({
  id: r.id, offeringId: r.offering_id, offerId: r.offer_id, travelDate: r.travel_date, nights: r.nights,
  adults: r.adults, children: r.children, message: r.message, contactPhone: r.contact_phone, status: r.status,
  reply: r.business_reply, repliedAt: r.replied_at, completedAt: r.completed_at, createdAt: r.created_at,
});

// ---------------------------------------------------------------- analytics
/**
 * Anonymous, per-day viewer key: an HMAC of (viewer, business, date) with a server secret.
 * It lets us count unique viewers (reach) without storing who they are, and the same person
 * can't be linked across businesses or days.
 */
export function viewerKey(req: NextRequest, businessId: string, viewerId: string | null): string {
  const who = viewerId ?? deviceIdFrom(req) ?? req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'anon';
  const day = new Date().toISOString().slice(0, 10);
  return createHmac('sha256', serverEnv().JWT_SECRET).update(`viewer|${who}|${businessId}|${day}`).digest('hex').slice(0, 32);
}

type EventType = 'profile_view' | 'cta_click' | 'offering_view' | 'offer_view' | 'promo_impression' | 'promo_click' | 'website_click' | 'ai_plan_appearance';

/** Records an analytics event. Never throws: analytics must not break the page. */
export async function recordEvent(
  businessId: string,
  type: EventType,
  opts: { detail?: string; postId?: string; viewerKey?: string; viewerCountry?: string | null; viewerAgeBand?: string | null; viewerGender?: string | null } = {},
) {
  const { error } = await db().from('business_events').insert({
    business_id: businessId,
    type,
    detail: opts.detail ?? null,
    post_id: opts.postId ?? null,
    viewer_key: opts.viewerKey ?? null,
    viewer_country: opts.viewerCountry ?? null,
    viewer_age_band: opts.viewerAgeBand ?? null,
    viewer_gender: opts.viewerGender ?? null,
  });
  if (error) console.error('[business-events] insert failed:', error.message);
}

/** Counts a profile view at most once per viewer per 30 minutes. Owners viewing themselves don't count. */
export async function recordProfileView(req: NextRequest, businessId: string, viewerId: string | null) {
  if (viewerId === businessId) return;
  const key = viewerKey(req, businessId, viewerId);
  if (!(await firstInWindow(`pv:${key}`, 30 * 60))) return;
  // Only the groups are stored (country, age band, gender), never who the viewer is.
  type Viewer = { country: string | null; birth_year: number | null; gender: string | null };
  let viewer: Viewer | null = null;
  if (viewerId) {
    viewer = must(await db().from('users').select('country, birth_year, gender').eq('id', viewerId).maybeSingle()) as Viewer | null;
  }
  await recordEvent(businessId, 'profile_view', {
    viewerKey: key,
    viewerCountry: viewer?.country ?? null,
    viewerAgeBand: ageBand(viewer?.birth_year),
    viewerGender: viewer?.gender ?? null,
  });
}
