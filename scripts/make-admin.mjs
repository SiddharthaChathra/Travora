// Grants or removes Travora staff (admin) access. Admin can only be set here, never through the API.
// Usage: node scripts/make-admin.mjs <username>            grant
//        node scripts/make-admin.mjs <username> --revoke   remove
// Reads NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from .env.local.
import fs from 'fs';
import { createClient } from '@supabase/supabase-js';

const [username, flag] = process.argv.slice(2);
if (!username || (flag && flag !== '--revoke')) {
  console.error('Usage: node scripts/make-admin.mjs <username> [--revoke]');
  process.exit(1);
}

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
    .filter((l) => l && !l.startsWith('#') && l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
);
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

const isAdmin = flag !== '--revoke';
const { data, error } = await db.from('users').update({ is_admin: isAdmin }).eq('username', username.toLowerCase().replace(/^@/, '')).select('id, username');
if (error) throw error;
if (!data.length) {
  console.error(`No account named @${username}.`);
  process.exit(1);
}
await db.from('audit_logs').insert({ action: isAdmin ? 'admin.granted' : 'admin.revoked', user_id: data[0].id, metadata: { via: 'scripts/make-admin.mjs' } });
console.log(`${isAdmin ? 'Granted' : 'Removed'} admin access for @${data[0].username}. They may need to reload the app.`);
