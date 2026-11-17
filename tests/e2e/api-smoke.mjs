// End-to-end API smoke test against a running dev server and the real database.
// Usage: BASE_URL=http://localhost:3100 node tests/e2e/api-smoke.mjs
// Creates throwaway accounts named smoke_<random>; run tests/e2e/cleanup.mjs afterwards.
// Note: the 6 MB upload check takes ~1 minute on slow connections.

import { createRequire } from 'module';
import fs from 'fs';
import { createClient } from '@supabase/supabase-js';

/** The run signs up more accounts than the per-IP signup limit allows; tests reset the window (service role, test-only). */
async function resetRateLimits() {
  const env = Object.fromEntries(
    fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
      .filter((l) => l && !l.startsWith('#') && l.includes('='))
      .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
  );
  const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const { error } = await db.from('rate_limits').delete().neq('key', '');
  if (error) throw error;
}

const { Upload: TusUpload } = createRequire(import.meta.url)('tus-js-client');

const BASE = process.env.BASE_URL ?? 'http://localhost:3100';
const origin = new URL(BASE).origin;
const run = Math.random().toString(36).slice(2, 8);
const PASSWORD = 'Sm0ke!Test#2026';

let failures = 0;
const check = (name, cond, extra = '') => {
  if (cond) console.log(`  ✓ ${name}`);
  else {
    failures++;
    console.log(`  ✗ ${name} ${extra}`);
  }
};

