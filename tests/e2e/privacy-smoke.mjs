// Live checks for blocking and account deletion (Part 11.4) against a running server and the real DB.
// Usage: BASE_URL=http://localhost:3100 node tests/e2e/privacy-smoke.mjs
// Creates smoke_pv_* accounts and removes any that remain at the end.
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

let failures = 0;
const check = (name, cond, extra = '') => {
  console.log(`  ${cond ? '✓' : '✗'} ${name}${cond || !extra ? '' : ` — ${JSON.stringify(extra).slice(0, 300)}`}`);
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
    let json;
    try { json = await res.json(); } catch { json = {}; }
    return { status: res.status, json };
  }
}

async function signup(c, username) {
  const r = await c.call('POST', '/api/auth/signup', { role: 'traveller', travellerType: 'normal', username, email: `${username}@example.test`, password: PASSWORD, fullName: `Smoke ${username}` });
  if (r.status !== 201) throw new Error(`signup ${username}: ${r.status} ${JSON.stringify(r.json)}`);
  return r.json.user;
}

async function main() {
  console.log(`Privacy smoke run ${run} against ${BASE}\n`);
  await db.from('rate_limits').delete().neq('key', '');
  const a = new Client(), b = new Client(), c = new Client(), anon = new Client();
  const an = `smoke_pv_a_${run}`, bn = `smoke_pv_b_${run}`, cn = `smoke_pv_c_${run}`;
  const aUser = await signup(a, an);
  const bUser = await signup(b, bn);
  await signup(c, cn);

  console.log('Blocking');
  await a.call('POST', `/api/follows/${bn}`);
  await b.call('POST', `/api/follows/${an}`);
  let r = await a.call('POST', `/api/users/${bn}/block`);
  check('block → 200', r.status === 200, r.json);
  const { data: follows } = await db.from('follows').select('follower_id').or(`and(follower_id.eq.${aUser.id},following_id.eq.${bUser.id}),and(follower_id.eq.${bUser.id},following_id.eq.${aUser.id})`);
  check('follows in both directions removed', follows?.length === 0, follows);
  r = await b.call('GET', `/api/users/${an}`);
  check('blocked person can’t see the blocker’s profile (404)', r.status === 404, r.status);
  r = await a.call('GET', `/api/users/${bn}`);
  check('blocker doesn’t see the blocked profile either (404)', r.status === 404, r.status);
  r = await b.call('POST', `/api/follows/${an}`);
  check('blocked person can’t follow', r.status >= 400, r.status);
  r = await b.call('POST', '/api/messages', { receiverUsername: an, text: 'hello' });
  check('blocked person can’t message', r.status >= 400 && r.status < 500, r.status);
  r = await a.call('GET', '/api/user/blocks');
  check('my blocked list shows them', r.json.blocked?.some((x) => x.username === bn), r.json);
  r = await b.call('GET', '/api/user/blocks');
  check('the blocked person’s list is their own (empty)', r.status === 200 && r.json.blocked?.length === 0, r.json);
  r = await a.call('POST', `/api/users/${an}/block`);
  check('can’t block yourself (400)', r.status === 400, r.status);
  r = await a.call('POST', '/api/users/smoke_pv_nobody_zz/block');
  check('unknown account → 404', r.status === 404, r.status);
  r = await anon.call('POST', `/api/users/${bn}/block`);
  check('logged out → 401', r.status === 401, r.status);
  r = await a.call('DELETE', `/api/users/${bn}/block`);
  check('unblock → 200', r.status === 200, r.json);
  r = await b.call('GET', `/api/users/${an}`);
  check('after unblocking, the profile is visible again', r.status === 200, r.status);

  console.log('\nAccount deletion');
  const { data: cRow } = await db.from('users').select('id').eq('username', cn).single();
  // Give C some data to clean up: a follow, a trip and a stored file.
  await c.call('POST', `/api/follows/${an}`);
  await db.from('trips').insert({ owner_id: cRow.id, title: 'Smoke trip', start_date: '2027-01-01', end_date: '2027-01-02', request: {}, plan: {}, catalog: [] });
  const filePath = `${cRow.id}/smoke-${run}.webp`;
  const up = await db.storage.from('media').upload(filePath, new Uint8Array([82, 73, 70, 70]), { contentType: 'image/webp' });
  check('test file stored', !up.error, up.error?.message);

  r = await c.call('DELETE', '/api/user/account', { password: 'wrong-password', confirm: 'DELETE' });
  check('wrong password → 401, nothing deleted', r.status === 401, r.status);
  r = await c.call('DELETE', '/api/user/account', { password: PASSWORD, confirm: 'delete' });
  check('without typing DELETE → 400', r.status === 400, r.status);
  r = await anon.call('DELETE', '/api/user/account', { password: PASSWORD, confirm: 'DELETE' });
  check('logged out → 401', r.status === 401, r.status);
  r = await c.call('DELETE', '/api/user/account', { password: PASSWORD, confirm: 'DELETE' });
  check('delete account → 200', r.status === 200 && r.json.filesRemoved >= 1, r.json);
  r = await c.call('GET', '/api/auth/me');
  check('signed out afterwards', r.status === 401, r.status);
  const { data: gone } = await db.from('users').select('id').eq('id', cRow.id);
  check('user row deleted', gone?.length === 0);
  const { data: trips } = await db.from('trips').select('id').eq('owner_id', cRow.id);
  check('their trips deleted', trips?.length === 0);
  const { data: fl } = await db.from('follows').select('follower_id').eq('follower_id', cRow.id);
  check('their follows deleted', fl?.length === 0);
  const { data: files } = await db.storage.from('media').list(cRow.id);
  check('their files deleted from storage', (files ?? []).length === 0, files);
  const { data: logs } = await db.from('audit_logs').select('action, user_id').eq('action', 'account.deleted').order('created_at', { ascending: false }).limit(1);
  check('deletion is audit-logged without keeping the link to the person', logs?.[0]?.user_id === null, logs);
  r = await new Client().call('POST', '/api/auth/login', { identifier: cn, password: PASSWORD });
  check('can’t log in to the deleted account', r.status === 401, r.status);

  console.log(`\n${failures ? `✗ ${failures} check(s) failed` : '✓ all checks passed'}`);
}

try {
  await main();
} finally {
  const { data: users } = await db.from('users').select('id').like('username', 'smoke\\_pv\\_%');
  for (const u of users ?? []) {
    const { data: f } = await db.storage.from('media').list(u.id);
    if (f?.length) await db.storage.from('media').remove(f.map((o) => `${u.id}/${o.name}`));
  }
  if (users?.length) await db.from('users').delete().in('id', users.map((u) => u.id));
  console.log(`Cleaned up ${users?.length ?? 0} test accounts.`);
}
process.exit(failures ? 1 : 0);
