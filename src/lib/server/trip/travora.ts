import 'server-only';
import { haversineKm } from '@/lib/trip/geo';
import type { CatalogKind, CatalogPlace } from '@/lib/trip/catalog';
import { toOsmText, fromBusinessHours } from '@/lib/trip/opening-hours';
import { db, must } from '../db';

/**
 * Travora businesses near a stop, for the planner. Only **verified** businesses with a map pin
 * are included (pending, rejected or revoked ones are left out). Ratings are the real average of
 * visible reviews; rank comes from the hourly leaderboard. Nothing is invented: a business with
 * no reviews shows no rating, and availability is never claimed.
 */

const RADIUS_KM = 30;
const KIND: Record<'agency' | 'hotel' | 'restaurant', CatalogKind> = { agency: 'agency', hotel: 'stay', restaurant: 'food' };

interface Row {
  user_id: string;
  business_type: 'agency' | 'hotel' | 'restaurant';
  business_name: string;
  address: string;
  latitude: number;
  longitude: number;
  website_url: string | null;
  price_range: number | null;
  opening_hours: Record<string, [string, string][]> | null;
  description: string | null;
  users: { username: string } | null;
}

export async function travoraBusinesses(center: { lat: number; lon: number }, stopIndex: number): Promise<CatalogPlace[]> {
  // A bounding box first (cheap, indexed columns), then exact distance.
  const dLat = RADIUS_KM / 111;
  const dLon = RADIUS_KM / (111 * Math.max(0.2, Math.cos((center.lat * Math.PI) / 180)));
  const rows = must(
    await db()
      .from('business_profiles')
      .select('user_id, business_type, business_name, address, latitude, longitude, website_url, price_range, opening_hours, description, users!business_profiles_user_id_fkey(username)')
      .eq('verification_status', 'verified')
      .gte('latitude', center.lat - dLat)
      .lte('latitude', center.lat + dLat)
      .gte('longitude', center.lon - dLon)
      .lte('longitude', center.lon + dLon)
      .limit(60),
  ) as unknown as Row[];

  const nearby = rows
    .filter((r) => r.users?.username && haversineKm(center, { lat: r.latitude, lon: r.longitude }) <= RADIUS_KM)
    .slice(0, 30);
  if (nearby.length === 0) return [];
  const ids = nearby.map((r) => r.user_id);

  const [reviews, ranks, offerings] = await Promise.all([
    db().from('reviews').select('business_id, rating').in('business_id', ids).eq('status', 'visible'),
    db().from('business_rankings').select('business_id, rank').in('business_id', ids),
    db().from('business_offerings').select('business_id, kind, price_from, price_unit').in('business_id', ids).eq('is_active', true).not('price_from', 'is', null),
  ]);
  const stats = new Map<string, { sum: number; n: number }>();
  for (const r of (must(reviews) ?? []) as { business_id: string; rating: number }[]) {
    const s = stats.get(r.business_id) ?? { sum: 0, n: 0 };
    s.sum += r.rating;
    s.n++;
    stats.set(r.business_id, s);
  }
  const rankOf = new Map(((must(ranks) ?? []) as { business_id: string; rank: number }[]).map((r) => [r.business_id, r.rank]));
  const cheapest = new Map<string, { amount: number; unit: string | null }>();
  for (const o of (must(offerings) ?? []) as { business_id: string; kind: string; price_from: number; price_unit: string | null }[]) {
    const biz = nearby.find((b) => b.user_id === o.business_id)!;
    // For stays only room prices make a nightly cost; packages and menu items are shown as "from".
    if (biz.business_type === 'hotel' && o.kind !== 'room') continue;
    const prev = cheapest.get(o.business_id);
    if (!prev || Number(o.price_from) < prev.amount) cheapest.set(o.business_id, { amount: Number(o.price_from), unit: o.price_unit });
  }

  const retrievedAt = new Date().toISOString();
  return nearby.map((r) => {
    const s = stats.get(r.user_id);
    const hours = fromBusinessHours(r.opening_hours as never);
    const username = r.users!.username;
    return {
      catalogId: '',
      kind: KIND[r.business_type],
      stopIndex,
      name: r.business_name,
      lat: r.latitude,
      lon: r.longitude,
      category: r.business_type === 'hotel' ? 'hotel' : r.business_type === 'restaurant' ? 'restaurant' : 'travel agency',
      address: r.address,
      website: r.website_url ?? undefined,
      openingHours: hours ? toOsmText(hours) : undefined,
      description: r.description?.slice(0, 200) ?? undefined,
      distanceKm: Math.round(haversineKm(center, { lat: r.latitude, lon: r.longitude }) * 10) / 10,
      priceFrom: cheapest.get(r.user_id),
      travora: {
        username,
        businessName: r.business_name,
        businessType: r.business_type,
        verified: true,
        rating: s ? Math.round((s.sum / s.n) * 10) / 10 : null,
        reviewCount: s?.n ?? 0,
        rank: rankOf.get(r.user_id) ?? null,
        priceRange: r.price_range,
      },
      source: {
        provider: 'travora',
        recordId: username,
        url: `/u/${username}`,
        retrievedAt,
        status: 'verified',
        fields: ['name', 'location', 'address', ...(hours ? ['opening_hours'] : []), ...(s ? ['rating'] : [])],
      },
    };
  });
}

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();