/** Minimal browser: keeps a cookie jar and sends same-origin headers. */
class Browser {
  jar = new Map();
  async call(method, path, body, { headers = {}, raw } = {}) {
    const h = { Origin: origin, ...headers };
    if (this.jar.size) h.Cookie = [...this.jar].map(([k, v]) => `${k}=${v}`).join('; ');
    let payload;
    if (raw) payload = raw;
    else if (body !== undefined) {
      h['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    const res = await fetch(BASE + path, { method, headers: h, body: payload, redirect: 'manual' });
    for (const c of res.headers.getSetCookie()) {
      const [pair, ...attrs] = c.split(';');
      const [name, ...v] = pair.split('=');
      const value = v.join('=');
      const expired = attrs.some((a) => /max-age=0/i.test(a)) || value === '';
      if (expired) this.jar.delete(name.trim());
      else this.jar.set(name.trim(), value);
    }
    const text = await res.text();
    let json;
    try { json = JSON.parse(text); } catch { json = { raw: text.slice(0, 200) }; }
    return { status: res.status, json, headers: res.headers };
  }
}

const signup = (b, username, extra = {}) =>
  b.call('POST', '/api/auth/signup', {
    role: 'traveller', username, email: `${username}@example.test`, password: PASSWORD, fullName: `Smoke ${username}`, ...extra,
  });

async function main() {
  console.log(`Smoke run ${run} against ${BASE}\n`);
  await resetRateLimits(); // other suites may already have used this hour's signups
  const alice = new Browser();
  const bob = new Browser();
  const aliceName = `smoke_a_${run}`;
  const bobName = `smoke_b_${run}`;

  console.log('Auth');
  let r = await signup(alice, aliceName, { isPrivate: true });
  check('signup returns 201 with user', r.status === 201 && r.json.user?.username === aliceName, JSON.stringify(r.json));
  check('signup sets httpOnly cookies, no tokens in body', alice.jar.has('tv_at') && alice.jar.has('tv_rt') && alice.jar.has('tv_dev') && !('accessToken' in r.json) && !('token' in r.json));
  check('private flag stored', r.json.user?.isPrivate === true);
  const aliceId = r.json.user?.id;

  r = await signup(bob, bobName);
  check('second account created', r.status === 201);

  r = await signup(new Browser(), aliceName);
  check('duplicate username → 409', r.status === 409, `${r.status}`);

  r = await new Browser().call('POST', '/api/auth/signup', { role: 'traveller', username: 'x', email: 'bad', password: 'weak', fullName: '' });
  check('invalid signup → 400 with field errors', r.status === 400 && r.json.details);

  r = await alice.call('GET', '/api/auth/me');
  check('/me works with cookie', r.status === 200 && r.json.user?.id === aliceId);
  check('/me never returns password hash', !JSON.stringify(r.json).includes('password'));

  r = await new Browser().call('GET', '/api/auth/me');
  check('/me without cookie → 401', r.status === 401);

  r = await new Browser().call('GET', '/api/auth/me', undefined, { headers: { Cookie: 'tv_at=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.forged' } });
  check('forged access token → 401 (SEC-01)', r.status === 401);

  r = await new Browser().call('POST', '/api/auth/login', { identifier: aliceName, password: 'Wrong!Pass1' });
  check('wrong password → 401', r.status === 401);

  r = await new Browser().call('POST', '/api/auth/login', { identifier: `${aliceName}),email.eq.x`, password: PASSWORD });
  check('filter-injection identifier does not log in (SEC-06)', r.status === 401 || r.status === 400, `${r.status}`);

  const alice2 = new Browser();
  r = await alice2.call('POST', '/api/auth/login', { identifier: `${aliceName}@example.test`, password: PASSWORD });
  check('login by email works', r.status === 200);

  console.log('\nRefresh rotation (SEC-10/11)');
  const oldRt = alice2.jar.get('tv_rt');
  r = await alice2.call('POST', '/api/auth/refresh');
  check('refresh rotates the token', r.status === 200 && alice2.jar.get('tv_rt') !== oldRt);
  const thief = new Browser();
  thief.jar.set('tv_dev', alice2.jar.get('tv_dev'));
  thief.jar.set('tv_rt', oldRt);
  r = await thief.call('POST', '/api/auth/refresh');
  check('replayed old token within grace window issues no new refresh token', r.status === 200 && thief.jar.get('tv_rt') === oldRt);
  const noDevice = new Browser();
  noDevice.jar.set('tv_rt', alice2.jar.get('tv_rt'));
  r = await noDevice.call('POST', '/api/auth/refresh');
  check('refresh token without its device cookie → 401', r.status === 401);

  console.log('\nPassword reset (SEC-02/07)');
  r = await new Browser().call('POST', '/api/auth/forgot-password', { identifier: aliceName });
  check('forgot-password does not leak the code', r.status === 200 && !/\b\d{6}\b/.test(JSON.stringify(r.json)) && !('otp' in r.json), JSON.stringify(r.json));
  r = await new Browser().call('POST', '/api/auth/forgot-password', { identifier: `nobody_${run}` });
  check('unknown account gets the same response', r.status === 200);
  r = await new Browser().call('POST', '/api/auth/verify-otp', { identifier: aliceName, otp: '000000' });
  check('wrong code rejected', r.status === 400);

  console.log('\nAccount switching (SEC-04/05)');
  const attacker = new Browser();
  await signup(attacker, `smoke_x_${run}`);
  r = await attacker.call('POST', '/api/auth/switch-account', { targetUserId: aliceId });
  check('attacker cannot switch into an account not saved on their device', r.status === 404 && r.json.user === undefined, `${r.status}`);
  r = await attacker.call('POST', '/api/auth/switch-account', { targetUserId: aliceId, deviceId: 'anything' });
  check('client-supplied deviceId is ignored', r.status === 404);
  r = await attacker.call('GET', '/api/auth/saved-accounts?deviceId=whatever');
  check('saved accounts only lists own device', r.status === 200 && r.json.accounts.every((a) => a.username !== aliceName));

  // Real multi-account: Alice adds Bob on her device, then switches.
  r = await alice.call('POST', '/api/auth/login', { identifier: bobName, password: PASSWORD });
  r = await alice.call('GET', '/api/auth/saved-accounts');
  check('device now has two saved accounts', r.json.accounts?.length === 2, JSON.stringify(r.json.accounts?.map((a) => a.username)));
  r = await alice.call('POST', '/api/auth/switch-account', { targetUserId: aliceId });
  check('switching between own saved accounts works', r.status === 200 && r.json.user?.id === aliceId);

  console.log('\nCSRF (SEC-15)');
  r = await alice.call('PUT', '/api/user/privacy', { isPrivate: false }, { headers: { Origin: 'https://evil.example' } });
  check('cross-origin mutation blocked', r.status === 403);

  console.log('\nUpload (SEC-08, direct-to-storage)');
  /** Mirrors src/lib/upload-client.ts: request a slot, resumable (TUS) upload to storage, complete. */
  const upload = async (browser, name, type, bytes) => {
    const slot = await browser.call('POST', '/api/upload', { files: [{ name, size: bytes.byteLength, contentType: type }] });
    if (slot.status !== 201) return { slot };
    const s = slot.json.slots[0];
    const put = await new Promise((resolve) => {
      new TusUpload(Buffer.from(bytes), {
        endpoint: s.resumableEndpoint,
        retryDelays: [0, 3000, 5000],
        chunkSize: 6 * 1024 * 1024,
        uploadSize: bytes.byteLength,
        uploadDataDuringCreation: true,
        headers: { 'x-signature': s.token, 'x-upsert': 'false' },
        metadata: { bucketName: s.bucket, objectName: s.path, contentType: type, cacheControl: '3600' },
        onError: (e) => resolve({ ok: false, status: String(e).slice(-120) }),
        onSuccess: () => resolve({ ok: true, status: 'uploaded' }),
      }).start();
    });
    const done = await browser.call('POST', '/api/upload/complete', { paths: [s.path] });
    return { slot, put, done, path: s.path };
  };

  r = await new Browser().call('POST', '/api/upload', { files: [{ name: 'x.jpg', size: 10, contentType: 'image/jpeg' }] });
  check('anonymous upload → 401', r.status === 401);
  r = await alice.call('POST', '/api/upload', { files: [{ name: 'x.svg', size: 10, contentType: 'image/svg+xml' }] });
  check('SVG rejected before upload', r.status === 400);
  r = await alice.call('POST', '/api/upload', { files: [{ name: 'big.jpg', size: 11 * 1024 * 1024, contentType: 'image/jpeg' }] });
  check('oversized image rejected before upload', r.status === 400);

  let u = await upload(alice, 'evil.jpg', 'image/jpeg', new TextEncoder().encode('<html><script>alert(1)</script></html>'));
  check('HTML disguised as JPEG rejected at completion', u.done?.status === 400, `${u.done?.status} ${JSON.stringify(u.done?.json)}`);

  // 1x1 PNG
  const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
  u = await upload(alice, 'dot.png', 'image/png', png);
  check('valid PNG uploaded direct and re-encoded to WebP', u.put?.ok && u.done?.status === 201 && u.done.json.media?.[0]?.url.endsWith('.webp'), `${u.put?.status} ${JSON.stringify(u.done?.json)}`);
  const media = u.done?.json.media ?? [];

  r = await bob.call('POST', '/api/upload/complete', { paths: [u.path] });
  check('cannot complete another user’s upload', r.status === 403, `${r.status}`);

  // 6 MB MP4: larger than the ~4.5 MB serverless body limit.
  const mp4 = new Uint8Array(6 * 1024 * 1024);
  mp4.set([0, 0, 0, 0x18, ...new TextEncoder().encode('ftypisom')]);
  u = await upload(alice, 'trip.mp4', 'video/mp4', mp4);
  check('6 MB video uploads (bypasses 4.5 MB function limit)', u.put?.ok && u.done?.status === 201 && u.done.json.media?.[0]?.url.endsWith('.mp4'), `${u.put?.status} ${JSON.stringify(u.done?.json)}`);
  check('reported video size is correct', u.done?.json.media?.[0]?.size === mp4.byteLength);

  u = await upload(alice, 'fake.mp4', 'video/mp4', new TextEncoder().encode('not really a video at all, just text'));
  check('non-video bytes declared as MP4 rejected', u.done?.status === 400);

  console.log('\nPosts & privacy (SEC-12, BUG-01)');
  r = await alice.call('POST', '/api/posts', { caption: 'Private sunrise #udupi', media: media.map(({ url, type }) => ({ url, type })) });
  check('post created', r.status === 201, JSON.stringify(r.json));
  const postId = r.json.post?.id;
  check('hashtags extracted', r.json.post?.tags?.includes('udupi'));

  r = await alice.call('POST', '/api/posts', { caption: 'x', media: [{ url: 'https://evil.example/pixel.png', type: 'image' }] });
  check('external media URL rejected', r.status === 400);

  r = await bob.call('GET', '/api/feed');
  check('private post hidden from non-follower feed', r.status === 200 && !r.json.feed.some((p) => p.id === postId));
  r = await bob.call('POST', `/api/posts/${postId}/like`);
  check('non-follower cannot like private post (404)', r.status === 404);

  r = await bob.call('POST', `/api/follows/${aliceName}`);
  check('follow on private account → pending request', r.json.status === 'pending', JSON.stringify(r.json));
  r = await alice.call('GET', '/api/follow-requests');
  check('owner sees the request', r.json.requests?.some((q) => q.user.username === bobName));
  r = await alice.call('POST', `/api/follow-requests/${bobName}`, { accept: true });
  check('owner accepts', r.json.status === 'accepted');

  r = await bob.call('GET', '/api/feed');
  check('accepted follower now sees private post', r.json.feed?.some((p) => p.id === postId));
  r = await bob.call('POST', `/api/posts/${postId}/like`);
  check('like works', r.status === 200 && r.json.likes === 1, JSON.stringify(r.json));
  r = await bob.call('POST', `/api/posts/${postId}/like`);
  check('like is idempotent', r.json.likes === 1);
  r = await bob.call('POST', `/api/posts/${postId}/comments`, { text: 'Beautiful!' });
  check('comment works', r.status === 201);
  r = await bob.call('POST', `/api/posts/${postId}/save`);
  check('save works', r.json.saved === true);
  r = await bob.call('GET', '/api/feed');
  const seen = r.json.feed?.find((p) => p.id === postId);
  check('feed reflects likedByMe/savedByMe/commentsCount', seen?.likedByMe && seen?.savedByMe && seen?.commentsCount === 1);

  r = await alice.call('GET', '/api/notifications');
  check('owner got like/comment/request notifications', ['like', 'comment', 'follow_request'].every((t) => r.json.notifications?.some((n) => n.type === t)), JSON.stringify(r.json.notifications?.map((n) => n.type)));

  console.log('\nStories & messages (BUG-02/05)');
  r = await alice.call('POST', '/api/stories', { mediaUrl: media[0]?.url, mediaType: 'image' });
  check('story created', r.status === 201);
  r = await bob.call('GET', '/api/stories');
  check('follower sees story tray grouped by user', r.json.stories?.[0]?.user?.username === aliceName && r.json.stories[0].hasUnseen === true, JSON.stringify(r.json));
  r = await bob.call('POST', '/api/messages', { receiverUsername: aliceName, text: 'Hi Alice!' });
  check('message sent', r.status === 201);
  r = await alice.call('GET', `/api/messages?with=${bobName}`);
  check('conversation loads', r.json.messages?.length === 1 && r.json.messages[0].text === 'Hi Alice!');

  console.log('\nAccount type');
  r = await alice.call('PUT', '/api/user/update', { travellerType: 'vlogger' });
  check('switch to vlogger forces public', r.json.user?.travellerType === 'vlogger' && r.json.user?.isPrivate === false);
  r = await alice.call('PUT', '/api/user/privacy', { isPrivate: true });
  check('vlogger cannot go private', r.status === 400);
  r = await alice.call('PUT', '/api/user/update', { travellerType: 'normal' });
  check('switching back requires a privacy choice', r.status === 400);
  r = await alice.call('PUT', '/api/user/update', { travellerType: 'normal', isPrivate: true });
  check('switch back to normal + private', r.json.user?.isPrivate === true);

  console.log('\nSignup helpers (Phase 3)');
  const anon = new Browser();
  r = await anon.call('GET', `/api/auth/check-username?username=${aliceName}`);
  check('check-username: taken name reported', r.status === 200 && r.json.available === false, JSON.stringify(r.json));
  r = await anon.call('GET', `/api/auth/check-username?username=free_${run}_x`);
  check('check-username: free name available', r.status === 200 && r.json.available === true, JSON.stringify(r.json));
  r = await anon.call('GET', '/api/auth/check-username?username=a%20b');
  check('check-username: invalid name gets a reason', r.status === 200 && r.json.available === false && !!r.json.reason);
  r = await anon.call('GET', '/api/geo/search?q=ab');
  check('geo/search: too-short query → 400', r.status === 400, `${r.status}`);
  r = await anon.call('GET', '/api/geo/search?q=Udupi');
  check('geo/search: returns places (or 503 if Nominatim is down)', (r.status === 200 && Array.isArray(r.json.places) && r.json.places.length > 0) || r.status === 503, `${r.status}`);
  r = await anon.call('GET', '/api/geo/reverse?lat=999&lon=0');
  check('geo/reverse: invalid coordinates → 400', r.status === 400, `${r.status}`);

  console.log('\nBusiness signup (Phase 3)');
  await resetRateLimits();
  const biz = new Browser();
  const bizName = `smoke_biz_${run}`;
  r = await signup(biz, bizName, {
    role: 'business',
    businessProfile: { businessName: 'Smoke Stay', businessType: 'hotel', registrationNumber: 'REG-1', gstNumber: '29abcde1234f1zw', phone: '+91 98450 00000', address: 'Beach Road, Malpe', latitude: 13.35, longitude: 74.7, bookingModel: 'direct' },
  });
  check('business signup → 201, public, pending verification', r.status === 201 && r.json.user?.isPrivate === false && r.json.user?.businessProfile?.verificationStatus === 'pending', JSON.stringify(r.json.user?.businessProfile ?? r.json));
  r = await biz.call('PUT', '/api/user/privacy', { isPrivate: true });
  check('business cannot go private', r.status >= 400, `${r.status}`);
  r = await signup(new Browser(), `smoke_nopin_${run}`, { role: 'business', businessProfile: { businessName: 'No Pin', businessType: 'agency', registrationNumber: 'R', phone: '+91 98450 00000', address: 'Somewhere' } });
  check('business signup without a map pin → 400', r.status === 400, `${r.status}`);
  r = await signup(new Browser(), `smoke_badgst_${run}`, { role: 'business', businessProfile: { businessName: 'Bad GST', businessType: 'agency', registrationNumber: 'R', gstNumber: '29ABCDE1234F1Z5', phone: '+91 98450 00000', address: 'Somewhere far', latitude: 13, longitude: 74 } });
  check('GSTIN with a wrong check digit → 400', r.status === 400 && JSON.stringify(r.json).includes('typo'), JSON.stringify(r.json.details));

  console.log('\nPublic profiles and verification (Phase 3)');
  const visitor = new Browser();
  r = await visitor.call('GET', `/api/users/${aliceName}`);
  check('private profile header is public, content is not', r.status === 200 && r.json.profile?.canViewContent === false && r.json.profile?.counts && !('email' in r.json.profile), JSON.stringify(r.json.profile ?? r.json));
  r = await visitor.call('GET', `/api/users/${aliceName}/posts`);
  check('private profile posts are locked for strangers', r.status === 200 && r.json.locked === true && r.json.posts.length === 0);
  r = await visitor.call('GET', '/api/users/nobody_here_zz');
  check('unknown profile → 404', r.status === 404, `${r.status}`);
  r = await visitor.call('GET', `/api/users/${bizName}`);
  check('business profile shows type, contact and pending status, not registration/GST', r.json.profile?.business?.verificationStatus === 'pending' && r.json.profile.business.phone && !JSON.stringify(r.json).includes('29ABCDE'), JSON.stringify(r.json.profile?.business));
  r = await biz.call('GET', '/api/admin/verifications');
  check('admin queue hidden from non-admins (404)', r.status === 404, `${r.status}`);
  r = await biz.call('POST', `/api/admin/verifications/${r.json?.profile?.id ?? '00000000-0000-0000-0000-000000000000'}`, { decision: 'approve' });
  check('non-admin cannot approve (404)', r.status === 404, `${r.status}`);
  r = await alice.call('PUT', '/api/business/profile', { businessType: 'agency', businessName: 'X', registrationNumber: 'R', phone: '+91 98450 00000', address: 'Somewhere far', latitude: 1, longitude: 1 });
  check('travellers have no business profile to edit', r.status === 403, `${r.status}`);

  console.log('\nProfile editing and demographics');
  r = await alice.call('PATCH', '/api/user/profile', { birthYear: new Date().getUTCFullYear() - 10 });
  check('under-13 birth year rejected', r.status === 400, `${r.status}`);
  r = await alice.call('PATCH', '/api/user/profile', { bio: 'Chasing monsoon waterfalls.', country: 'India', birthYear: 1997, gender: 'woman' });
  check('profile saves bio, country, birth year and gender', r.status === 200 && r.json.user?.bio === 'Chasing monsoon waterfalls.' && r.json.user?.birthYear === 1997 && r.json.user?.gender === 'woman', JSON.stringify(r.json.user ?? r.json));
  r = await alice.call('PATCH', '/api/user/profile', { username: bobName });
  check('taken username rejected', r.status === 409, `${r.status}`);
  r = await alice.call('PATCH', '/api/user/profile', { avatarUrl: 'https://evil.example/me.png' });
  check('foreign avatar URL rejected', r.status === 400, `${r.status}`);
  r = await visitor.call('GET', `/api/users/${aliceName}`);
  check('birth year and gender never appear on public profiles', r.status === 200 && !JSON.stringify(r.json).includes('1997') && !('gender' in (r.json.profile ?? {})) && !('birthYear' in (r.json.profile ?? {})));
  r = await anon.call('GET', '/api/ai/status');
  check('AI status endpoint answers', r.status === 200 && typeof r.json.enabled === 'boolean');

  console.log('\nLogout');
  r = await alice.call('POST', '/api/auth/logout');
  check('logout switches to the other saved account', r.status === 200 && r.json.user?.username === bobName, JSON.stringify(r.json.user));
  r = await alice.call('POST', '/api/auth/logout-all');
  check('logout-all clears the device', r.status === 200 && !alice.jar.has('tv_at'));

  console.log(`\nSecurity headers`);
  const page = await fetch(BASE + '/api/auth/saved-accounts');
  check('CSP + nosniff + frame protection present', !!page.headers.get('content-security-policy') && page.headers.get('x-content-type-options') === 'nosniff' && page.headers.get('x-frame-options') === 'DENY');

  console.log(`\n${failures === 0 ? 'ALL PASSED' : `${failures} FAILED`} (run ${run})`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
