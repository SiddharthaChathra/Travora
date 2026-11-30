// End-to-end checks for the business features (Phase 4) against a running server and the real DB.
// Usage: BASE_URL=http://localhost:3000 node tests/e2e/business-smoke.mjs   then: node tests/e2e/cleanup.mjs
import fs from 'fs';
import { createClient } from '@supabase/supabase-js';

const BASE = process.env.BASE_URL ?? 'http://localhost:3100';
const origin = new URL(BASE).origin;
const run = Math.random().toString(36).slice(2, 7);
const PASSWORD = 'Sm0ke!Test#2026';
const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l && !l.startsWith('#') && l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
);
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

/** Test setup straight against the DB: retry transient network errors, then fail loudly. */
async function dbDo(label, fn) {
  for (let attempt = 1; ; attempt++) {
    const { data, error } = await fn();
    if (!error) return data;
    if (attempt >= 3) throw new Error(`${label}: ${error.message}`);
    await new Promise((r) => setTimeout(r, 1000 * attempt));
  }
}

let failures = 0;
const check = (name, cond, extra = '') => {
  console.log(`  ${cond ? '✓' : '✗'} ${name}${cond || !extra ? '' : ` ${extra}`}`);
  if (!cond) failures++;
};

class Client {
  jar = new Map();
  async call(method, path, body) {
    const headers = { Origin: origin };
    if (this.jar.size) headers.Cookie = [...this.jar].map(([k, v]) => `${k}=${v}`).join('; ');
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual' });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      const i = pair.indexOf('=');
      const v = pair.slice(i + 1);
      if (v && !/max-age=0/i.test(c)) this.jar.set(pair.slice(0, i).trim(), v);
      else this.jar.delete(pair.slice(0, i).trim());
    }
    const text = await res.text();
    let json;
    try { json = JSON.parse(text); } catch { json = { raw: text.slice(0, 200) }; }
    return { status: res.status, json };
  }
}

const bizProfile = (name, extra = {}) => ({
  businessType: 'hotel', businessName: name, registrationNumber: 'REG-1', phone: '+91 98450 00000',
  address: 'Beach Road, Malpe, Udupi', latitude: 13.35, longitude: 74.7, bookingModel: 'direct', ...extra,
});
async function signup(c, username, extra) {
  const r = await c.call('POST', '/api/auth/signup', { role: 'traveller', username, email: `${username}@example.test`, password: PASSWORD, fullName: `Smoke ${username}`, ...extra });
  if (r.status !== 201) throw new Error(`signup ${username}: ${r.status} ${JSON.stringify(r.json)}`);
  return r.json.user;
}

