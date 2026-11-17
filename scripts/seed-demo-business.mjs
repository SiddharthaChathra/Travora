// Fills the demo homestay (smoke_demo_seaview) with sample content so the business screens can be
// tried and reviewed. Test data only: removed by tests/e2e/cleanup.mjs like every smoke_* account.
// Usage: BASE_URL=http://localhost:3000 node scripts/seed-demo-business.mjs
import fs from 'fs';
import { createClient } from '@supabase/supabase-js';

const BASE = process.env.BASE_URL ?? 'http://localhost:3000';
const PASSWORD = 'Demo!Travora2026';
const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/).filter((l) => l && !l.startsWith('#') && l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
);
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

class Client {
  jar = new Map();
  async call(method, path, body) {
    const headers = { Origin: new URL(BASE).origin };
    if (this.jar.size) headers.Cookie = [...this.jar].map(([k, v]) => `${k}=${v}`).join('; ');
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      const i = pair.indexOf('=');
      if (pair.slice(i + 1)) this.jar.set(pair.slice(0, i).trim(), pair.slice(i + 1));
    }
    const json = await res.json().catch(() => ({}));
    if (!res.ok && res.status !== 409) throw new Error(`${method} ${path}: ${res.status} ${JSON.stringify(json)}`);
    return json;
  }
}

await db.from('rate_limits').delete().neq('key', '');
const biz = new Client();
const { data: exists } = await db.from('users').select('id').eq('username', 'smoke_demo_seaview').maybeSingle();
if (!exists) {
  await biz.call('POST', '/api/auth/signup', {
    role: 'business', username: 'smoke_demo_seaview', email: 'smoke_demo_seaview@example.test', password: PASSWORD, fullName: 'Anita Shenoy',
    businessProfile: {
      businessType: 'hotel', businessName: 'Seaview Homestay Malpe', registrationNumber: 'KA-UDP-HS-2026-0142', gstNumber: '29ABCDE1234F1ZW',
      phone: '+91 98450 12345', address: 'Beach Road, near Malpe Bus Stand, Udupi, Karnataka 576108', latitude: 13.3507, longitude: 74.7037,
      bookingModel: 'direct', websiteUrl: 'https://example.com',
    },
  });
}
await biz.call('POST', '/api/auth/login', { identifier: 'smoke_demo_seaview', password: PASSWORD });
// The demo business is shown as verified (same effect as an admin approving it).
const { data: seaview } = await db.from('users').select('id').eq('username', 'smoke_demo_seaview').single();
await db.from('business_profiles').update({ verification_status: 'verified', reviewed_at: new Date().toISOString() }).eq('user_id', seaview.id);
await db.from('users').update({ is_verified: true }).eq('id', seaview.id);
await biz.call('PATCH', '/api/business/details', {
  description: 'A family-run homestay 2 minutes from Malpe beach. Wake up to the sea, eat Udupi breakfasts made by Anita, and ask us anything about St. Mary’s Island trips.',
  priceRange: 2,
  whatsapp: '+91 98450 12345',
  amenities: ['Free Wi-Fi', 'Parking', 'Breakfast included', 'Sea view', 'Air conditioning', 'Airport pickup'],
  openingHours: Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [d, [['07:00', '22:00']]])),
});
const existing = await biz.call('GET', '/api/business/offerings');
if (!existing.offerings.length) {
  await biz.call('POST', '/api/business/offerings', { kind: 'room', title: 'Sea-view double room', description: 'Balcony facing the beach, king bed, AC.', priceFrom: 3200, priceTo: 4500, priceUnit: 'per night' });
  await biz.call('POST', '/api/business/offerings', { kind: 'room', title: 'Garden family room', description: 'Sleeps 4, opens onto the coconut garden.', priceFrom: 4800, priceUnit: 'per night' });
  await biz.call('POST', '/api/business/offerings', { kind: 'service', title: 'St. Mary’s Island boat trip', description: 'We book the morning ferry and pack lunch.', priceFrom: 900, priceUnit: 'per person' });
}
const offers = await biz.call('GET', '/api/business/offers');
if (!offers.offers.length) {
  await biz.call('POST', '/api/business/offers', { title: 'Weekday stays: 3 nights for the price of 2', discountLabel: '33% off', code: 'MALPE3', description: 'Monday to Thursday check-ins until 15 December.', endsAt: new Date(Date.now() + 21 * 86400000).toISOString() });
}

// Two traveller reviews (one with a completed enquiry, so it shows as a verified visit).
const { data: bizUser } = await db.from('users').select('id').eq('username', 'smoke_demo_seaview').single();
for (const [name, rating, text, complete] of [
  ['smoke_demo_priya', 5, 'Woke up to waves every morning. Anita’s neer dosa breakfast is the best thing in Udupi. Spotless rooms and they sorted our island trip.', true],
  ['smoke_demo_arjun', 4, 'Great location and very friendly hosts. The AC in the garden room was a bit noisy, but they moved us the next day.', false],
]) {
  const t = new Client();
  await t.call('POST', '/api/auth/signup', { role: 'traveller', username: name, email: `${name}@example.test`, password: PASSWORD, fullName: name === 'smoke_demo_priya' ? 'Priya Nair' : 'Arjun Rao', travellerType: 'normal' });
  await t.call('POST', '/api/auth/login', { identifier: name, password: PASSWORD });
  const { data: already } = await db.from('enquiries').select('id').eq('business_id', bizUser.id).limit(5);
  if (complete && !(already ?? []).length) {
    const e = await t.call('POST', '/api/users/smoke_demo_seaview/enquiries', { adults: 2, nights: 3, message: 'Sea-view room for 3 nights in early December?' });
    await biz.call('PATCH', `/api/business/enquiries/${e.enquiry.id}`, { status: 'replied', reply: 'Yes! The sea-view room is free from 2–5 December.' });
    await biz.call('PATCH', `/api/business/enquiries/${e.enquiry.id}`, { status: 'completed' });
  }
  const r = await t.call('POST', '/api/users/smoke_demo_seaview/reviews', { rating, text });
  if (rating === 4) await biz.call('PUT', `/api/business/reviews/${r.review.id}/reply`, { reply: 'Thank you Arjun! We have serviced that AC since. Hope to host you again.' });
}
// One open enquiry for the inbox.
const q = new Client();
await q.call('POST', '/api/auth/login', { identifier: 'smoke_demo_arjun', password: PASSWORD });
await q.call('POST', '/api/users/smoke_demo_seaview/enquiries', { adults: 2, children: 1, nights: 2, message: 'Do you have a cot for a 2-year-old? Planning a weekend in January.' });

await db.rpc('refresh_business_rankings');
console.log('Seeded smoke_demo_seaview with details, rooms, an offer, reviews and enquiries.');
