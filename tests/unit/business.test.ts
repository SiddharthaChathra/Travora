import { describe, expect, it } from 'vitest';
import { endsIn, formatPrice, isOpenNow, offerIsLive, whatsappLink, withUtm } from '@/lib/business';
import { reviewOutcome, statusAfterEdit } from '@/lib/verification';
import { aggregateAnalytics, breakdown, periodDays } from '@/lib/analytics';
import { ageBand, birthYearOptions } from '@/lib/demographics';
import { profileUpdateSchema, signupSchema } from '@/lib/validations';
import { interleave, promoSlotsFor } from '@/lib/server/promotions';
import { enquirySchema, offerSchema, offeringSchema, openingHoursSchema, reviewSchema } from '@/lib/validations';

// 2026-11-18 is a Wednesday. 10:30 IST = 05:00 UTC.
const wedMorningIST = new Date('2026-11-18T05:00:00Z');
const wedLateIST = new Date('2026-11-18T20:00:00Z'); // 01:30 IST Thursday

describe('opening hours', () => {
  it('knows when a business is open in India time', () => {
    expect(isOpenNow({ wed: [['09:00', '18:00']] }, wedMorningIST)).toBe(true);
    expect(isOpenNow({ wed: [['11:00', '18:00']] }, wedMorningIST)).toBe(false);
  });
  it('handles intervals past midnight', () => {
    // Wednesday 18:00–02:00 is still open at 01:30 on Thursday.
    expect(isOpenNow({ wed: [['18:00', '02:00']] }, wedLateIST)).toBe(true);
    expect(isOpenNow({ wed: [['18:00', '01:00']] }, wedLateIST)).toBe(false);
  });
  it('returns null when no hours are set', () => {
    expect(isOpenNow({}, wedMorningIST)).toBeNull();
  });
  it('rejects malformed hours', () => {
    expect(openingHoursSchema.safeParse({ mon: [['9:00', '18:00']] }).success).toBe(false);
    expect(openingHoursSchema.safeParse({ funday: [['09:00', '18:00']] }).success).toBe(false);
    expect(openingHoursSchema.safeParse({ mon: [['09:00', '13:00'], ['17:00', '23:30']] }).success).toBe(true);
  });
});

describe('formatting and links', () => {
  it('formats Indian prices', () => {
    expect(formatPrice(2500, 4000, 'per night')).toBe('₹2,500–₹4,000 per night');
    expect(formatPrice(150000, null, 'per person')).toBe('from ₹1,50,000 per person');
    expect(formatPrice(0, null, 'per person')).toBe('Free');
    expect(formatPrice(null, null, null)).toBeNull();
  });
  it('tags outbound links with UTM and refuses non-web links', () => {
    const u = new URL(withUtm('https://example.com/rooms?x=1', 'profile'));
    expect(u.searchParams.get('utm_source')).toBe('travora');
    expect(u.searchParams.get('utm_campaign')).toBe('profile');
    expect(u.searchParams.get('x')).toBe('1');
    expect(withUtm('javascript:alert(1)', 'p')).toBe('javascript:alert(1)');
  });
  it('builds WhatsApp links with the Indian country code', () => {
    expect(whatsappLink('98450 12345')).toBe('https://wa.me/919845012345');
    expect(whatsappLink('+91 98450 12345', 'Hi')).toBe('https://wa.me/919845012345?text=Hi');
  });
  it('describes offer expiry', () => {
    const now = Date.parse('2026-11-18T00:00:00Z');
    expect(offerIsLive({ startsAt: '2026-11-17T00:00:00Z', endsAt: '2026-11-20T00:00:00Z' }, now)).toBe(true);
    expect(offerIsLive({ startsAt: '2026-11-19T00:00:00Z', endsAt: '2026-11-20T00:00:00Z' }, now)).toBe(false);
    expect(endsIn('2026-11-21T00:00:00Z', now)).toBe('Ends in 3 days');
    expect(endsIn('2026-11-17T00:00:00Z', now)).toBe('Ended');
  });
});

