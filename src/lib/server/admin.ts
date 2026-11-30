import 'server-only';
import type { NextRequest } from 'next/server';
import { db, must } from './db';
import { notFound } from './http';
import { requireUser } from './auth';

/**
 * Admin-only routes. The flag is read from the database on every request (not from
 * the access token), so revoking admin takes effect immediately. Non-admins get 404
 * so the admin API isn't advertised.
 */
export async function requireAdmin(req: NextRequest) {
  const me = requireUser(req);
  const row = must(await db().from('users').select('is_admin').eq('id', me.userId).maybeSingle()) as { is_admin: boolean } | null;
  if (!row?.is_admin) throw notFound();
  return me;
}
