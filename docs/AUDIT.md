# Travora — Audit

_Phase 2 input. Audited on 2026-11-16 from the code, `tsc` (passes), and ESLint (**220 errors, 211 warnings**). The live database couldn't be inspected because the Supabase host doesn't resolve (see PRODUCT_UNDERSTANDING §3)._

**Severity:** **Critical** means account takeover or a full data breach is possible now · **High** means a serious security or data-integrity problem, or a core flow is broken · **Medium** means a noticeable bug, a UX defect or tech debt that blocks features · **Low** means polish or hygiene.

Each item has an ID so fixes and tests can reference it.

## Status after Phase 5: AI trip planner (2026-11-17)

Design, providers and honesty rules: `docs/TRIP_PLANNER.md`. Free-tier terms: `docs/FREE_TIER.md`. Product ideas: `docs/ROADMAP.md`.

| Status | Item |
|---|---|
| ✅ Verified complete | **AI trip planner (BUG-09).** Guided four-step form (dates and travellers, budget and transport, origin and 1–3 destinations or AI destination ideas checked against the map, preferences) with the server's own validation in the browser and a saved draft. Plans are built from Wikipedia and OpenStreetMap places, verified Travora businesses, MET Norway weather and road routes; the model only picks catalogue ids. Day-by-day timeline with travel legs, opening-hour checks, journeys, stays, a deterministic budget (sourced vs estimated, contingency, per person, ways to save), sources and attribution. Tested live end to end (API and browser, phone and desktop). |
| ✅ Verified complete | **Editing and persistence.** Trips saved to the database (private), list at `/trips`, reorder, move, remove, replace with another real place, add a place or your own item with your own cost, change times, re-plan one day (keeps your edits), share by link (read-only, no home address), stop sharing (old link dies), delete. Version conflicts return 409. |
| ✅ Verified complete | **Access control.** Another user's trip is 404 for read, edit and delete; logged-out requests are 401; guessed share tokens are 404. |
| ✅ Verified complete | **Feasibility and budget honesty.** Unrealistic budgets are reported as over with computed savings (never lowered); trips that can't fit their dates get concrete revisions (extra days, flights, fewer stops); days that overrun are flagged; closed or unknown opening hours are flagged. |
| ✅ Verified complete | **Failure handling.** Overpass, Wikipedia, routing, weather and exchange-rate outages degrade with a notice; too little place data or AI unavailability returns a retry message and invents nothing. Unit-tested with mocks, and observed live (Overpass "at capacity", Gemini 503s). |
| ✅ Done and tested | **Travora businesses in plans.** Verified hotels and restaurants within 30 km appear as stays and meals with their real rating and profile link; a stay is priced from its lowest listed room price. Agencies can now list **destinations they run trips to** (new profile field, shown on their page), and plans list matching agencies with a link to enquire. Each plan that newly includes a business counts as an **appearance in AI trip plans** on its analytics. |
| ✅ Fixed (found this phase) | The home screen's **"Travora AI Planner" chat** answered with canned keyword text and offered **"Book Stay Now" on invented listings**, ending in a fake "booking confirmed". The chat now opens the real planner. The invented listings are removed everywhere they appeared (reel "Stay at" pills, the live-stream stay card, the explore "Where to stay" list, and the vlog "featured stay" card that linked to deleted `/venture/listings` pages), along with their booking dialog. Explore now links to the planner and to verified businesses. Map cards no longer show invented nightly prices. |
| ✅ Fixed (found this phase) | Planned trips lived only in `localStorage`; the profile's Saved tab now lists your trips from the account. |
| ✅ Fixed (found by tests) | Wikipedia coordinates are paginated (only 10 per request by default), which hid most places; weather icons showed "Cloudy" for "partly cloudy"; later forecast days were dropped; the form skipped date checks on step 1 because Zod skips cross-field rules while any field is invalid. All fixed with tests. |
| ✅ Fixed | `npm test` failed in every file when run from a lowercase `c:\` folder, because Vitest loaded itself twice. `npm test` now starts Vitest through `scripts/run-vitest.mjs` with an upper-case drive letter, so it passes from either. |
| ⏳ Pending external configuration | Commercial-use routing (`GEOAPIFY_API_KEY` or a self-hosted `OSRM_URL`) and a self-hosted Overpass (`OVERPASS_URLS`) before launch; the defaults are free but non-commercial or best-effort. |
| ⚠️ Known limits | No free source exists for train/bus/flight schedules or fares, hotel availability or live traffic: these are estimates with links to official sites. Public Overpass instances are often busy; without them a plan has fewer restaurants and no opening hours (it says so). Gemini Flash models were often overloaded; the planner tries Flash-Lite first. A plan takes 15–60 s. |
| ✅ Done and tested (2026-11-21) | **Blocking.** Profiles have More → Block / Report account; Settings → Blocked accounts is real (it was a hard-coded list). Blocking removes follows both ways and hides each profile from the other. 13 live API checks plus a browser test. |
| ✅ Done and tested (2026-11-21) | **Account deletion** in Settings → Account (password plus typed DELETE): files in storage, the account and everything linked to it are deleted; sign-in stops working. The page used to show an invented phone number and birth date, fake 2FA and login-alert switches, and a save button that only showed an alert; those are gone. 12 live checks plus a browser test. |
| ✅ Done and tested (2026-11-21) | **Live (BUG-15) made honest.** Live streaming needs a paid media service (`docs/FREE_TIER.md`), so the simulated broadcast is gone: the Live tab and the Create screen's "Go Live" now say "Coming soon" and offer **Post a live replay**. Removed: the sample "live" streams by invented creators with made-up viewer counts, the studio with a stream key and an `rtmp://live.travora.com` server address Travora doesn't control, the webcam preview, the dashboard's simulated viewers and likes, the fake chat, and the floating player. **Video posts now work end to end:** the post form accepts MP4, WebM and MOV, and the home feed plays videos inline (it used to drop them). A debug log that printed on every render of the home screen is also gone. Browser-tested on phone and desktop. |
| ✅ Fixed and tested (2026-11-30) | **Home side panel uses real data.** "Suggested for you" showed three invented accounts with stock photos, and its Follow button only changed the screen (no follow was saved). "Explore Travel Vlogs" showed four invented vlogs with made-up views and likes, inflated by a counter on every visit, and every new account started out "following" an invented account. Now: suggestions come from the server and Follow is a real follow; "Latest travel vlogs" lists real vlog posts and is hidden when there are none. The old profile tab no longer shows other people's invented vlogs as yours. Browser test: `tests/ui/home-panel.spec.ts`. |
| ✅ Fixed and tested (2026-11-30) | **Direct messages are real.** The inbox used built-in sample contacts with automatic replies, and the Messages tray showed a hard-coded "2 unread" with sample avatars. Now: a new inbox endpoint (`GET /api/messages/conversations`: latest message and unread count per person, blocked people left out) and a new Messages screen with real conversations, a thread that checks for new messages every 5 seconds, sending, and starting a chat by username. The tray shows the real unread count and opens Messages. Also fixed: a profile's Message button opened the home feed instead of the chat (the page read the address before in-app navigation finished); on desktop the floating tray covered Send; on phones the message box sat behind the bottom tabs and the AI shortcut covered Send. Browser test: `tests/ui/messages.spec.ts`. |
| ✅ Built and tested (2026-12-01) | **Settings are real.** Migration `20261201000015_settings.sql`: `user_settings` (validated preferences), `user_lists` (mute posts/stories, restrict, close friends, hide story), story audience, held comments, mention notifications, creator verification. The server enforces each one: notification switches (checked before a notification is created), muted authors left out of the feed and tray, restricted accounts' comments visible only to them and the post owner (and no notifications from them), hidden words (custom list plus an optional built-in list) hold comments back for everyone but the writer, who can comment (everyone / followers / people you follow / off), who can message (with replies always allowed), who can @mention you, like counts hidden while browsing or on your own posts, close-friends stories and hiding your stories from people. Also: story archive, a JSON download of your data (no password hash), account status from real moderation decisions, browser permission states, accessibility (text size, reduce motion, contrast; saved to the account), the AI trip planner's writing language, and creator verification (links, not ID documents) with a staff queue at `/admin/creators`. Removed the content-preference and story-sharing pages (nothing behind them at the time); only paid subscriptions say 'Coming soon'. |
| ✅ Built and tested (2026-12-01) | **Stories, Instagram-style.** Posting a story from the app (there was no way to before), close-friends audience, 'seen by' (the app never reported views, so seen rings and view lists didn't work; fixed), replies and quick reactions arriving as messages with a story preview, sharing a story in a message (the receiver sees it only if allowed), the owner's reply and sharing settings, and highlights on profiles (close-friends stories only shown to close friends). The viewer shows the real time instead of a 'Travel Buddy' label and plays video stories. Browser tests: `tests/ui/stories.spec.ts`, `tests/ui/settings-real.spec.ts`. |
| ✅ Fixed (2026-12-01) | **Bugs found while testing.** Feed posts never loaded their existing comments ('View all 0 comments'). Toggle switches had a 0×0 checkbox, so assistive tech and automation saw the real control as off-screen; it now covers the switch. A settings save used a Zod partial schema that refilled every other setting with its default, so changing one setting reset the rest; now only the keys sent are saved (unit-tested). |
| ✅ Fixed and tested (2026-12-01) | **Sample content removed from the home app.** Search finds real people (new `GET /api/users/search`: prefix match on username or name, wildcards taken literally, blocked accounts hidden, rate-limited). Reels load real reel posts, with server likes and an empty state; posts with a video can be shared as a post, reel or vlog. Follow requests in notifications come from the server and Confirm/Delete really accept or decline them; 'someone followed you' notifications no longer show fake Confirm buttons. Removed: the level/XP chip, sample live streams and live chat, the old sample chat with automatic replies (it also requested a sample user's messages on every load), the never-opened mini inbox, sample reels and profile posts, an invented follower count, invented post counts, 'daily visitors' and star ratings on places, and the composer's schedule, draft, visibility, cross-posting and notification controls (none were saved; the step now says who will see the post). The 20 Settings pages with no backend show 'Coming soon' (and a 'Soon' tag in the list) instead of saving nothing; account, account type, privacy, blocked, profile and help are real. New browser tests: `tests/ui/real-content.spec.ts`. |
| ✅ Fixed and tested (2026-11-21) | **Phone layout (UX-07).** On phones the top bar sat *beside* the content instead of above it, taking a ~145 px column and squeezing every screen (feed posts started 40% of the way across). The phone layout now stacks top bar, content and bottom tabs; content uses the full width at 320, 412 and 430 px with no sideways scrolling. The floating messages/notifications tray, which covered the bottom tabs on phones, is hidden there (the bottom tabs have Messages and the top bar has the bell); tablets and desktops are unchanged. Full browser suite: 44 passed. |
| ✅ Done (2026-11-21) | **Database indexes** for the 18 foreign keys the Supabase performance advisor flagged, so account deletion doesn't scan whole tables. The security advisor shows only the intended "RLS on, no policies" notices. |
| ✅ Decided (2026-11-21) | **Visual direction and logo (Part 10).** Three alternative concepts and four logo directions were mocked up; the owner chose to keep the current Postcard Sky theme and 3D camera logo. Nothing changed in the app. |
| ✅ Fixed at the root (2026-11-30) | The dev server reloaded every page in a loop (seen 2026-11-21, back after a restart on 2026-11-30). Cause: Turbopack's experimental on-disk dev cache (`turbopackFileSystemCacheForDev`) went stale between restarts. It is now off in `next.config.ts`; pages load once after a fresh start and after a restart (checked both). Cost: a slower first start. |

## Status after the Phase 4 follow-up (2026-11-17)

| Status | Item |
|---|---|
| ✅ Done and tested | **Audience demographics.** Travellers can optionally share birth year and gender (at signup and in Edit profile; "Prefer not to say" is the default). Businesses see anonymous age, gender and country shares of their visitors and new followers, counted per person, and **no breakdown appears until at least 5 people are in it**. Under-13 birth years are refused. |
| ✅ Fixed (found this phase) | **Edit profile was fake**: "Save" only showed an alert, and the bio was pre-filled with invented text. It now saves name, username (live availability check), bio, website, country, photo and the optional demographics. |
| ✅ Done | **No traveller gamification on business accounts**: the level chip is hidden, and the home app's profile tab sends businesses to their real public page (no levels, XP, milestones or countries). |
| ✅ Built, waiting for the key | **AI features (Google Gemini):** caption ideas from your photo when posting; offer copy and review-reply drafts for businesses; plain-language insights on the business dashboard; "What travellers say" review highlights on business profiles. All suggestions are editable and nothing is posted automatically. They switch on when `GEMINI_API_KEY` is set. |
| ✅ Done | Project moved out of OneDrive to `C:\dev\travora`. |

## Status after Phase 4 — business rebuild (2026-11-17)

Every business page now runs on real data; the old demo screens are gone.

| Status | Item |
|---|---|
| ✅ Done and tested | **Business profile:** description, opening hours (with "Open now", including past-midnight hours), amenities, price range, WhatsApp, photo gallery, and packages / rooms / menu items / services with prices. |
| ✅ Done and tested | **Actions on every business:** Enquire, Book (website, UTM-tagged), Call, WhatsApp, Directions, Website. Each tap is counted anonymously. |
| ✅ Done and tested | **Offers** with an end date and optional code, and **promoted posts** (verified businesses, up to 3 at a time, up to 14 days, labelled "Promoted" with a button, at most once per person every 6 hours, never shown to followers or across blocks). |
| ✅ Done and tested | **Enquiries (lead inbox):** travellers send dates, party size and a message; businesses reply, complete or decline; travellers see replies at `/enquiries`; notifications both ways. |
| ✅ Done and tested | **Reviews:** stars, text and photos; one per traveller per business; "Verified visit" only from a completed enquiry; one public business reply; report button; moderators can hide (excluded from ratings and rankings). |
| ✅ Done and tested | **Rankings:** separate leaderboards for agencies and for stays & food (Bayesian average, recency, volume, response rate, verified weight), recomputed hourly by pg_cron, public at `/businesses`, badge on profiles. Formula: `docs/RANKINGS.md`. |
| ✅ Done and tested | **Analytics:** profile views, reach, impressions, followers, button clicks by type, enquiries, reply time, website visits, reviews per month, audience countries, per-post engagement; 7/30/90 days with change vs the previous period. Accessible charts with tables. |
| ✅ Done and tested | **Moderation queue** at `/admin/reports`, grouped by item. |
| ✅ Fixed (found this phase) | The traveller map's **"Instant Book"** and the trail's **"Partner deal"** took fake payments for invented hotels and showed "Booking confirmed". Removed; both now link to verified businesses. |
| ✅ Fixed (found this phase) | Business accounts were always sent to the dashboard, so they **couldn't post or open messages**. Fixed. |
| ✅ Fixed (found this phase) | **Playwright silently skipped test files** that OneDrive had synced (Node reports them as symlinks). Fixed in `playwright.config.ts`; the full suite runs again (30 tests). |
| ✅ Removed | Demo-only business pages (listings, packages, bookings, sponsorships, ads, payments, team) and their localStorage demo data. |
| ⏳ Next phase | **AI for businesses** (captions, review-reply suggestions, insight summaries) and "appearances in AI trip plans" need the AI provider key; they come with the AI trip planner. |
| ⏳ Not built (needs your decision) | **Payments and bookings with payment:** every Indian payment gateway charges per transaction (no free tier). **Team accounts** (several staff on one business). Both are on the suggestions list. |
| ⚠️ Known limit | Audience **demographics** beyond country aren't collected (Travora doesn't ask age or gender), so only countries are shown. |

## Status after Phase 3 — account model and signup (2026-11-17)

| Status | Item |
|---|---|
| ✅ Done and tested | Guided signup at `/signup`: traveller → Personal/Creator, or business → agency/hotel/restaurant → business details (registration no., optional GSTIN, contact, booking model) → map pin + address → login details. Live username check. Old inline signup form removed from `page.tsx`. |
| ✅ Done and tested | Business accounts start as **Verification pending**; the map pin is required by the server, not only the UI. Business signup lands on `/venture/dashboard`. |
| ✅ Done and tested | Settings → Account type: Personal/Creator cards, one-time Creator explainer, "Keep public / Go private" on switching back. Business accounts see their type and verification status. |
| ✅ Done and tested | Settings → Privacy is now real (it used to show a fake "saved" alert). The toggle is locked with the reason shown for Creator and Business accounts; the server rejects it too. |
| ✅ Done | Account-type badge on your own profile header. |
| ✅ Fixed (found this phase) | **Maps were blank.** CARTO basemaps now need a key. Maps now use OpenFreeMap vector tiles (free, no key, no request limits; real light and navy dark styles), with OpenStreetMap raster tiles as a fallback on devices without a hardware GPU. Attribution is shown on every map (it was switched off on the Discover map). |
| ✅ Done and tested | **Real public profiles** at `/u/<username>` (shareable): real post/follower/following counts, account-type badge with business verification, "Follows you", real "Followed by …" mutuals, follow / request / unfollow, Message button (`/?tab=messages&to=`), posts/reels/vlogs grid with a viewer. Private accounts show the header only; blocked pairs get 404. Feed authors and reel names now open these pages instead of an invented profile. |
| ✅ Done and tested | **Business verification review.** Admin queue at `/admin/verifications` (pending / verified / rejected): registration, GSTIN with offline check-digit result and a link to the official GST portal search, contact, address and map. Approve, reject with a required reason, or revoke. The business gets a notification from "Travora", sees the reason on its dashboard and can fix and resubmit at `/venture/verification`; editing checked details on a verified business sends it back for review. Approval sets the verified tick. Audit-logged; two reviewers can't overwrite each other. |
| ✅ Done and tested | **GSTIN check digit** (official algorithm) on signup, edits and in the review queue; catches typos and invented numbers. |
| ✅ Done and tested | **Geocoding at scale, still free:** shared Postgres cache (7 days), an app-wide 1 request/second slot for Nominatim shared by all server instances, and Photon (komoot) as an automatic fallback. |
| ✅ Fixed (found this phase) | Business header showed a hard-coded **"Verified Partner" and "Trust Score: 98%"** to every business; replaced with the real status badge. Business pages had **no navigation on phones** (sidebar hidden) and a desktop gap; now a bottom tab bar and full-width layout. |
| ✅ Fixed (found this phase) | Chat sent **fake auto-replies** ("Nice! Let me know.") to any person; now only the three built-in sample contacts reply automatically. |
| ⚠️ Can't be automated for free | Confirming a GSTIN is **registered** to this business needs the GST portal; it has no free API (search needs a captcha; GSP APIs are paid). Reviewers use the portal link in the queue. |
| ⏳ Still demo data (later phases) | Business dashboard numbers/charts (business rebuild), reels and the chat contact list (traveller features). |

## Status after Phase 2 (2026-11-16)

| Status | IDs |
|---|---|
| ✅ Fixed and tested (follow-up round) | BUG-08 (resumable direct-to-storage uploads; 6 MB video verified) · ARC-06 (ESLint **0 errors**, from 220; 189 warnings remain — unused variables and `<img>` hints) · OneDrive dev-cache corruption (Turbopack disk cache disabled inside OneDrive folders) · browser testing (Playwright suite, mobile + desktop) |
| ✅ Fixed and tested | SEC-01, SEC-02, SEC-03, SEC-04, SEC-05, SEC-06, SEC-07, SEC-09, SEC-10, SEC-11, SEC-12, SEC-13, SEC-14 (headers; nonce CSP open), SEC-15, SEC-16, SEC-19 · BUG-01, BUG-02, BUG-03, BUG-04, BUG-05, BUG-06, BUG-07, BUG-10, BUG-11, BUG-12, BUG-16 · ARC-02, ARC-03, ARC-08 |
| 🟡 Partly fixed | SEC-08 (direct resumable uploads with server validation done; video metadata stripping open) · SEC-17 (audit log done; 2FA, login alerts, session UI open) · ARC-05 (stray files removed; `prompts/` kept) |
| ⏳ Open, planned in a later phase | SEC-20 (accepted: username availability must be shown at signup; rate-limited) · BUG-09 (AI planner phase) · BUG-13 (settings persistence) · BUG-14 (business rebuild) · BUG-15 (live streaming) · ARC-01, ARC-07, UX-01…UX-07 (page split + UI theme, after you pick a direction) |
| ✅ Resolved by owner decision | ARC-04 (coastal-erosion project removed from the repo; untracked leftovers incl. its `.env` moved to `../_removed_coastal_project_leftovers/`) · SEC-18 photos in `public/uploads/` kept by choice |

How each fix works is in `docs/SECURITY.md`. Tests: `npm test` (unit) and `tests/e2e/api-smoke.mjs` (end to end).

## A. Security

| ID | Sev | Finding | Location |
|---|---|---|---|
| SEC-01 | **Critical** | **The JWT signing secret falls back to a hardcoded string**, `travora_super_secret_jwt_key_12345`, and `.env.local` has no `JWT_SECRET`, so the fallback is in use. Anyone who reads this repo can forge a token for any user ID. The fallback is copied into 7 files. | `lib/session.ts`, `api/auth/me`, `api/posts`, `api/messages`, `api/notifications`, `api/user/*` |
| SEC-02 | **Critical** | **The password-reset OTP is returned in the API response** (`otp`) and logged to the server console. Anyone can reset anyone's password knowing only their email. | `api/auth/forgot-password` |
| SEC-03 | **Critical** | **The server uses the public anon key for every query.** For the backend to work, the anon role must be allowed to read and write `users` (including `password_hash`), `password_resets`, `device_sessions` and `messages`. That key ships to every browser (`NEXT_PUBLIC_`), so anyone can query those tables directly through the Supabase REST API. The `device_sessions` RLS policy is literally `USING (true) WITH CHECK (true)` for all roles. _I couldn't verify the live policies because the project is unreachable._ | `lib/supabase.ts`, `supabase/migrations/002_device_sessions.sql` |
| SEC-04 | **Critical** | **Account switching lets an attacker take over another account.** `switch-account` accepts any valid token plus a body `deviceId` and `targetUserId`. If a session exists for that pair, it mints tokens for the target user. It doesn't check that the caller owns the device or holds that account's refresh token. A device ID leaked through logs, XSS or a shared machine becomes a takeover key. | `api/auth/switch-account` |
| SEC-05 | High | **IDOR on device sessions.** `saved-accounts`, `logout-all` and `remove-account` trust a client-supplied `deviceId`. Any logged-in user can list the accounts (emails and profiles) saved on another device, or log that device out. | `api/auth/saved-accounts`, `logout-all`, `remove-account` |
| SEC-06 | High | **PostgREST filter injection.** User input is interpolated into `.or(...)` filter strings. Commas, dots or parentheses in `identifier` or `username` change the query logic. | `api/auth/login`, `api/auth/signup` |
| SEC-07 | High | **The reset OTP is weak and can be brute-forced.** It's 6 digits from `Math.random`, there's no attempt limit, there's no rate limit, it's valid for 1 hour, and it's stored in plaintext. | `api/auth/forgot-password`, `reset-password` |
| SEC-08 | High | **Upload has no authentication, type checks or size limit.** It writes to `public/` on local disk. Anyone can upload HTML or SVG files containing script (stored XSS) or fill the disk. It doesn't strip EXIF, so GPS locations leak. Local-disk writes also don't work on serverless hosts. | `api/upload` |
| SEC-09 | High | **No rate limiting or bot protection anywhere**, including on login, signup, forgot-password and messages. | all routes |
| SEC-10 | High | **Tokens are stored in localStorage.** The access token (7-day lifetime) and the 30-day refresh token are both in localStorage, so any XSS can steal them. Access tokens should be short-lived (about 15 minutes), and refresh tokens should live only in httpOnly cookies. | `context/AuthContext.tsx`, `lib/session.ts` |
| SEC-11 | High | **Refresh tokens rotate but reuse isn't detected.** A stolen refresh token keeps working until the real user refreshes. Refreshing takes `userId` from the request body instead of binding the token to the session. | `api/auth/refresh` |
| SEC-12 | High | **No privacy model.** There's no `is_private` column. The feed, stories, profiles and messages ignore privacy, blocks and follow state. The feed returns every post from every user. | `api/feed`, `api/stories`, schema |
| SEC-13 | Medium | **Raw database error messages are returned to clients** (`error.message`), which leaks schema details. | most routes |
| SEC-14 | Medium | **No security headers.** There's no CSP, HSTS, X-Frame-Options, Referrer-Policy or Permissions-Policy. | `next.config.ts` |
| SEC-15 | Medium | **CSRF.** Cookie-authenticated mutation routes (`/api/posts`, `/api/messages`, `/api/user/update`) rely on SameSite=Strict alone. There's no origin check. | — |
| SEC-16 | Medium | **Weak password policy.** The minimum is 6 characters, with no breached-password or strength check. bcrypt uses cost 10; it should be at least 12, or argon2id. | `lib/validations.ts` |
| SEC-17 | Medium | **No audit log, login alerts, 2FA or session list.** | — |
| SEC-18 | Medium | **User-uploaded photos are committed to git** (5 files in `public/uploads/`) and may contain EXIF GPS data. A Supabase publishable key is also hardcoded in the committed `test-table.js`. | repo |
| SEC-19 | Medium | **`feed?limit=` has no upper bound**, which lets a request dump the whole table and cost the database. | `api/feed` |
| SEC-20 | Low | **Signup messaging enables user enumeration.** The signup error confirms whether an email or username already exists. | `api/auth/signup` |

## B. Broken flows and bugs

| ID | Sev | Finding | Location |
|---|---|---|---|
| BUG-01 | High | **Like, save, comment and follow call routes that don't exist** (`/api/posts/[id]/like`, `/save`, `/comments`, `/api/follows/[username]`). The UI updates optimistically and the change is silently lost. | `page.tsx` ~1934, 2792, 2820, 2843 |
| BUG-02 | High | **Stories never render.** The client checks `Array.isArray(data)`, but the API returns `{success, stories}`. | `page.tsx` ~1527 |
| BUG-03 | High | **Notifications never render.** The client reads `data.data` with uppercase `LIKE` and `actor.username` fields, but the API returns `{notifications}` with different fields. Nothing creates notifications either. | `page.tsx` ~1568 |
| BUG-04 | High | **Feed images break.** The client calls `post.images.startsWith()` on an array, the error is caught, and the image list ends up nested inside another array. | `page.tsx` ~1735 |
| BUG-05 | High | **The DM history never loads.** The client expects an array but the API returns `{messages}`. The client also sends `senderId`, which the API ignores. | `page.tsx` ~1797 |
| BUG-06 | High | **The forgot-password flow calls `/api/auth/verify-otp`, which doesn't exist.** Error messages mention "backend server on port 5000", which is stale. | `context/AuthContext.tsx` ~471 |
| BUG-07 | High | **The schema can't be reproduced.** Only 4 of about 11 tables have DDL. `schema.sql` is SQLite syntax (`DATETIME`, `TEXT` IDs) while production is Postgres with UUIDs. | `src/lib/schema.sql` |
| BUG-08 | High | **Uploads go to the local filesystem**, which fails on Vercel or Render free tiers. | `api/upload` |
| BUG-09 | Medium | **The trip planner fabricates content.** Any destination outside about 6 mocks gets invented attractions, airlines, prices and visa text. `/api/destinations` always returns 404. | `trip-planner/TripPlannerClient.tsx` |
| BUG-10 | Medium | **Signup isn't atomic.** It does a user insert then a profile insert, with a manual delete on failure. A crash in between leaves orphan users. The pre-check also races against the unique constraints. | `api/auth/signup` |
| BUG-11 | Medium | **Signup returns the un-normalised username and email**, while the database stores the lowercase versions. | `api/auth/signup` |
| BUG-12 | Medium | **Suggestions fake their data.** `mutualConnections` is random, and the 5 suggested users are arbitrary. | `api/user/suggestions` |
| BUG-13 | Medium | **The privacy toggle and 25 other settings pages don't persist anything.** | `app/settings/*` |
| BUG-14 | Medium | **The business portal (15 pages) is entirely mock data.** | `app/venture/*` |
| BUG-15 | Medium | **"Live" doesn't broadcast**; it only previews your own webcam locally. | `page.tsx` ~1108 |
| BUG-16 | Low | **The 7-day access token is also used as the cookie session**, and the refresh path only sets the cookie when the session is active. | `api/auth/refresh` |

## C. Architecture, dead code and bad patterns

| ID | Sev | Finding |
|---|---|---|
| ARC-01 | High | **`src/app/page.tsx` is a 13,567-line client component** with 261 `useState` and 42 `useEffect` calls. Every view is one bundle. Views have no routes, URLs or server rendering. This is the root cause of most of the UX, performance and maintainability problems. |
| ARC-02 | High | **Auth verification is copy-pasted in about 15 routes**, mixing cookie auth and Bearer auth inconsistently. It needs one `requireUser()` helper. |
| ARC-03 | High | **No tests, no test runner, no CI.** |
| ARC-04 | Medium | **An unrelated project is mixed into the repo**: `backend/` (FastAPI), `frontend/`, `docker-compose.yml` and `ARCHITECTURE.md` belong to the "Coastal Erosion" platform. |
| ARC-05 | Medium | **Dead or stray files**: `src/lib/db.ts` (SQLite, imports an uninstalled package), `test-posts.js`, `test-table.js`, `error.html` (a saved Next error page), `fix-foreign-keys.sql`, `prompts/`, and `puppeteer` in dependencies (unused, about 300 MB). |
| ARC-06 | Medium | **ESLint reports 220 errors**: 131 `no-explicit-any`, 100 unused variables, 26 `set-state-in-effect`, 10 impure-render calls (`Math.random` in render), plus `immutability` and `refs` errors. |
| ARC-07 | Medium | **About 780 inline style objects and no design tokens.** Tailwind is installed but unused. |
| ARC-08 | Low | **API response shapes are inconsistent** (`{feed}`, `{data}`, bare arrays), and `token` is duplicated as `accessToken` for "backward compatibility". |

## D. UI/UX (mobile first)

| ID | Sev | Finding |
|---|---|---|
| UX-01 | High | **Mobile performance is poor.** The whole app is one client bundle with 91 raw `<img>` tags (no `next/image`), autoplaying Mixkit videos and 17 MB of public assets (5.5 MB of PNG icons). Lighthouse 90+ isn't reachable without splitting the app and optimising images. _Not measured yet; I'll measure once the app runs against a live DB._ |
| UX-02 | High | **Navigation is state, not routes.** The back button and deep links don't work, and you can't share a profile, post or vlog URL. |
| UX-03 | Medium | **Desktop-first inline layouts.** Mobile needs a consistent bottom navigation, safe-area insets and gesture support for stories and reels (swipe and hold). |
| UX-04 | Medium | **Accessibility.** 7 images are missing alt text, emoji are used as icons without labels, focus states are inconsistent, and colour contrast on the glass panels needs checking against WCAG AA. |
| UX-05 | Medium | **No loading states.** There are no skeleton loaders, and empty or error states fall back silently to mock data, so users can't tell real content from fake. |
| UX-06 | Low | **Typography and spacing are inconsistent** because there's no type scale. |
| UX-07 | High | **The logged-in home screen is broken on phones.** Seen in real-browser screenshots (390 px wide): the desktop two-column layout is squeezed, leaving an empty left column and a narrow feed. Fix with the mobile-first layout in the UI phase. |

## E. Fix plan (order)

1. **Foundation.** Add a test runner (Vitest), a new Supabase project with full migrations and RLS, a server-only service-role client, `requireUser()`, env validation that fails fast on a missing `JWT_SECRET`, and security headers.
2. **Critical and high security fixes** SEC-01 to SEC-12, each with a test.
3. **API contract fixes** BUG-01 to BUG-08, implementing the missing like, save, comment, follow, stories and notification routes, with Supabase Storage for uploads.
4. **Remove dead code** (ARC-04, ARC-05) and fix the ESLint errors.
5. **Split `page.tsx` into routes and components** (ARC-01). This happens together with the UI theme work after you pick a direction, so the UI isn't restyled twice.

Steps 1–3 require a working Supabase project (see the open inputs in PRODUCT_UNDERSTANDING §7).