async function main() {
  console.log(`Business smoke run ${run} against ${BASE}\n`);
  await dbDo('reset rate limits', () => db.from('rate_limits').delete().neq('key', ''));
  // Earlier test runs may have left promotions running; they would compete for the promo slot.
  const oldTestUsers = await dbDo('find old test accounts', () => db.from('users').select('id').like('username', 'smoke\\_%').limit(1000));
  if (oldTestUsers.length) await dbDo('stop old test promotions', () => db.from('posts').update({ promoted_until: null }).in('author_id', oldTestUsers.map((u) => u.id)).not('promoted_until', 'is', null));

  const biz = new Client(), other = new Client(), trav = new Client(), stranger = new Client(), admin = new Client(), anon = new Client();
  const bizName = `smoke_bz_${run}`, otherName = `smoke_bo_${run}`, travName = `smoke_bt_${run}`, strangerName = `smoke_bs_${run}`, adminName = `smoke_ba_${run}`;
  const bizUser = await signup(biz, bizName, { role: 'business', businessProfile: bizProfile('Smoke Shore Stay') });
  await signup(other, otherName, { role: 'business', businessProfile: bizProfile('Other Stay') });
  await signup(trav, travName, { travellerType: 'normal' });
  await signup(stranger, strangerName, { travellerType: 'normal' });
  await signup(admin, adminName, { travellerType: 'normal' });
  const promoted = await dbDo('make admin', () => db.from('users').update({ is_admin: true }).eq('username', adminName).select('id'));
  if (!promoted.length) throw new Error('make admin: no such user');

  console.log('Profile content and offerings');
  let r = await biz.call('PATCH', '/api/business/details', {
    description: 'Sea-facing homestay.', priceRange: 2, amenities: ['Free Wi-Fi', 'Parking'], whatsapp: '+91 98450 11111',
    openingHours: { mon: [['08:00', '22:00']], tue: [['08:00', '22:00']] },
  });
  check('business saves details', r.status === 200, `${r.status}`);
  r = await biz.call('PATCH', '/api/business/details', { photos: [{ url: 'https://evil.example/x.jpg', type: 'image' }] });
  check('foreign photo URLs are rejected', r.status === 400, `${r.status}`);
  r = await trav.call('PATCH', '/api/business/details', { description: 'x' });
  check('travellers cannot edit business details', r.status === 403, `${r.status}`);
  r = await biz.call('POST', '/api/business/offerings', { kind: 'room', title: 'Deluxe sea view', priceFrom: 3500, priceTo: 5000, priceUnit: 'per night' });
  check('business adds a room', r.status === 201, JSON.stringify(r.json));
  const roomId = r.json.offering?.id;
  r = await other.call('PUT', `/api/business/offerings/${roomId}`, { kind: 'room', title: 'Hijacked', priceFrom: 1 });
  check('another business cannot edit it (IDOR)', r.status === 404, `${r.status}`);
  r = await other.call('DELETE', `/api/business/offerings/${roomId}`);
  check('another business cannot delete it (IDOR)', r.status === 404, `${r.status}`);
  r = await anon.call('GET', `/api/users/${bizName}/offerings`);
  check('offerings are public', r.status === 200 && r.json.offerings?.[0]?.priceFrom === 3500);

  console.log('\nOffers');
  r = await biz.call('POST', '/api/business/offers', { title: 'Weekday deal', discountLabel: '20% off', code: 'week20', endsAt: new Date(Date.now() + 7 * 86400000).toISOString() });
  check('business creates an offer (code upper-cased)', r.status === 201 && r.json.offer?.code === 'WEEK20', JSON.stringify(r.json));
  const offerId = r.json.offer?.id;
  r = await anon.call('GET', `/api/users/${bizName}/offers`);
  check('live offers are public', r.json.offers?.some((o) => o.id === offerId));

  console.log('\nEnquiries');
  r = await trav.call('POST', `/api/users/${bizName}/enquiries`, { offeringId: roomId, adults: 2, nights: 2, message: 'Is the sea view room free next weekend?' });
  check('traveller sends an enquiry', r.status === 201, JSON.stringify(r.json));
  const enquiryId = r.json.enquiry?.id;
  r = await trav.call('POST', `/api/users/${otherName}/enquiries`, { offeringId: roomId, message: 'Wrong business offering' });
  check('enquiry about another business’s room is rejected', r.status === 400, `${r.status}`);
  r = await other.call('PATCH', `/api/business/enquiries/${enquiryId}`, { status: 'completed' });
  check('another business cannot touch the enquiry (IDOR)', r.status === 404, `${r.status}`);
  r = await biz.call('GET', '/api/business/enquiries?status=new');
  check('it lands in the inbox with traveller and room', r.json.enquiries?.[0]?.traveller?.username === travName && r.json.enquiries[0].offeringTitle === 'Deluxe sea view');
  r = await biz.call('PATCH', `/api/business/enquiries/${enquiryId}`, { status: 'replied', reply: 'Yes, it is available.' });
  check('business replies', r.status === 200 && r.json.enquiry?.status === 'replied');
  r = await trav.call('GET', '/api/enquiries');
  check('traveller sees the reply', r.json.enquiries?.[0]?.reply === 'Yes, it is available.');

  console.log('\nReviews');
  r = await stranger.call('POST', `/api/users/${bizName}/reviews`, { rating: 2, text: 'Never stayed but rating anyway.', isVerifiedVisit: true });
  check('a review without a completed enquiry is not a verified visit (client flag ignored)', r.status === 201 && r.json.review?.isVerifiedVisit === false, JSON.stringify(r.json));
  const strangerReviewId = r.json.review?.id;
  r = await trav.call('POST', `/api/users/${bizName}/reviews`, { rating: 5, text: 'Lovely stay, great breakfast.' });
  check('traveller reviews', r.status === 201 && r.json.review?.isVerifiedVisit === false);
  r = await trav.call('POST', `/api/users/${bizName}/reviews`, { rating: 4, text: 'Lovely stay, breakfast could be hotter.' });
  check('second review updates the same one (one per user)', r.status === 200 && r.json.created === false);
  r = await biz.call('POST', `/api/users/${bizName}/reviews`, { rating: 5, text: 'We are the best hotel ever!' });
  check('business cannot review itself', r.status === 403, `${r.status}`);
  r = await other.call('POST', `/api/users/${bizName}/reviews`, { rating: 1, text: 'Competitor sabotage review.' });
  check('businesses cannot review other businesses', r.status === 403, `${r.status}`);
  r = await biz.call('PATCH', `/api/business/enquiries/${enquiryId}`, { status: 'completed' });
  r = await anon.call('GET', `/api/users/${bizName}/reviews`);
  const travReview = r.json.reviews?.find((x) => x.author?.username === travName);
  check('completing the enquiry turns the review into a verified visit', travReview?.isVerifiedVisit === true, JSON.stringify(travReview));
  r = await biz.call('PUT', `/api/business/reviews/${travReview?.id}/reply`, { reply: 'Thank you! We will fix the breakfast.' });
  check('business replies to a review', r.status === 200 && r.json.review?.reply);
  r = await other.call('PUT', `/api/business/reviews/${travReview?.id}/reply`, { reply: 'Not mine' });
  check('other businesses cannot reply (IDOR)', r.status === 404, `${r.status}`);

  console.log('\nReports and moderation');
  r = await trav.call('POST', '/api/reports', { targetType: 'review', targetId: strangerReviewId, reason: 'fake', details: 'Never stayed here.' });
  check('traveller reports the fake review', r.status === 201, JSON.stringify(r.json));
  r = await trav.call('GET', '/api/admin/reports');
  check('report queue hidden from non-admins', r.status === 404, `${r.status}`);
  r = await admin.call('GET', '/api/admin/reports?status=open');
  const item = r.json.items?.find((i) => i.targetId === strangerReviewId);
  check('admin sees it grouped with a preview', !!item?.preview?.body, JSON.stringify(r.json).slice(0, 200));
  r = await admin.call('POST', `/api/admin/reports/${item?.reportId}`, { action: 'hide' });
  check('admin hides the review', r.status === 200, `${r.status}`);
  r = await anon.call('GET', `/api/users/${bizName}/reviews`);
  check('hidden review no longer shows or counts', !r.json.reviews?.some((x) => x.id === strangerReviewId) && r.json.summary?.count === 1 && r.json.summary?.average === 4, JSON.stringify(r.json.summary));

  console.log('\nVerification, promotions, ranking');
  r = await biz.call('GET', '/api/business/promotions');
  const post = await dbDo('insert post', () => db.from('posts').insert({ author_id: bizUser.id, caption: 'Sunset from our deck', media: [{ url: '/brand/icon-512.png', type: 'image' }] }).select('id').single());
  r = await biz.call('POST', '/api/business/promotions', { postId: post.id, days: 7, cta: 'enquire' });
  check('unverified businesses cannot promote', r.status === 400, `${r.status}`);
  r = await admin.call('POST', `/api/admin/verifications/${bizUser.id}`, { decision: 'approve' });
  check('admin verifies the business', r.status === 200, JSON.stringify(r.json));
  r = await biz.call('POST', '/api/business/promotions', { postId: post.id, days: 7, cta: 'enquire', offerId });
  check('verified business promotes a post', r.status === 200, JSON.stringify(r.json));
  r = await stranger.call('GET', '/api/feed');
  const promo = r.json.feed?.find((p) => p.id === post.id);
  check('promoted post appears, labelled, for a non-follower', promo?.promoted?.cta === 'enquire', JSON.stringify(r.json.feed?.map((p) => [p.id === post.id, p.promoted])));
  r = await stranger.call('GET', '/api/feed');
  check('frequency cap: not promoted again to the same person right away', !r.json.feed?.some((p) => p.id === post.id && p.promoted));
  r = await biz.call('GET', '/api/feed');
  check('a business never sees its own promotion as an ad', !r.json.feed?.some((p) => p.id === post.id && p.promoted));

  await dbDo('refresh rankings', () => db.rpc('refresh_business_rankings'));
  r = await anon.call('GET', '/api/rankings/businesses?category=stay_food&limit=50');
  const ranked = r.json.businesses?.find((b) => b.username === bizName);
  check('verified business is ranked with its visible reviews only', ranked && ranked.reviewCount === 1 && ranked.verifiedReviews === 1, JSON.stringify(ranked));
  check('unverified business is not ranked', !r.json.businesses?.some((b) => b.username === otherName));

  console.log('\nAnalytics');
  await anon.call('GET', `/api/users/${bizName}`);
  await anon.call('GET', `/api/users/${bizName}`); // same viewer within 30 min: counted once
  await trav.call('PATCH', '/api/user/profile', { birthYear: 1996, gender: 'woman', country: 'India' });
  await trav.call('GET', `/api/users/${bizName}`);
  await biz.call('GET', `/api/users/${bizName}`); // own visit: not counted
  await anon.call('POST', `/api/users/${bizName}/events`, { type: 'cta_click', detail: 'call' });
  await anon.call('POST', `/api/users/${bizName}/events`, { type: 'website_click', detail: 'profile' });
  r = await anon.call('POST', `/api/users/${bizName}/events`, { type: 'profile_view' });
  check('clients cannot inject profile views', r.status === 400, `${r.status}`);
  r = await biz.call('GET', '/api/business/analytics?days=7');
  const r0 = r;
  const t = r.json.analytics?.totals;
  check('profile views deduplicated, own visits excluded', t?.profileViews === 2, JSON.stringify(t));
  check('promo impression and clicks counted', t?.impressions === 3 && t?.ctaClicks === 1 && t?.websiteClicks === 1, JSON.stringify(t));
  check('enquiry reply time measured', t?.enquiries === 1 && t?.repliedShare === 100 && t?.medianReplyHours !== null, JSON.stringify(t));
  r = await other.call('GET', '/api/business/analytics?days=7');
  const ages = r0.json.analytics?.audience?.viewers?.ageBands;
  check('visitor age band recorded, but hidden while under 5 people', ages?.known === 1 && ages?.enough === false && ages?.items?.length === 0, JSON.stringify(ages));
  check('each business sees only its own analytics', r.json.analytics?.totals?.profileViews === 0, JSON.stringify(r.json.analytics?.totals));
  r = await trav.call('GET', '/api/business/analytics');
  check('travellers have no analytics', r.status === 403, `${r.status}`);

  console.log(`\n${failures === 0 ? 'ALL PASSED' : `${failures} FAILED`} (run ${run})`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
