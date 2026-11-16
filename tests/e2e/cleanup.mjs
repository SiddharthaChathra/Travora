// Deletes everything created by api-smoke.mjs (accounts named smoke_*, their
// media in both buckets, and rate-limit counters). Cascades remove posts,
// comments, sessions, etc.
// Usage: node tests/e2e/cleanup.mjs   (reads .env.local)
import fs from 'fs';
import { createClient } from '@supabase/supabase-js';

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l && !l.startsWith('#') && l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
);
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

const { data: users, error } = await db.from('users').select('id').like('username', 'smoke\\_%');
if (error) throw error;

let files = 0;
for (const { id } of users) {
  for (const bucket of ['media', 'uploads-pending']) {
    const { data: objects } = await db.storage.from(bucket).list(id);
    if (objects?.length) {
      await db.storage.from(bucket).remove(objects.map((o) => `${id}/${o.name}`));
      files += objects.length;
    }
  }
}
await db.from('users').delete().like('username', 'smoke\\_%');
await db.from('rate_limits').delete().neq('key', '');
console.log(`Removed ${users.length} test accounts and ${files} files.`);