describe('verification review rules', () => {
  it('approves only pending businesses', () => {
    expect(reviewOutcome('pending', 'approve')).toMatchObject({ ok: true, status: 'verified' });
    expect(reviewOutcome('verified', 'approve').ok).toBe(false);
  });
  it('requires a real reason to reject or revoke', () => {
    expect(reviewOutcome('pending', 'reject', 'no').ok).toBe(false);
    expect(reviewOutcome('pending', 'reject', 'Registration number is invalid.')).toMatchObject({ ok: true, status: 'rejected' });
    expect(reviewOutcome('pending', 'revoke', 'Registration number is invalid.').ok).toBe(false);
    expect(reviewOutcome('verified', 'revoke', 'Licence expired in October.')).toMatchObject({ ok: true, status: 'rejected' });
  });
  it('re-reviews when checked details change', () => {
    expect(statusAfterEdit('rejected', false)).toBe('pending');
    expect(statusAfterEdit('verified', true)).toBe('pending');
    expect(statusAfterEdit('verified', false)).toBe('verified');
    expect(statusAfterEdit('pending', true)).toBe('pending');
  });
});

describe('input rules', () => {
  it('reviews need a rating and at least a sentence; no future visits', () => {
    expect(reviewSchema.safeParse({ rating: 5, text: 'Great' }).success).toBe(false);
    expect(reviewSchema.safeParse({ rating: 6, text: 'Lovely stay, friendly staff.' }).success).toBe(false);
    expect(reviewSchema.safeParse({ rating: 4, text: 'Lovely stay, friendly staff.', visitedOn: '2999-01-01' }).success).toBe(false);
    expect(reviewSchema.safeParse({ rating: 4, text: 'Lovely stay, friendly staff.' }).success).toBe(true);
  });
  it('enquiries need a message and a sensible party; no past dates', () => {
    expect(enquirySchema.safeParse({ message: '' }).success).toBe(false);
    expect(enquirySchema.safeParse({ message: 'Rooms?', adults: 0 }).success).toBe(false);
    expect(enquirySchema.safeParse({ message: 'Rooms?', travelDate: '2000-01-01' }).success).toBe(false);
    expect(enquirySchema.safeParse({ message: 'Rooms for 2?', adults: 2 }).success).toBe(true);
  });
  it('offers must end in the future and within 180 days', () => {
    const day = 86_400_000;
    expect(offerSchema.safeParse({ title: 'Deal', endsAt: new Date(Date.now() - day).toISOString() }).success).toBe(false);
    expect(offerSchema.safeParse({ title: 'Deal', endsAt: new Date(Date.now() + 200 * day).toISOString() }).success).toBe(false);
    expect(offerSchema.safeParse({ title: 'Deal', endsAt: new Date(Date.now() + 7 * day).toISOString() }).success).toBe(true);
  });
  it('price ranges must make sense', () => {
    expect(offeringSchema.safeParse({ kind: 'room', title: 'Deluxe', priceFrom: 3000, priceTo: 2000 }).success).toBe(false);
    expect(offeringSchema.safeParse({ kind: 'room', title: 'Deluxe', priceFrom: 2000, priceTo: 3000 }).success).toBe(true);
  });
});

describe('promoted posts in the feed', () => {
  it('places promotions at fixed slots and never more than one per short page', () => {
    const organic = Array.from({ length: 20 }, (_, i) => `p${i}`);
    expect(promoSlotsFor(20)).toBe(3);
    const mixed = interleave(organic, ['A', 'B', 'C']);
    expect(mixed.indexOf('A')).toBe(3); // after the 3rd organic post
    expect(mixed.indexOf('B')).toBe(12); // 8 organic posts later
    expect(mixed.filter((x) => x.length === 1)).toEqual(['A', 'B', 'C']);
    expect(interleave(['p0', 'p1'], ['A'])).toEqual(['p0', 'p1', 'A']);
    expect(promoSlotsFor(0)).toBe(0);
  });
});

