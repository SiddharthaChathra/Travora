# Travora — Security

_Last updated 2026-11-16 (end of Phase 2). This file describes how the app is secured **today**. Open work is listed at the end._

## 1. Architecture in one paragraph

The browser never talks to the database. Every table in Postgres has Row Level Security **enabled with no policies** for the `anon` and `authenticated` roles, and table privileges are revoked from both. The public (publishable) key shipped to browsers can therefore read and write nothing; this was verified against the live project (`401 permission denied`). All data access goes through Next.js route handlers in `src/app/api/**` that use the server-only service-role key (`src/lib/server/db.ts`, guarded by `import 'server-only'`). Authentication, authorisation, privacy and validation are enforced in that layer.

## 2. Authentication and sessions

| Control | Implementation |
|---|---|
| Password hashing | bcrypt, cost 12 (`BCRYPT_COST`). Login compares against a real dummy hash when the account doesn't exist, so timing doesn't reveal registered usernames. |
| Password policy | 8–128 chars with lower, upper, digit and symbol (`passwordSchema`). Mirrors the signup checklist. |
| Access token | HS256 JWT, **15 minutes**, issuer + audience checked, `alg` pinned. Signed with `JWT_SECRET` (≥32 chars). If it's missing or short, every request fails with a generic 500 — there is no fallback secret. |
| Refresh token | 256-bit random, stored only as SHA-256. **Rotated on every use.** Presenting a rotated token more than 30 s later is treated as theft and revokes that session (`rotateRefreshToken`). The 30 s window absorbs two tabs refreshing at once. |
| Cookies | `tv_at` (access), `tv_rt` (refresh, path `/api/auth`), `tv_dev` (device secret). All `httpOnly`, `SameSite=Lax`, `Secure` in production. No token is ever readable by page JavaScript or stored in localStorage. |
| Multi-account (Instagram-style) | A device is identified by `sha256(tv_dev)`. Switching or listing accounts only works for sessions on that device, proven by the httpOnly secret — a client-supplied device id is ignored. |
| Password reset | 6-digit code from `crypto.randomInt`, stored as a salted hash, valid 15 min, max 5 wrong attempts, one active code per user. The code is **only** emailed (Resend) — never returned in an API response. In development without `RESEND_API_KEY` it is printed to the **server** console. A successful reset signs the account out on every device. Responses are identical whether or not the account exists. |

## 3. Authorisation and privacy

- `requireUser()` is the single entry point for authenticated routes.
- **Privacy** is enforced in one place for single items (`canViewContent`, unit-tested) and in SQL for lists (`can_view`, `feed_posts`, `visible_stories`) so filtering happens before `LIMIT` and pagination stays correct. Private posts return **404**, not 403, so their existence isn't confirmed.
- **Blocks** win over follows everywhere (feed, stories, likes, comments, messages, follows, suggestions).
- **Account rules:** only normal travellers can be private; switching to Vlogger forces public and auto-approves pending requests; switching back requires an explicit public/private choice; businesses are always public (`account-type.ts`, unit-tested).
- **IDOR:** every mutation derives the acting user from the token, never from the body (the old `senderId` in messages is ignored).

## 4. Input handling

- Every request body is parsed with a Zod schema (`src/lib/validations.ts`); unknown or malformed input gets a 400 with field errors.
- Database queries use equality filters only. User input is never interpolated into PostgREST filter strings (the old `.or(\`username.eq.${input}\`)` pattern is gone). Usernames are restricted to `[a-z0-9._]{3,30}`.
- Feed page size is capped at 50.
- Unknown errors are logged server-side and returned as a generic message — no database error text reaches the client (`route()` wrapper).

## 5. CSRF, headers and transport

- Mutating requests with a cross-site `Origin` are rejected (`assertSameOrigin`), on top of `SameSite=Lax` cookies.
- Headers on every response (`next.config.ts`): Content-Security-Policy (default `self`, explicit allow-list per resource type, `frame-ancestors 'none'`, `object-src 'none'`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and HSTS (2 years, preload) in production. `X-Powered-By` is removed.

## 6. Media uploads

- Authenticated, rate-limited, max 10 files per request.
- Type decided by **magic bytes**, not by filename or client MIME type. HTML/SVG disguised as images and HEIC/unknown containers are rejected.
- Size limits: images 10 MB, videos 50 MB; bucket also enforces 50 MB and an allow-list of MIME types.
- Images are decoded and **re-encoded to WebP**, which strips EXIF/XMP including GPS location, and defeats polyglot files. Tested in `tests/unit/media.test.ts`.
- Stored in Supabase Storage under `<userId>/<random-uuid>.<ext>`. Only the server can write. Posts and stories may only reference URLs in our bucket.

## 7. Abuse controls

Postgres-backed fixed-window rate limits (`check_rate_limit`), shared across serverless instances:

| Bucket | Limit |
|---|---|
| Login | 10 / 15 min per IP and per identifier |
| Signup | 5 / hour per IP |
| Password reset | 5 / hour per IP and per identifier |
| Token refresh | 60 / 15 min per IP |
| Writes (posts, likes, comments, follows, stories) | 120 / min per user |
| Messages | 60 / min per user |
| Uploads | 30 / hour per user |

The limiter fails **open** if the database call errors, and logs the failure.

## 8. Audit log

`audit_logs` records signup, login, failed login, logout, logout-all, account switch, saved-account removal, refresh-token reuse, password-reset request and completion, account-type and privacy changes — with user, IP and user agent.

## 9. Secrets

| Secret | Where | Notes |
|---|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | `.env.local` / host env | Server only. Full database access — never prefix with `NEXT_PUBLIC_`. |
| `JWT_SECRET` | `.env.local` / host env | ≥32 random chars. Rotating it signs everyone out after ≤15 min. |
| `RESEND_API_KEY` | host env | Needed in production for reset emails. |
| `NEXT_PUBLIC_SUPABASE_*` | public | Safe to expose: the database grants it nothing. |

`.env*` is git-ignored. **The previous Supabase project's publishable key was committed in `test-table.js`;** that file is deleted and the project no longer exists, so the key is dead.

## 10. How it's tested

- `npm test` — 37 unit tests (tokens, privacy rules, account transitions, upload sniffing + EXIF stripping, validation).
- `node tests/e2e/api-smoke.mjs` against a running server — 54 end-to-end checks on the real database, including forged tokens, filter injection, refresh-token theft, the old account-switch takeover, cross-site requests, disguised uploads and private-content leaks.
- Supabase security advisor: no warnings (only the intentional "RLS enabled, no policy" notices).

## 11. Known gaps / next steps

| Item | Why it's open |
|---|---|
| Nonce-based CSP (drop `'unsafe-inline'` for scripts) | Needs per-request nonces via `proxy.ts`, which forces dynamic rendering; planned with the page split. |
| Large uploads on Vercel | Vercel functions cap request bodies at ~4.5 MB. Videos need direct-to-storage signed uploads plus a server-side finalise/validate step. |
| Video metadata stripping | Needs ffmpeg; not available on free serverless tiers. Videos are stored as uploaded. |
| Media of private accounts is public-by-URL | Bucket is public-read with unguessable UUID paths. Signed URLs for private accounts are a follow-up. |
| 2FA (TOTP), login alerts, session list UI | Phase 8 (Polish/security). |
| Reporting, moderation, data export/delete | Phase 8. |
| Breached-password check | Planned (k-anonymity HIBP range API). |
| Email verification on signup | Needs a mail provider configured. |
