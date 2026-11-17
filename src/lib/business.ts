/**
 * Business-profile rules shared by the browser and the server.
 */
import type { BusinessKind } from './account-types';

export const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export type Day = (typeof DAYS)[number];
export const DAY_LABELS: Record<Day, string> = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };

/** "HH:MM" pairs per day. A missing or empty day means closed. Close < open means past midnight. */
export type OpeningHours = Partial<Record<Day, [string, string][]>>;

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

/** Day key and minutes-since-midnight for a moment in a given IANA time zone. */
function localNow(now: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const day = get('weekday').toLowerCase().slice(0, 3) as Day;
  return { day, minutes: Number(get('hour')) * 60 + Number(get('minute')) };
}

/**
 * Open right now? Handles intervals that run past midnight (e.g. 18:00–02:00).
 * Returns null when the business hasn't set any hours.
 */
export function isOpenNow(hours: OpeningHours, now = new Date(), timeZone = 'Asia/Kolkata'): boolean | null {
  if (!DAYS.some((d) => (hours[d] ?? []).length > 0)) return null;
  const { day, minutes } = localNow(now, timeZone);
  const yesterday = DAYS[(DAYS.indexOf(day) + 6) % 7];
  for (const [open, close] of hours[day] ?? []) {
    const o = toMinutes(open);
    const c = toMinutes(close);
    if (c > o ? minutes >= o && minutes < c : minutes >= o) return true;
  }
  // Yesterday's late interval spilling into today.
  for (const [open, close] of hours[yesterday] ?? []) {
    const o = toMinutes(open);
    const c = toMinutes(close);
    if (c <= o && minutes < c) return true;
  }
  return false;
}

export const formatHours = (intervals: [string, string][] | undefined) =>
  intervals && intervals.length ? intervals.map(([o, c]) => `${o}–${c}`).join(', ') : 'Closed';

export const CTA_KINDS = ['enquire', 'book', 'call', 'whatsapp', 'directions', 'website'] as const;
export type CtaKind = (typeof CTA_KINDS)[number];

export const PRICE_RANGE_LABELS = ['', '₹ Budget', '₹₹ Moderate', '₹₹₹ Premium', '₹₹₹₹ Luxury'] as const;

export const OFFERING_KINDS = ['package', 'room', 'menu_item', 'service'] as const;
export type OfferingKind = (typeof OFFERING_KINDS)[number];

/** What each business type lists, and what it's called. */
export const OFFERINGS_FOR: Record<BusinessKind, { kinds: OfferingKind[]; heading: string; noun: string; unit: string }> = {
  agency: { kinds: ['package', 'service'], heading: 'Packages', noun: 'package', unit: 'per person' },
  hotel: { kinds: ['room', 'service'], heading: 'Rooms', noun: 'room', unit: 'per night' },
  restaurant: { kinds: ['menu_item', 'service'], heading: 'Menu', noun: 'dish', unit: 'per plate' },
};
export const OFFERING_KIND_LABEL: Record<OfferingKind, string> = { package: 'Package', room: 'Room', menu_item: 'Menu item', service: 'Service' };

export const AMENITIES: Record<BusinessKind, string[]> = {
  agency: ['Custom itineraries', 'Airport pickup', 'Visa help', 'Group tours', 'Local guides', 'Travel insurance', 'EMI options', '24×7 support'],
  hotel: ['Free Wi-Fi', 'Parking', 'Breakfast included', 'Air conditioning', 'Pool', 'Sea view', 'Pet friendly', 'Wheelchair accessible', 'Airport pickup', 'Restaurant', 'Room service', 'Laundry'],
  restaurant: ['Vegetarian options', 'Vegan options', 'Jain food', 'Outdoor seating', 'Air conditioning', 'Parking', 'Takeaway', 'Home delivery', 'Family friendly', 'Wheelchair accessible', 'Card payments', 'UPI'],
};

/** Shows a price like "₹2,500–₹4,000 per night". */
export function formatPrice(from: number | null, to: number | null, unit: string | null): string | null {
  if (from === null) return null;
  const inr = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
  const range = to !== null && to > from ? `${inr(from)}–${inr(to)}` : from === 0 ? 'Free' : `${to === null ? 'from ' : ''}${inr(from)}`;
  return unit && from !== 0 ? `${range} ${unit}` : range;
}

/**
 * Outbound link with UTM tags, so the business can see Travora traffic in its own
 * analytics (Google Analytics etc.) as well as in Travora's dashboard.
 */
export function withUtm(url: string, campaign: string): string {
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return url;
    u.searchParams.set('utm_source', 'travora');
    u.searchParams.set('utm_medium', 'referral');
    u.searchParams.set('utm_campaign', campaign);
    return u.toString();
  } catch {
    return url;
  }
}

/** wa.me link: digits only, Indian numbers without a country code get +91. */
export function whatsappLink(phone: string, text?: string): string {
  let digits = phone.replace(/\D/g, '');
  if (digits.length === 10) digits = `91${digits}`;
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}

/** Offer still running at `now`? */
export const offerIsLive = (o: { startsAt: string; endsAt: string }, now = Date.now()) =>
  new Date(o.startsAt).getTime() <= now && new Date(o.endsAt).getTime() > now;

/** "Ends within 24 hours", "Ends in 3 days". */
export function endsIn(endsAt: string, now = Date.now()): string {
  const days = Math.ceil((new Date(endsAt).getTime() - now) / 86_400_000);
  if (days <= 0) return 'Ended';
  if (days === 1) return 'Ends within 24 hours';
  return `Ends in ${days} days`;
}