/** Does an agency's destination name match this stop? ("Coorg" matches "Coorg, Karnataka"). */
export function servesStop(destinations: string[], stopLabel: string): boolean {
  const parts = stopLabel.split(',').slice(0, 3).map(norm).filter((p) => p.length >= 3 && !/\d/.test(p));
  return destinations.some((d) => {
    const n = norm(d);
    return n.length >= 3 && parts.some((p) => p === n || p.startsWith(`${n} `) || n.startsWith(`${p} `));
  });
}

/**
 * Verified travel agencies that say they run trips to this stop (their "destinations"), wherever
 * their office is. Shown alongside the plan, never inserted as stops.
 */
export async function travoraAgenciesServing(stop: { label: string; lat: number; lon: number }, stopIndex: number): Promise<CatalogPlace[]> {
  const rows = must(
    await db()
      .from('business_profiles')
      .select('user_id, business_name, address, latitude, longitude, website_url, price_range, description, destinations, users!business_profiles_user_id_fkey(username)')
      .eq('business_type', 'agency')
      .eq('verification_status', 'verified')
      .neq('destinations', '{}')
      .limit(500),
  ) as unknown as (Omit<Row, 'business_type' | 'opening_hours'> & { destinations: string[] })[];
  const matching = rows.filter((r) => r.users?.username && servesStop(r.destinations, stop.label)).slice(0, 8);
  if (!matching.length) return [];
  const ids = matching.map((r) => r.user_id);
  const [reviews, ranks] = await Promise.all([
    db().from('reviews').select('business_id, rating').in('business_id', ids).eq('status', 'visible'),
    db().from('business_rankings').select('business_id, rank').in('business_id', ids),
  ]);
  const stats = new Map<string, { sum: number; n: number }>();
  for (const r of (must(reviews) ?? []) as { business_id: string; rating: number }[]) {
    const s = stats.get(r.business_id) ?? { sum: 0, n: 0 };
    s.sum += r.rating;
    s.n++;
    stats.set(r.business_id, s);
  }
  const rankOf = new Map(((must(ranks) ?? []) as { business_id: string; rank: number }[]).map((r) => [r.business_id, r.rank]));
  const retrievedAt = new Date().toISOString();
  return matching.map((r) => {
    const s = stats.get(r.user_id);
    const username = r.users!.username;
    return {
      catalogId: '',
      kind: 'agency' as const,
      stopIndex,
      name: r.business_name,
      lat: r.latitude,
      lon: r.longitude,
      category: 'travel agency',
      address: r.address,
      website: r.website_url ?? undefined,
      description: r.description?.slice(0, 200) ?? undefined,
      distanceKm: Math.round(haversineKm(stop, { lat: r.latitude, lon: r.longitude }) * 10) / 10,
      travora: {
        username,
        businessName: r.business_name,
        businessType: 'agency' as const,
        verified: true,
        rating: s ? Math.round((s.sum / s.n) * 10) / 10 : null,
        reviewCount: s?.n ?? 0,
        rank: rankOf.get(r.user_id) ?? null,
        priceRange: r.price_range,
      },
      source: { provider: 'travora' as const, recordId: username, url: `/u/${username}`, retrievedAt, status: 'verified' as const, fields: ['name', 'destinations'] },
    };
  });
}
