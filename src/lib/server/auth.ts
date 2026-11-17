import 'server-only';
import type { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { db, must } from './db';
import { serverEnv, isProduction } from './env';
import { unauthorized } from './http';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  REFRESH_TOKEN_TTL_SECONDS,
  randomSecret,
  sha256,
  signAccessToken,
  verifyAccessToken,
  type AccessClaims,
} from './tokens';

/**
 * Session model
 * - tv_dev: httpOnly random device secret. The DB stores only sha256(secret) as
 *   device_id, so a device can't be impersonated by guessing or reading an ID.
 * - tv_rt:  httpOnly refresh token for the active account (path /api/auth).
 *   Rotated on every use; replaying an old one revokes the session.
 * - tv_at:  httpOnly 15-minute access token (JWT). Never readable by JS.
 */
export const COOKIE = { access: 'tv_at', refresh: 'tv_rt', device: 'tv_dev' } as const;

/** Window in which a just-rotated refresh token is treated as a concurrent-tab race, not theft. */
const ROTATION_GRACE_MS = 30_000;
const DEVICE_COOKIE_TTL_SECONDS = 365 * 24 * 60 * 60;

export const BCRYPT_COST = 12;

let dummyHash: Promise<string> | null = null;
/** A real bcrypt hash to compare against when an account doesn't exist, so timing doesn't reveal which usernames are registered. */
export function dummyPasswordHash(): Promise<string> {
  dummyHash ??= bcrypt.hash(randomSecret(), BCRYPT_COST);
  return dummyHash;
}

const baseCookie = () =>({ httpOnly: true, secure: isProduction(), sameSite: 'lax' as const });

export const USER_PUBLIC_COLUMNS =
  'id, username, email, full_name, phone, avatar_url, bio, website_url, country, role, traveller_type, is_private, is_verified, is_admin, birth_year, gender, created_at';

export interface DbUser {
  id: string;
  username: string;
  email: string;
  full_name: string;
  phone: string | null;
  avatar_url: string | null;
  bio: string | null;
  website_url: string | null;
  country: string | null;
  role: 'traveller' | 'business';
  traveller_type: 'normal' | 'vlogger' | null;
  is_private: boolean;
  is_verified: boolean;
  is_admin: boolean;
  birth_year: number | null;
  gender: 'woman' | 'man' | 'non_binary' | 'other' | null;
  created_at: string;
}

export interface DbBusinessProfile {
  business_type: 'agency' | 'hotel' | 'restaurant';
  business_name: string;
  registration_number: string;
  gst_number: string | null;
  phone: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  website_url: string | null;
  booking_model: 'direct' | 'redirect';
  verification_status: 'unverified' | 'pending' | 'verified' | 'rejected';
  submitted_at: string | null;
  reviewed_at: string | null;
  review_note: string | null;
}

/** The account shape sent to the browser (never includes secrets). */
export function toClientUser(user: DbUser, business?: DbBusinessProfile | null) {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    fullName: user.full_name,
    phone: user.phone,
    avatarUrl: user.avatar_url,
    bio: user.bio,
    websiteUrl: user.website_url,
    country: user.country,
    role: user.role,
    travellerType: user.role === 'traveller' ? user.traveller_type : undefined,
    isPrivate: user.is_private,
    isVerified: user.is_verified,
    /** Only true for staff reviewers; set in the database, never through the API. */
    isAdmin: user.is_admin,
    /** Only ever sent to the account owner. */
    birthYear: user.birth_year,
    gender: user.gender,
    businessProfile: business
      ? {
          businessType: business.business_type,
          businessName: business.business_name,
          registrationNumber: business.registration_number,
          gstNumber: business.gst_number,
          phone: business.phone,
          address: business.address,
          latitude: business.latitude,
          longitude: business.longitude,
          websiteUrl: business.website_url,
          bookingModel: business.booking_model,
          verificationStatus: business.verification_status,
          submittedAt: business.submitted_at,
          reviewedAt: business.reviewed_at,
          /** Reviewer's reason, shown to the business when rejected. */
          reviewNote: business.review_note,
        }
      : undefined,
  };
}
export type ClientUser = ReturnType<typeof toClientUser>;

