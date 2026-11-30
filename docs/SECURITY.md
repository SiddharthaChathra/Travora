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
- **Admins:** `users.is_admin` can only be set in the database (`scripts/make-admin.mjs`), never through the API. `requireAdmin()` re-reads it from the database on every request (not from the token), so removing admin takes effect immediately; non-admins get 404 for admin routes. Review decisions are audit-logged and use a compare-and-set update so two reviewers can't overwrite each other.
- **Public profiles** (`/api/users/:username`) expose only public fields (no email, phone, registration number or GSTIN). Private accounts return the header but no posts unless the viewer is an accepted follower; blocked pairs get 404.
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
| Enquiries | 10 / hour per user |
| Reviews | 10 / hour per user |
| Reports | 20 / hour per user |
| Analytics events from browsers | 120 / min per user or IP |

The limiter fails **open** if the database call errors, and logs the failure.

**Third-party map services (free, no keys).**
- *Geocoding* goes through our server (`/api/geo/*` → `geocode.ts`), never from the browser. Results are cached in memory and in Postgres (`geocode_cache`, 7 days) for all instances. Before calling Nominatim, an instance claims the app-wide slot (`claim_geocoder_slot`, ≥1.1 s apart, atomic in Postgres), which keeps every instance together within Nominatim's 1 request/second policy. If Nominatim is busy or down, Photon (komoot, OpenStreetMap data) is used, throttled the same way (5/s). If both fail the API returns 503 and the pin can still be placed by hand.
- *Map tiles*: OpenFreeMap vector tiles (no keys, no request caps) rendered by MapLibre. Its web worker is served from our origin (`/vendor/`, CSP `worker-src 'self' blob:`). Devices without a hardware GPU, or if vector tiles fail to load within 10 s, fall back to OpenStreetMap raster tiles (light use only). Satellite view uses Esri World Imagery through an ArcGIS Location Platform API key (`NEXT_PUBLIC_ARCGIS_API_KEY`, free tier, Basemaps privilege only, no item access). It is a public browser key by design; it must be restricted to Travora’s domains in the ArcGIS dashboard (Developer credentials, Referrers). Without the key, development falls back to the public non-commercial endpoint.

## 8. Audit log

`audit_logs` records signup, login, failed login, logout, logout-all, account switch, saved-account removal, refresh-token reuse, password-reset request and completion, account-type and privacy changes — with user, IP and user agent.

## 8b. Business features (Phase 4)

- **Ownership on every write.** Owner routes (`/api/business/*`) take the business from the access token and filter every query by `business_id = me` (offerings, offers, enquiries, review replies, promotions). Tests confirm another business gets 404.
- **Server-only trust signals.** "Verified visit" on a review is set by the server from a completed enquiry (a client-sent flag is ignored). Verification status, rankings and analytics can't be written by clients.
- **Media.** Business, offering and review photos must be files that went through our upload pipeline (type sniffing, re-encode, EXIF/location stripped); foreign URLs are rejected.
- **Anonymous analytics.** Events store a viewer key that is an HMAC of (viewer, business, day) with a server secret, so businesses get unique counts but can't identify people, and keys can't be linked across businesses or days. Profile views are counted once per viewer per 30 minutes and never for the owner. Clients can only send click/view events, never profile views or impressions. Events older than 400 days are deleted nightly.
- **Promotions.** Only verified businesses; at most 3 at a time and 14 days each; never shown to the business itself, its followers or across a block; capped to once per viewer per 6 hours; clearly labelled "Promoted".
- **Reviews and reports.** One review per traveller per business (DB constraint); businesses can't review; blocked users can't review or enquire. Reports are one per person per item; moderators resolve all reports for an item at once; hidden reviews leave ratings and rankings; all moderation is audit-logged.
- **Enquiries** share a traveller's phone number only with that business, and only if the traveller types it.

## 8c. AI and demographics

