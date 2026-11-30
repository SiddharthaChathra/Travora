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
  enquiry: { limit: 10, windowSeconds: 60 * 60 },
  review: { limit: 10, windowSeconds: 60 * 60 },
  report: { limit: 20, windowSeconds: 60 * 60 },
  event: { limit: 120, windowSeconds: 60 },
  // AI: per person, and an app-wide daily cap that keeps us inside the free Gemini quota.
  ai: { limit: 30, windowSeconds: 60 * 60 },
  // Trip planning also calls free map and weather services, so it has its own, tighter limit.
  tripPlan: { limit: 8, windowSeconds: 60 * 60 },
  tripEdit: { limit: 120, windowSeconds: 60 * 60 },
  aiDaily: { limit: Number(process.env.AI_DAILY_LIMIT ?? 800), windowSeconds: 24 * 60 * 60 },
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

/**
 * True the first time `key` is seen within the window, false after that (used to count a
 * profile view once per viewer per half hour). Never throws; on errors it says "first".
 */
export async function firstInWindow(key: string, windowSeconds: number): Promise<boolean> {
  const { data, error } = await db().rpc('check_rate_limit', { p_key: `once:${key}`, p_limit: 1, p_window_seconds: windowSeconds });
  if (error) {
    console.error('[rate-limit] once-check failed:', error);
    return true;
  }
  return data !== false;
}
