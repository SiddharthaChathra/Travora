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
