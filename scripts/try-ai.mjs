// Exercises every AI feature against the real Gemini API through the running app.
// Usage: BASE_URL=http://localhost:3000 node scripts/try-ai.mjs   (needs the demo business: npm run seed:demo)
import fs from 'fs';
import { createClient } from '@supabase/supabase-js';
import sharp from 'sharp';

const BASE = process.env.BASE_URL ?? 'http://localhost:3000';
const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/).filter((l) => l && !l.startsWith('#') && l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
);
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
await db.from('rate_limits').delete().neq('key', '');

class Client {
  jar = new Map();
  async call(method, path, body) {
    const headers = { Origin: new URL(BASE).origin };
    if (this.jar.size) headers.Cookie = [...this.jar].map(([k, v]) => `${k}=${v}`).join('; ');
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const t = Date.now();
    const res = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      const i = pair.indexOf('=');
      if (pair.slice(i + 1)) this.jar.set(pair.slice(0, i).trim(), pair.slice(i + 1));
    }
    return { status: res.status, json: await res.json().catch(() => ({})), ms: Date.now() - t };
  }
}
const PASSWORD = 'Demo!Travora2026';
const biz = new Client();
await biz.call('POST', '/api/auth/login', { identifier: 'smoke_demo_seaview', password: PASSWORD });

// A third review so highlights can run.
const t3 = new Client();
await t3.call('POST', '/api/auth/signup', { role: 'traveller', username: 'smoke_demo_meera', email: 'smoke_demo_meera@example.test', password: PASSWORD, fullName: 'Meera Pai' });
await t3.call('POST', '/api/auth/login', { identifier: 'smoke_demo_meera', password: PASSWORD });
await t3.call('POST', '/api/users/smoke_demo_seaview/reviews', { rating: 4, text: 'Beautiful sunsets from the balcony and very helpful hosts. Breakfast was tasty but WiFi was slow in the evenings.' });

const show = (label, r) => console.log(`\n=== ${label}  [${r.status}, ${r.ms} ms]\n${JSON.stringify(r.json, null, 2).slice(0, 1400)}`);

// A real photo in Travora's media bucket (the logo render) for the photo-caption test.
// The media bucket only holds WebP (what the upload pipeline produces).
const photo = await sharp('public/brand/logo-3d.png').webp({ quality: 80 }).toBuffer();
const path = `ai-test/${Date.now()}.webp`;
const up = await db.storage.from('media').upload(path, photo, { contentType: 'image/webp', upsert: true });
if (up.error) throw up.error;
const imageUrl = db.storage.from('media').getPublicUrl(path).data.publicUrl;
show('Caption (from a photo)', await t3.call('POST', '/api/ai/caption', { imageUrl, tone: 'friendly' }));
await db.storage.from('media').remove([path]);

show('Caption (traveller, from notes)', await t3.call('POST', '/api/ai/caption', { notes: 'sunset at Malpe beach, first trip with college friends', location: 'Malpe, Udupi', tone: 'fun' }));
show('Offer copy (business)', await biz.call('POST', '/api/ai/business', { task: 'offer_copy', idea: '20% off sea-view rooms Monday to Thursday in December, breakfast included' }));
const reviews = await biz.call('GET', '/api/business/reviews');
const critical = reviews.json.reviews.find((r) => r.rating <= 4);
show('Review reply drafts (business)', await biz.call('POST', '/api/ai/business', { task: 'review_reply', reviewId: critical.id }));
show('Insights (business, 30 days)', await biz.call('POST', '/api/ai/business', { task: 'insights', days: 30 }));
show('Review highlights (public)', await new Client().call('GET', '/api/users/smoke_demo_seaview/review-highlights'));
show('Review highlights again (should come from cache, fast)', await new Client().call('GET', '/api/users/smoke_demo_seaview/review-highlights'));
