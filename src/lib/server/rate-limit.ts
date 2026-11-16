import 'server-only';
import { db } from './db';
import { tooManyRequests } from './http';

export const LIMITS = {
  login: { limit: 10, windowSeconds: 15 * 60 },
  signup: { limit: 5, windowSeconds: 60 * 60 },
  passwordReset: { limit: 5, windowSeconds: 60 * 60 },
  refresh: { limit: 60, windowSeconds: 15 * 60 },
  write: { limit: 120, windowSeconds: 60 },
  upload: { limit: 30, windowSeconds: 60 * 60 },
  message: { limit: 60, windowSeconds: 60 },
  geocode: { limit: 30, windowSeconds: 60 },
  usernameCheck: { limit: 60, windowSeconds: 60 },
} as const;

/** Postgres-backed fixed-window limiter (works across serverless instances on the free tier). */
export async function rateLimit(bucket: keyof typeof LIMITS, identity: string) {
  const { limit, windowSeconds } = LIMITS[bucket];
  const { data, error } = await db().rpc('check_rate_limit', {
    p_key: `${bucket}:${identity}`,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });
  if (error) {
    // Fail open on limiter outages, but keep a trace.
    console.error('[rate-limit] check failed:', error);
    return;
  }
  if (data === false) throw tooManyRequests();
}