export async function loadClientUser(userId: string): Promise<ClientUser | null> {
  const user = must(await db().from('users').select(USER_PUBLIC_COLUMNS).eq('id', userId).maybeSingle()) as DbUser | null;
  if (!user) return null;
  let business: DbBusinessProfile | null = null;
  if (user.role === 'business') {
    business = must(await db().from('business_profiles').select('*').eq('user_id', userId).maybeSingle()) as DbBusinessProfile | null;
  }
  return toClientUser(user, business);
}

// ---------------------------------------------------------------------------
// Request authentication
// ---------------------------------------------------------------------------

export function currentUser(req: NextRequest): AccessClaims | null {
  return verifyAccessToken(req.cookies.get(COOKIE.access)?.value, serverEnv().JWT_SECRET);
}

export function requireUser(req: NextRequest): AccessClaims {
  const user = currentUser(req);
  if (!user) throw unauthorized();
  return user;
}

// ---------------------------------------------------------------------------
// Devices and sessions
// ---------------------------------------------------------------------------

/** Hashed device id for this browser, or null if it has no device cookie yet. */
export function deviceIdFrom(req: NextRequest): string | null {
  const secret = req.cookies.get(COOKIE.device)?.value;
  return secret ? sha256(secret) : null;
}

/** Ensures the browser has a device secret; returns the hashed device id. */
export function ensureDevice(req: NextRequest, res: NextResponse): string {
  const existing = req.cookies.get(COOKIE.device)?.value;
  if (existing) return sha256(existing);
  const secret = randomSecret();
  res.cookies.set(COOKIE.device, secret, { ...baseCookie(), path: '/', maxAge: DEVICE_COOKIE_TTL_SECONDS });
  return sha256(secret);
}

interface SessionMeta {
  userAgent?: string | null;
  ipAddress?: string | null;
}

/**
 * Creates or replaces the session for (device, user), marks it active, and
 * writes fresh access + refresh cookies onto the response.
 */
export async function startSession(
  res: NextResponse,
  deviceId: string,
  user: { id: string; username: string; role: 'traveller' | 'business' },
  meta: SessionMeta = {},
) {
  const refreshToken = randomSecret();
  const supabase = db();
  must(await supabase.from('device_sessions').update({ is_active: false }).eq('device_id', deviceId));
  must(
    await supabase.from('device_sessions').upsert(
      {
        device_id: deviceId,
        user_id: user.id,
        refresh_token_hash: sha256(refreshToken),
        previous_token_hash: null,
        is_active: true,
        user_agent: meta.userAgent ?? null,
        ip_address: meta.ipAddress ?? null,
        last_active_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000).toISOString(),
      },
      { onConflict: 'device_id,user_id' },
    ),
  );
  setAuthCookies(res, user, refreshToken);
}

export function setAuthCookies(
  res: NextResponse,
  user: { id: string; username: string; role: 'traveller' | 'business' },
  refreshToken?: string,
) {
  const access = signAccessToken({ userId: user.id, username: user.username, role: user.role }, serverEnv().JWT_SECRET);
  res.cookies.set(COOKIE.access, access, { ...baseCookie(), path: '/', maxAge: ACCESS_TOKEN_TTL_SECONDS });
  if (refreshToken) {
    res.cookies.set(COOKIE.refresh, refreshToken, { ...baseCookie(), path: '/api/auth', maxAge: REFRESH_TOKEN_TTL_SECONDS });
  }
}

export function clearAuthCookies(res: NextResponse) {
  res.cookies.set(COOKIE.access, '', { ...baseCookie(), path: '/', maxAge: 0 });
  res.cookies.set(COOKIE.refresh, '', { ...baseCookie(), path: '/api/auth', maxAge: 0 });
}

export type RefreshOutcome =
  | { kind: 'rotated'; userId: string; refreshToken: string }
  | { kind: 'grace'; userId: string }
  | { kind: 'reuse'; userId: string }
  | { kind: 'invalid' };

/**
 * Validates and rotates the refresh token for this device.
 * Replaying an already-rotated token (outside a short race window) is treated
 * as theft and revokes that account's session on this device.
 */