- **Gemini runs server-side only.** `GEMINI_API_KEY` never reaches the browser. Calls use the Interactions API (v1) with `store: false`.
- **Free-tier data use.** On Gemini's free tier Google may use prompts to improve its products. Prompts therefore never include names, usernames, emails or phone numbers; insights send only aggregate numbers; review highlights send review text only. Every AI feature shows a notice.
- **Untrusted model output.** Every answer is requested as JSON with a schema and re-validated with Zod; malformed answers are dropped. Output is rendered as text (React escaping), and a person always reviews it before anything is posted.
- **Prompt injection.** User-written text is wrapped in `<user_content>` tags, which the system prompt says to treat as data; tag look-alikes inside the text are stripped.
- **Images for captions** must already be in Travora's own media storage (validated and EXIF-stripped); the server never fetches arbitrary URLs.
- **Quota protection.** 30 AI requests per person per hour, an app-wide daily cap (`AI_DAILY_LIMIT`, default 800), and cached results for review highlights (until reviews change) and insights (6 hours).
- **Demographics** (birth year, gender) are optional, returned only to the account owner, never on public profiles. Analytics events store only the age band and gender, never who the viewer is; breakdowns with fewer than 5 people are hidden.

## 8d. AI trip planner (Phase 5)

- **Ownership.** Every trip query includes `owner_id = me` in the SQL itself; anything else is 404, so trip ids can't be probed. Tested: another user's GET, PATCH and DELETE all return 404; their list never includes it.
- **Sharing.** Off by default. Turning it on creates a fresh 192-bit token; turning it off deletes the token, so old links stop working. Shared copies are `noindex`, `no-store`, and exclude the traveller's notes, the retrieved catalogue and the home address (town only, coordinates rounded to ~10 km).
- **Concurrency.** Edits carry the version they were based on; a stale version gets 409 instead of overwriting.
- **Model output is data, never instructions.** It must match a JSON schema (`model-output.ts`); places are accepted only by catalogue id; URLs, emails and phone numbers are stripped; nothing the model returns can call an API or change anything but the plan being built.
- **Prompt injection.** The traveller's notes, must-visit names and re-plan instructions are wrapped as `<user_content>`. Retrieved data (Wikipedia descriptions, OSM tags, business text) is put into the catalogue as short fields, and links from OSM are only kept if they are `http(s)`.
- **External fetches are fixed.** The server calls only the configured provider hosts; no user-supplied URL is ever fetched.
- **Abuse limits.** 8 plans or day re-plans per person per hour, plus the shared AI limits; edits 120 per hour; 100 saved trips per person; Overpass, OSRM and the geocoder are throttled app-wide in Postgres.
- **Private data to the model.** The prompt contains place names, dates, counts, budget and preferences. It never contains names, usernames, emails or phone numbers; the form tells travellers not to type contact details in notes.
- **Tables.** `trips` and `provider_cache` have RLS on with no policies and no grants for `anon`/`authenticated`. Trips cascade-delete with the account.

## 8e. Blocking and account deletion (2026-11-21)

- **Blocking** (`POST/DELETE /api/users/:username/block`, list at `GET /api/user/blocks`): removes follows in both directions; both people then get 404 for each other's profile, and the existing block checks stop messages, follows, comments, reviews and enquiries. The blocked person isn't told. Audit-logged. Profiles have More → Block / Report account; Settings → Blocked accounts lists and unblocks.
- **Account deletion** (`DELETE /api/user/account`): needs the current password and the typed word DELETE, is rate-limited like login (failed attempts are audit-logged), deletes every stored file under the user's folder in both storage buckets, then the user row, which cascades to all their data including trips. The audit entry keeps the action but not the person (`ON DELETE SET NULL`). Cookies are cleared. Tested: `tests/e2e/privacy-smoke.mjs` (25 checks) and `tests/ui/privacy.spec.ts`.
- **Settings → Account** used to show an invented phone number and birth date, fake 2FA and login-alert switches, and a "Save" that only showed an alert. It now offers only working controls: password change through the reset code, sign out everywhere, and account deletion.

