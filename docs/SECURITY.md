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
- **Account rules:** only normal travellers can be private (the privacy API rejects anything else, so the locked toggle in Settings is backed by the server); switching to Vlogger forces public and auto-approves pending requests; switching back requires an explicit public/private choice; businesses are always public (`account-type.ts`, unit-tested).
- **IDOR:** every mutation derives the acting user from the token, never from the body (the old `senderId` in messages is ignored).

## 4. Input handling

- Every request body is parsed with a Zod schema (`src/lib/validations.ts`); unknown or malformed input gets a 400 with field errors.
- Database queries use equality filters only. User input is never interpolated into PostgREST filter strings (the old `.or(\`username.eq.${input}\`)` pattern is gone). Usernames are restricted to `[a-z0-9._]{3,30}`.
- Feed page size is capped at 50.
- Business signup requires registration number, contact number, address and a map pin (latitude/longitude) server-side; GSTIN is optional but must match the GSTIN format. New businesses start as `verification_status = 'pending'`.
- Unknown errors are logged server-side and returned as a generic message — no database error text reaches the client (`route()` wrapper).

## 5. CSRF, headers and transport

- Mutating requests with a cross-site `Origin` are rejected (`assertSameOrigin`), on top of `SameSite=Lax` cookies.
- Headers on every response (`next.config.ts`): Content-Security-Policy (default `self`, explicit allow-list per resource type, `frame-ancestors 'none'`, `object-src 'none'`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and HSTS (2 years, preload) in production. `X-Powered-By` is removed.

## 6. Media uploads

Files never pass through our serverless functions (so Vercel's ~4.5 MB request limit doesn't apply):

1. `POST /api/upload` — authenticated and rate-limited; validates declared type/size (max 10 files) and returns **one-time signed upload tokens** scoped to `uploads-pending/<userId>/<uuid>` — a **private quarantine bucket**.
2. The browser uploads directly to storage with **resumable (TUS) uploads** on the direct storage host (`/upload/resumable/sign`, token in `x-signature`), in 6 MB chunks with retries — dropped connections resume instead of restarting.
3. `POST /api/upload/complete` — the server re-checks everything from the stored bytes, then publishes to the public `media` bucket and **always deletes the quarantined original**:
   - ownership: the path must be in the caller's folder (another user's upload → 403);
   - type by **magic bytes** (first 64 bytes via a ranged read), not filename/MIME; HTML/SVG disguised as images and HEIC/unknown containers are rejected;
   - size: images 10 MB, videos 50 MB (buckets enforce 50 MB and MIME allow-lists too);
   - images are decoded and **re-encoded to WebP**, stripping EXIF/XMP including GPS and defeating polyglots (`tests/unit/media.test.ts`);
   - videos are moved without download; their declared content type must match the sniffed type.

Posts and stories may only reference URLs in our `media` bucket. Verified end to end with a 6 MB video (`tests/e2e/api-smoke.mjs`).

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
| Address search / reverse geocode | 30 / min per IP |
| Username availability check | 60 / min per IP |

The limiter fails **open** if the database call errors, and logs the failure.

**Third-party map services (free, no keys).** Geocoding goes through our server (`/api/geo/*` → `geocode.ts`) to OpenStreetMap Nominatim, following its usage policy: at most 1 request/second app-wide, an identifying User-Agent, and a 24-hour in-memory cache. If Nominatim fails, the API returns 503 and the user can still place the pin by hand. Map tiles come from `tile.openstreetmap.org` with attribution. Both are fine for light use; if traffic grows, move to a self-hosted or paid tile/geocoding provider (a decision for you, since it costs money).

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

- `npm test` — 49 unit tests (incl. signup step rules and the client payload matching the server schema) (tokens, privacy rules, account transitions, upload sniffing + EXIF stripping, validation).
- `node tests/e2e/api-smoke.mjs` against a running server — 65 end-to-end checks on the real database, including forged tokens, filter injection, refresh-token theft, the old account-switch takeover, cross-site requests, disguised uploads and private-content leaks; plus username checks, geocoder input validation, business signup (pending, always public, pin required).
- `npm run test:ui` — Playwright browser tests of the real UI on mobile (Pixel 7) and desktop Chrome: the traveller and business signup wizards (incl. map pin), Personal ↔ Creator switching with its confirmations, the locked privacy toggle, httpOnly-only session that survives reload, no tokens in localStorage, login errors, and a published photo post rendering in the feed.
- Supabase security advisor: no warnings (only the intentional "RLS enabled, no policy" notices).

## 11. Known gaps / next steps

| Item | Why it's open |
|---|---|
| Nonce-based CSP (drop `'unsafe-inline'` for scripts) | Needs per-request nonces via `proxy.ts`, which forces dynamic rendering; planned with the page split. |
| Abandoned quarantine uploads | If a browser uploads but never calls `/api/upload/complete`, the file stays in the private `uploads-pending` bucket. Needs a scheduled cleanup (e.g. daily, delete objects older than 24 h). |
| Video metadata stripping | Needs ffmpeg; not available on free serverless tiers. Videos are stored as uploaded. |
| Media of private accounts is public-by-URL | Bucket is public-read with unguessable UUID paths. Signed URLs for private accounts are a follow-up. |
| 2FA (TOTP), login alerts, session list UI | Phase 8 (Polish/security). |
| Reporting, moderation, data export/delete | Phase 8. |
| Breached-password check | Planned (k-anonymity HIBP range API). |
| Email verification on signup | Needs a mail provider configured. |
| Business verification review | Businesses stay "pending" until an admin review flow exists (business-rebuild phase). |
| Nominatim in-memory cache and throttle are per server instance | On serverless, several instances could together exceed 1 req/s under load. Fine at current scale; move the throttle to Postgres or a paid geocoder if it grows. |
