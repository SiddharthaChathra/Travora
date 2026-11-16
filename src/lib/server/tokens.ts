import crypto from 'crypto';
import jwt from 'jsonwebtoken';

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;

const ISSUER = 'travora';
const AUDIENCE = 'travora-web';

export type Role = 'traveller' | 'business';

export interface AccessClaims {
  userId: string;
  username: string;
  role: Role;
}

export function signAccessToken(claims: AccessClaims, secret: string): string {
  return jwt.sign({ username: claims.username, role: claims.role }, secret, {
    algorithm: 'HS256',
    subject: claims.userId,
    issuer: ISSUER,
    audience: AUDIENCE,
    expiresIn: ACCESS_TOKEN_TTL_SECONDS,
  });
}

/** Returns the claims, or null if the token is missing, expired, forged or malformed. */
export function verifyAccessToken(token: string | undefined, secret: string): AccessClaims | null {
  if (!token) return null;
  try {
    const payload = jwt.verify(token, secret, {
      algorithms: ['HS256'],
      issuer: ISSUER,
      audience: AUDIENCE,
    }) as jwt.JwtPayload;
    if (typeof payload.sub !== 'string' || typeof payload.username !== 'string') return null;
    if (payload.role !== 'traveller' && payload.role !== 'business') return null;
    return { userId: payload.sub, username: payload.username, role: payload.role };
  } catch {
    return null;
  }
}

/** 256-bit URL-safe random secret (refresh tokens, device secrets). */
export function randomSecret(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

/** Cryptographically random 6-digit code. */
export function randomCode(): string {
  return crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
}

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}