export async function rotateRefreshToken(deviceId: string, refreshToken: string): Promise<RefreshOutcome> {
  const supabase = db();
  const hash = sha256(refreshToken);

  const current = must(
    await supabase.from('device_sessions').select('id, user_id, device_id, expires_at').eq('refresh_token_hash', hash).maybeSingle(),
  ) as { id: string; user_id: string; device_id: string; expires_at: string } | null;

  if (current) {
    if (current.device_id !== deviceId || new Date(current.expires_at) < new Date()) return { kind: 'invalid' };
    const next = randomSecret();
    // Compare-and-swap on the old hash: if a concurrent request already rotated
    // it, no row matches and we fall back to the grace path.
    const updated = must(
      await supabase
        .from('device_sessions')
        .update({ refresh_token_hash: sha256(next), previous_token_hash: hash, last_active_at: new Date().toISOString() })
        .eq('id', current.id)
        .eq('refresh_token_hash', hash)
        .select('id'),
    ) as { id: string }[];
    if (updated.length === 0) return { kind: 'grace', userId: current.user_id };
    return { kind: 'rotated', userId: current.user_id, refreshToken: next };
  }

  const previous = must(
    await supabase.from('device_sessions').select('id, user_id, device_id, last_active_at').eq('previous_token_hash', hash).maybeSingle(),
  ) as { id: string; user_id: string; device_id: string; last_active_at: string } | null;

  if (!previous || previous.device_id !== deviceId) return { kind: 'invalid' };
  if (Date.now() - new Date(previous.last_active_at).getTime() < ROTATION_GRACE_MS) {
    return { kind: 'grace', userId: previous.user_id };
  }
  must(await supabase.from('device_sessions').delete().eq('id', previous.id));
  return { kind: 'reuse', userId: previous.user_id };
}

export interface SavedAccount {
  userId: string;
  username: string;
  fullName: string;
  avatarUrl: string | null;
  role: 'traveller' | 'business';
  travellerType?: 'normal' | 'vlogger' | null;
  businessName?: string;
  isActive: boolean;
  sessionExpired: boolean;
  lastActiveAt: string;
}

export async function savedAccounts(deviceId: string): Promise<SavedAccount[]> {
  const supabase = db();
  const sessions = must(
    await supabase
      .from('device_sessions')
      .select('user_id, is_active, last_active_at, expires_at')
      .eq('device_id', deviceId)
      .order('last_active_at', { ascending: false }),
  ) as { user_id: string; is_active: boolean; last_active_at: string; expires_at: string }[];
  if (sessions.length === 0) return [];

  const ids = sessions.map((s) => s.user_id);
  const users = must(
    await supabase.from('users').select('id, username, full_name, avatar_url, role, traveller_type').in('id', ids),
  ) as Pick<DbUser, 'id' | 'username' | 'full_name' | 'avatar_url' | 'role' | 'traveller_type'>[];
  const businesses = must(
    await supabase.from('business_profiles').select('user_id, business_name').in('user_id', ids),
  ) as { user_id: string; business_name: string }[];

  return sessions.flatMap((s) => {
    const u = users.find((x) => x.id === s.user_id);
    if (!u) return [];
    return [
      {
        userId: u.id,
        username: u.username,
        fullName: u.full_name,
        avatarUrl: u.avatar_url,
        role: u.role,
        travellerType: u.role === 'traveller' ? u.traveller_type : undefined,
        businessName: businesses.find((b) => b.user_id === u.id)?.business_name,
        isActive: s.is_active,
        sessionExpired: new Date(s.expires_at) < new Date(),
        lastActiveAt: s.last_active_at,
      },
    ];
  });
}

export async function audit(
  action: string,
  opts: { userId?: string | null; req?: NextRequest; metadata?: Record<string, unknown> } = {},
) {
  const { error } = await db().from('audit_logs').insert({
    action,
    user_id: opts.userId ?? null,
    ip_address: opts.req?.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? null,
    user_agent: opts.req?.headers.get('user-agent') ?? null,
    metadata: opts.metadata ?? {},
  });
  if (error) console.error('[audit] failed to write log:', error);
}
