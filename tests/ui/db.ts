import fs from 'fs';
import { createClient } from '@supabase/supabase-js';

/** Service-role client for test setup only (reads .env.local). */
function testDb() {
  const env = Object.fromEntries(
    fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
      .filter((l) => l && !l.startsWith('#') && l.includes('='))
      .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
  );
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
}

/**
 * Runs a setup query, retrying transient network errors ("fetch failed") so a blip on a slow
 * connection doesn't fail an unrelated test. Real errors still fail after 3 attempts.
 */
async function withRetry<T>(label: string, fn: () => PromiseLike<{ data: T; error: { message: string } | null }>): Promise<T> {
  let last: unknown;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const { data, error } = await fn();
      if (!error) return data;
      last = new Error(`${label}: ${error.message}`);
    } catch (e) {
      last = e;
    }
    await new Promise((r) => setTimeout(r, 800 * attempt));
  }
  throw last;
}

/** The suite signs up several accounts; start each run with fresh rate-limit windows. */
export async function resetRateLimits() {
  await withRetry('reset rate limits', () => testDb().from('rate_limits').delete().neq('key', ''));
}

async function userId(username: string) {
  const data = await withRetry('find user', () => testDb().from('users').select('id').eq('username', username).single());
  return (data as { id: string }).id;
}

/** Grants staff access (normally done with scripts/make-admin.mjs). */
export async function makeAdmin(username: string) {
  await withRetry('make admin', () => testDb().from('users').update({ is_admin: true }).eq('username', username));
}

/** Inserts a post directly (skips the upload pipeline, which other tests cover). */
export async function insertPost(username: string, caption: string, kind: 'post' | 'reel' | 'vlog' = 'post') {
  const author = await userId(username);
  await withRetry('insert post', () =>
    testDb().from('posts').insert({ author_id: author, caption, kind, media: [{ url: '/brand/icon-512.png', type: 'image' }] }),
  );
}

/**
 * Stops promotions left running by earlier test accounts. The feed shows one promoted post at a
 * time, so a leftover one (e.g. from a failed run) would hide the one a test just started.
 */
export async function stopTestPromotions() {
  const users = await withRetry('find test accounts', () => testDb().from('users').select('id').like('username', 'smoke\_%').limit(2000));
  const ids = (users as { id: string }[]).map((u) => u.id);
  if (ids.length) await withRetry('stop test promotions', () => testDb().from('posts').update({ promoted_until: null }).in('author_id', ids).not('promoted_until', 'is', null));
}
