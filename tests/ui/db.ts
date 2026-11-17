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

/** The suite signs up several accounts; start each run with fresh rate-limit windows. */
export async function resetRateLimits() {
  const { error } = await testDb().from('rate_limits').delete().neq('key', '');
  if (error) throw error;
}

async function userId(username: string) {
  const { data, error } = await testDb().from('users').select('id').eq('username', username).single();
  if (error) throw error;
  return data.id as string;
}

/** Grants staff access (normally done with scripts/make-admin.mjs). */
export async function makeAdmin(username: string) {
  const { error } = await testDb().from('users').update({ is_admin: true }).eq('username', username);
  if (error) throw error;
}

/** Inserts a post directly (skips the upload pipeline, which other tests cover). */
export async function insertPost(username: string, caption: string) {
  const { error } = await testDb()
    .from('posts')
    .insert({ author_id: await userId(username), caption, media: [{ url: '/brand/icon-512.png', type: 'image' }] });
  if (error) throw error;
}
