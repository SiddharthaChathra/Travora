import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { randomCode, randomSecret, safeEqual, sha256, signAccessToken, verifyAccessToken } from '@/lib/server/tokens';

const SECRET = 'a'.repeat(48);
const claims = { userId: '6f1c2c1e-6b7a-4b5e-9a37-0c0b1b2d3e4f', username: 'asha', role: 'traveller' as const };

describe('access tokens (SEC-01)', () => {
  it('round-trips valid claims', () => {
    expect(verifyAccessToken(signAccessToken(claims, SECRET), SECRET)).toEqual(claims);
  });

  it('rejects a token signed with a different secret (the old hardcoded fallback)', () => {
    const forged = signAccessToken(claims, 'travora_super_secret_jwt_key_12345');
    expect(verifyAccessToken(forged, SECRET)).toBeNull();
  });

  it('rejects alg=none and tokens without issuer/audience', () => {
    const none = jwt.sign({ username: 'asha', role: 'traveller' }, '', { algorithm: 'none', subject: claims.userId });
    expect(verifyAccessToken(none, SECRET)).toBeNull();
    const noAudience = jwt.sign({ username: 'asha', role: 'traveller' }, SECRET, { subject: claims.userId });
    expect(verifyAccessToken(noAudience, SECRET)).toBeNull();
  });

  it('rejects expired tokens', () => {
    const expired = jwt.sign({ username: 'asha', role: 'traveller', exp: Math.floor(Date.now() / 1000) - 10 }, SECRET, {
      subject: claims.userId,
      issuer: 'travora',
      audience: 'travora-web',
    });
    expect(verifyAccessToken(expired, SECRET)).toBeNull();
  });

  it('rejects an unknown role', () => {
    const bad = jwt.sign({ username: 'asha', role: 'admin' }, SECRET, { subject: claims.userId, issuer: 'travora', audience: 'travora-web' });
    expect(verifyAccessToken(bad, SECRET)).toBeNull();
  });

  it('expires within 15 minutes', () => {
    const decoded = jwt.decode(signAccessToken(claims, SECRET)) as jwt.JwtPayload;
    expect(decoded.exp! - decoded.iat!).toBe(15 * 60);
  });

  it('returns null for missing or garbage input', () => {
    expect(verifyAccessToken(undefined, SECRET)).toBeNull();
    expect(verifyAccessToken('not-a-jwt', SECRET)).toBeNull();
  });
});

describe('random secrets and codes (SEC-07)', () => {
  it('generates unique 256-bit secrets', () => {
    const a = randomSecret();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(randomSecret()).not.toBe(a);
  });

  it('generates 6-digit codes, zero-padded', () => {
    for (let i = 0; i < 200; i++) expect(randomCode()).toMatch(/^\d{6}$/);
  });

  it('hashes deterministically and compares in constant time', () => {
    expect(sha256('x')).toBe(sha256('x'));
    expect(safeEqual(sha256('x'), sha256('x'))).toBe(true);
    expect(safeEqual(sha256('x'), sha256('y'))).toBe(false);
    expect(safeEqual('short', 'longer')).toBe(false);
  });
});