describe('business analytics', () => {
  const now = new Date('2026-11-18T12:00:00Z');
  const ev = (type: string, day: string, extra: Partial<{ detail: string; viewer_key: string; viewer_country: string; post_id: string }> = {}) => ({
    type, detail: null, post_id: null, viewer_key: null, viewer_country: null, created_at: `${day}T10:00:00Z`, ...extra,
  });

  it('counts views, unique reach, clicks and change vs the previous period', () => {
    const a = aggregateAnalytics({
      days: 7,
      now,
      events: [
        ev('profile_view', '2026-11-17', { viewer_key: 'a', viewer_country: 'India' }),
        ev('profile_view', '2026-11-18', { viewer_key: 'a', viewer_country: 'India' }),
        ev('profile_view', '2026-11-18', { viewer_key: 'b' }),
        ev('promo_impression', '2026-11-18', { viewer_key: 'c', post_id: 'post1' }),
        ev('cta_click', '2026-11-18', { detail: 'call' }),
        ev('cta_click', '2026-11-18', { detail: 'call' }),
        ev('website_click', '2026-11-18'),
      ],
      previousEvents: [ev('profile_view', '2026-11-10', { viewer_key: 'z' }), ev('profile_view', '2026-11-10', { viewer_key: 'z' })],
      follows: [{ created_at: '2026-11-18T09:00:00Z', country: 'India' }],
      followersTotal: 12,
      enquiries: [
        { status: 'replied', created_at: '2026-11-17T10:00:00Z', replied_at: '2026-11-17T12:00:00Z' },
        { status: 'new', created_at: '2026-11-18T10:00:00Z', replied_at: null },
      ],
      reviews: [{ rating: 5, created_at: '2026-11-02T00:00:00Z' }, { rating: 4, created_at: '2026-11-10T00:00:00Z' }],
      posts: [{ id: 'post1', caption: 'Sunset deck', created_at: '2026-11-01T00:00:00Z', likes: 3, comments: 1, saves: 0, promoted: true }],
    });
    expect(a.totals.profileViews).toBe(3);
    expect(a.totals.profileViewsChange).toBe(50); // 3 vs 2
    expect(a.totals.reach).toBe(3); // a, b, c
    expect(a.totals.reachChange).toBe(200); // 3 vs 1
    expect(a.totals.impressions).toBe(4);
    expect(a.ctaByKind).toEqual({ call: 2 });
    expect(a.totals.websiteClicks).toBe(1);
    expect(a.totals.medianReplyHours).toBe(2);
    expect(a.totals.repliedShare).toBe(50);
    expect(a.series.profileViews.map((p) => p.value)).toEqual([0, 0, 0, 0, 0, 1, 2]);
    expect(a.reviewTrend.at(-1)).toEqual({ month: '2026-11', count: 2, average: 4.5 });
    expect(a.posts[0].engagementRate).toBe(400); // 4 interactions / 1 impression
    // Two people viewed (a twice, b once); only one shared a country, so nothing is revealed.
    expect(a.audience.viewers.countries).toMatchObject({ known: 1, unknown: 1, enough: false, items: [] });
  });

  it('builds a full calendar of days', () => {
    const days = periodDays(30, now);
    expect(days).toHaveLength(30);
    expect(days.at(-1)).toBe('2026-11-18');
  });
});

describe('demographics', () => {
  const now = new Date('2026-11-18T00:00:00Z');
  it('maps birth years to age bands and refuses under-13s', () => {
    expect(ageBand(2001, now)).toBe('25-34');
    expect(ageBand(2010, now)).toBe('13-17');
    expect(ageBand(2015, now)).toBeNull();
    expect(ageBand(1950, now)).toBe('55+');
    expect(ageBand(null, now)).toBeNull();
    expect(birthYearOptions(now)[0]).toBe(2013);
  });
  it('signup and profile edits reject under-13 birth years', () => {
    const base = { role: 'traveller', username: 'teen_user', email: 't@example.com', password: 'Str0ng!pass', fullName: 'T' };
    const young = new Date().getUTCFullYear() - 10;
    expect(signupSchema.safeParse({ ...base, birthYear: young }).success).toBe(false);
    expect(signupSchema.safeParse({ ...base, birthYear: 1998, gender: 'woman' }).success).toBe(true);
    expect(profileUpdateSchema.safeParse({ birthYear: young }).success).toBe(false);
    expect(profileUpdateSchema.safeParse({ gender: 'robot' }).success).toBe(false);
  });
  it('never reveals a breakdown with fewer than 5 people', () => {
    expect(breakdown(['man', 'man', 'woman', null])).toMatchObject({ known: 3, enough: false, items: [] });
    const b = breakdown(['man', 'woman', 'woman', 'woman', 'non_binary', null], ['woman', 'man', 'non_binary', 'other']);
    expect(b.enough).toBe(true);
    expect(b.items).toEqual([
      { label: 'woman', count: 3, share: 60 },
      { label: 'man', count: 1, share: 20 },
      { label: 'non_binary', count: 1, share: 20 },
    ]);
  });
});