## 9. Secrets

| Secret | Where | Notes |
|---|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | `.env.local` / host env | Server only. Full database access — never prefix with `NEXT_PUBLIC_`. |
| `JWT_SECRET` | `.env.local` / host env | ≥32 random chars. Rotating it signs everyone out after ≤15 min. |
| `RESEND_API_KEY` | host env | Needed in production for reset emails. |
| `GEMINI_API_KEY` | `.env.local` / host env | Server only. Google AI Studio key (free tier). Optional: AI features stay hidden without it. |
| `GEOAPIFY_API_KEY` | host env | Server only, optional. Commercial-use routing for the planner. |
| `NEXT_PUBLIC_SUPABASE_*` | public | Safe to expose: the database grants it nothing. |

`.env*` is git-ignored. **The previous Supabase project's publishable key was committed in `test-table.js`;** that file is deleted and the project no longer exists, so the key is dead.

## 10. How it's tested

- `npm test` — 72 unit tests (incl. signup step rules, the client payload matching the server schema, the GSTIN check digit, the MapLibre worker version, opening hours, prices and UTM links, verification rules, promotion slots and analytics aggregation) (tokens, privacy rules, account transitions, upload sniffing + EXIF stripping, validation).
- `node tests/e2e/api-smoke.mjs` against a running server — 77 end-to-end checks on the real database, including forged tokens, filter injection, refresh-token theft, the old account-switch takeover, cross-site requests, disguised uploads and private-content leaks; plus username checks, geocoder input validation, business signup (pending, always public, pin required, GSTIN check digit), public profile privacy, and admin routes hidden from non-admins.
- `npm run test:e2e:business` — 42 end-to-end business checks: profile content, offerings and offers, enquiries and replies, reviews and verified visits, cross-business IDOR attempts, reports and moderation, verification-gated promotions in the feed with the frequency cap, rankings, and analytics counting (deduplication, own visits excluded, no injected views).
- `npm run test:ui` — Playwright browser tests (30, mobile + desktop, plus a GPU-only vector-map test) of the real UI on mobile (Pixel 7) and desktop Chrome: the traveller and business signup wizards (incl. map pin), Personal ↔ Creator switching with its confirmations, the locked privacy toggle, public profiles (counts, badges, private lock, follow requests), the full verification cycle (pending → rejected with note → resubmit → approved → verified badge and notification), httpOnly-only session that survives reload, no tokens in localStorage, login errors, a published photo post rendering in the feed, a business filling its profile and answering an enquiry, reviews with replies, and a promoted post labelled in a traveller’s feed.
- Supabase security advisor: no warnings (only the intentional "RLS enabled, no policy" notices).

## 11. Known gaps / next steps

| Item | Why it's open |
|---|---|
| Nonce-based CSP (drop `'unsafe-inline'` for scripts) | Needs per-request nonces via `proxy.ts`, which forces dynamic rendering; planned with the page split. |
| Abandoned quarantine uploads | If a browser uploads but never calls `/api/upload/complete`, the file stays in the private `uploads-pending` bucket. Needs a scheduled cleanup (e.g. daily, delete objects older than 24 h). |
| Video metadata stripping | Needs ffmpeg; not available on free serverless tiers. Videos are stored as uploaded. |
| Media of private accounts is public-by-URL | Bucket is public-read with unguessable UUID paths. Signed URLs for private accounts are a follow-up. |
| 2FA (TOTP), login alerts, session list UI | Phase 8 (Polish/security). |
| Data export | Not built. Blocking, reporting, moderation and account deletion are done (§8e). |
| Breached-password check | Planned (k-anonymity HIBP range API). |
| Email verification on signup | Needs a mail provider configured. |
| GSTIN registration lookup | Only the format and check digit are verified automatically; registration is checked by a reviewer on the GST portal (no free API). |
| ArcGIS key referrer restriction | Set referrers for localhost and the production domain in the ArcGIS dashboard; add the key to the host’s environment variables at deploy. |
