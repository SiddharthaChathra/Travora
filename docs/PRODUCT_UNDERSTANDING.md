# Travora — Product Understanding

_Phase 1 deliverable. Written after reading the whole repository on 2026-11-16. Nothing in this document has been changed in code yet._

## 1. What Travora is

Travora is a social platform for travellers. It combines:

- **Instagram-style social features:** posts, stories with highlights, reels, live streams, follows and follow requests, and private or public profiles.
- **YouTube-style creator features:** vlogger channels, communities on a channel, and long-form vlog discovery.
- **An AI trip planner, the flagship feature:** it turns "I want to go to X" into a day-by-day itinerary you can follow. The itinerary is grounded in real places and prefers businesses that are on Travora.

Travel businesses (agencies, hotels and restaurants, called "Ventures" in the current UI) are first-class accounts. They can build an audience, promote offers, collect reviews and receive leads.

## 2. The problem it solves

Today a traveller **plans** in one app (Google, ChatGPT or blogs), **finds stays and agencies** in another (Booking, MakeMyTrip or Maps), and **shares memories** in a third (Instagram or YouTube). Trust is fragmented: reviews, creators and businesses live in separate silos.

Travora puts discovery, planning, booking leads and sharing in one trusted community:

- **Travellers** plan with an assistant that recommends places real community members have reviewed and visited.
- **Vloggers** get discovery and a ranking that rewards consistent, genuine engagement.
- **Businesses** get a direct audience of people who are actively planning trips, plus attribution showing how many leads Travora sent them.

## 3. Repository and stack

| Area | What exists |
|---|---|
| Framework | Next.js **16.2.9** (App Router, Turbopack), React 19.2, TypeScript 5. `AGENTS.md` warns that this Next.js version has breaking changes, and that the docs to follow are in `node_modules/next/dist/docs/`. |
| Styling | Tailwind v4 is installed but is hardly used. Styling is mostly ~780 inline `style={{}}` objects plus `globals.css`. Animation uses framer-motion. |
| Data | Supabase (Postgres) through `@supabase/supabase-js`. The client is created with the **public anon key**, including on the server (`src/lib/supabase.ts`). |
| Auth | Custom: bcryptjs, jsonwebtoken, an httpOnly cookie `travora_session`, and per-device refresh tokens stored in the `device_sessions` table. It does not use Supabase Auth. |
| Validation | Zod (`src/lib/validations.ts`) for signup, login, posts and messages. |
| Maps | Leaflet with Supercluster clustering, OSRM public routing, and ipapi.co for IP geolocation fallback. |
| External APIs | open.er-api.com for exchange rates. There are image and video placeholders from Unsplash, Mixkit, DiceBear and via.placeholder. |
| Tests | **None.** There is no test runner, no test script and no test files. |
| CI/CD and deployment | **None** for this app. |
| Unrelated code | `backend/` (FastAPI and Prisma), `frontend/`, `docker-compose.yml` and `ARCHITECTURE.md` belong to a **different project**, the "Coastal Erosion Intelligence Platform". The parent folder `../backend` is an empty NestJS starter. `src/lib/db.ts` is a leftover SQLite helper: it is unused, untracked, and imports `sqlite3`, which is not installed. |

### Database: what the code expects

The repository only defines `users`, `business_profiles` and `password_resets` (`src/lib/schema.sql`, in SQLite syntax), and `device_sessions` (`supabase/migrations/002_device_sessions.sql`). The code also queries `posts`, `stories`, `messages` and `notifications`. `fix-foreign-keys.sql` references `comments`, `post_likes` and `follows`. **None of these tables have a migration in the repo.** They were created by hand in the Supabase dashboard, so the schema can't be reproduced.

> **Could not verify:** the Supabase project in `.env.local` (`zvchufelnsnnsenzkilv.supabase.co`) returns **NXDOMAIN**, meaning the domain does not exist. The project has probably been deleted or removed after a free-tier pause. The Supabase connector I have access to also returns "permission denied" for it. I therefore couldn't inspect the live schema, RLS policies or data. Everything below is based on the code alone.

## 4. Architecture as built

- `src/app/page.tsx` is the **entire app shell** in one client component of **13,567 lines**. It holds 261 `useState` calls and 42 `useEffect` calls. It contains the landing page, login, signup, forgot password, home feed, stories, reels, search and explore, the map, messages, profile, create post, live, the live studio, the AI chat drawer, the account switcher and the onboarding flows. Navigation inside it is an `activeTab` state, not routes, so these views have no URLs, deep links or shareable pages.
- Separate routes exist for `/settings/*` (26 pages), `/venture/*` (15 pages, the business portal), `/trip-planner` and `/trip-planner/[destination]`, and `/vlog/[id]`.
- Contexts: `AuthContext` (tokens in localStorage, device ID, multi-account), `ThemeContext` (dark and light) and `SettingsContext` (only `reduceMotion`, stored in localStorage).
- There are 20 API route handlers under `src/app/api`. Each one re-implements JWT verification with a hardcoded fallback secret.

## 5. Feature inventory

Status key: ✅ works end to end · 🟡 half-built (UI exists, partial or mock data) · 🔴 broken · ⬜ missing.

### 5.1 Accounts and authentication

| Feature | Status | Notes |
|---|---|---|
| Signup (traveller or business) | 🟡 | Works against the DB. Traveller sub-type is normal or vlogger. Business sub-type is `agency` or `hotel` only, with **no restaurant**. The business form asks for a registration number, phone, address, website and booking model. There is no GST field, no map location, no verification step and no multi-step guidance beyond the current form. |
| Login (username or email) | ✅ / ⚠️ | Works, but the `.or()` filter interpolates raw user input, which is a PostgREST filter injection risk. There is no rate limiting. |
| Role-based routing | 🟡 | Business users are redirected to `/venture/dashboard`, and the venture layout guards on `role`. Vloggers have no distinct home. |
| Multi-account switching (Instagram-style) | 🟡 / ⚠️ | Implemented with `device_sessions`. Insecure: the device ID is client-chosen and acts as a bearer secret (see `AUDIT.md`). |
| Token refresh | 🟡 | Refresh tokens rotate, but there is no reuse detection. The access token lives for **7 days** and is also stored in localStorage. |
| Forgot or reset password | 🔴 / ⚠️ | The OTP is **returned in the API response** and logged to the console, which allows account takeover. `Math.random` is used. There's no attempt limit. The frontend calls `/api/auth/verify-otp`, which **does not exist**. |
| Logout, logout-all, remove account from device | 🟡 | Works, but any logged-in user can act on any device ID. |
| 2FA, login alerts, session list UI | ⬜ | |
| Private or public profile | ⬜ | There's a toggle in `settings/privacy` that is UI only. The DB has no privacy column, and no API enforces privacy. |
| Normal ↔ Vlogger switch | 🟡 | `PUT /api/user/update` changes `traveller_type`. There is no explainer, no privacy handling and no confirmation. |
| Account-type badge on profiles | 🟡 | Shown in some places (the account switcher and settings), but not consistently. |
| Data export and delete | ⬜ | |

### 5.2 Traveller social features

| Feature | Status | Notes |
|---|---|---|
| Home feed | 🔴 | Calls `/api/feed`, but the client parses `post.images.startsWith(...)` while the API returns an **array**, so images break. There are no follow-graph or privacy filters, and `limit` is unbounded user input. |
| Create post (photo or carousel) | 🟡 | `/api/upload` writes to `public/uploads` on local disk, which **does not work on Vercel or any serverless host**. There are no type or size checks, no EXIF stripping, and no authentication on upload. `/api/posts` works. |
| Likes, saves, comments | 🔴 | The client calls `/api/posts/[id]/like`, `/save` and `/comments`. **These routes don't exist.** The UI updates optimistically, and the changes are lost on reload. |
| Follow or unfollow, follow requests | 🔴 | The client calls `/api/follows/[username]`, which **doesn't exist**. The follow-requests panel uses mock data. |
| Stories (24h) | 🔴 | The API returns `{stories:[...]}`, but the client expects a bare array, so **stories never render from the DB**. There's no story creation API and no seen tracking. |
| Story highlights | 🟡 | A UI modal with mock data only. |
| Reels (short video) | 🟡 | UI with Mixkit sample videos. There is no upload, storage or API. |
| Vlogs (long video) | 🟡 | `/vlog/[id]` page with mock data. There is no channel model. |
| Live streaming | 🟡 | The "live studio" shows your own webcam locally through `getUserMedia`. **Nothing is broadcast**: there's no WebRTC, ingest or viewers. The live player plays sample videos. |
| Direct messages | 🔴 | The API exists, but the client expects a bare array while the API returns `{messages}`. There is no realtime, no read receipts, and no block or privacy checks. |
| Notifications | 🔴 | The client reads `data.data`, but the API returns `{notifications}`, so nothing shows. No API creates notifications. |
| Explore and search | 🟡 | Client-side search over mock data, plus a "Command-K AI search" overlay. There's no search API, no hashtag pages and no location pages. |
| Suggestions | 🟡 | Returns 5 arbitrary users. `mutualConnections` is `Math.random()`. |
| Hashtags and location tags | 🟡 | Hashtags are parsed from captions on the client. There are no tag or location entities. |
| Trip check-ins | ⬜ | |
| Interactive world map | 🟡 | Leaflet with clustering over hardcoded destinations, OSRM directions and IP geolocation. A "checkout" flow is mock. |
| "The Trail" (trip stops UI) | 🟡 | Mock data. It links to the map and the chat. |
| Settings (26 pages) | 🟡 | Almost all UI only. Nothing is persisted, except reduce-motion in localStorage. |

### 5.3 Business ("Venture") portal

| Feature | Status | Notes |
|---|---|---|
| Dashboard, listings, bookings, packages, sponsorships, ads, payments, team, messages, settings | 🟡 | **All 15 pages run on hardcoded mock data**, and none of them call an API. The charts (`ChartCard`) are custom SVG over fixed arrays. |
| Business has the same social features as travellers | ⬜ | Business users are sent to `/venture` and can't use the social shell as their own channel. |
| Restaurants | ⬜ | Only `agency` and `hotel` exist. |
| Reviews and ratings | ⬜ | Star ratings shown in the UI are mock numbers. |
| Promotions, CTAs, offers with expiry | ⬜ | |
| Analytics and attribution (UTM, referral) | ⬜ | |
| AI for businesses | ⬜ | |
| Business ranking | ⬜ | |

### 5.4 AI

| Feature | Status | Notes |
|---|---|---|
| AI chat assistant ("Travora AI Planner" drawer) | 🟡 | **Rule-based keyword matching** with canned text (`page.tsx` ~line 2694). It makes no LLM call. |
| Trip planner (`/trip-planner`) | 🟡 | A polished 9-step UI: trip basics, visa, currency and splits, flights, partner stays, editable itinerary, local spots, budget dashboard and return checklist. Data comes from `MOCK_DESTINATIONS`, which has about 6 hand-written destinations. **Any other destination gets generated placeholder content**, such as "Central Heritage Museum of X" and fake airlines. That breaks the rule never to invent places or prices. Exchange rates are real (open.er-api.com). `/api/destinations/[name]` always returns 404. |
| Tool calling, place validation, weather, web search, attribution | ⬜ | |
| Evaluation set | ⬜ | |

### 5.5 Communities and rankings

| Feature | Status |
|---|---|
| Communities (YouTube-style community tab) | ⬜ The UI has none. |
| Vlogger ranking and leaderboards | ⬜ The UI shows "milestone rarity" badges, but there is no score. |
| Business ranking | ⬜ |

### 5.6 Branding and UI

- Logo: `logo-dark.png` and `logo-light.png` plus a `Logo.tsx` component. It's raster only.
- The visual language is dark glassmorphism with gradients and many emoji, plus hand-made inline styles. It looks rich on a laptop. On mobile, the 13.5k-line single component, desktop-first inline styles and heavy framer-motion use mean slow loads and inconsistent spacing and typography. There are no design tokens beyond a few CSS variables. A full assessment and the theme proposals come at the UI decision point.

## 6. What's missing to reach the vision (summary)

1. **A reproducible backend.** Migrations for every table, RLS, a server-only service-role client, and storage for media (Supabase Storage or Cloudinary).
2. **A routed app structure.** Split `page.tsx` into real routes and components so that profiles, posts and vlogs are linkable and mobile performance is acceptable.
3. **Working social core APIs.** Likes, comments, saves, follows and requests, stories, notifications, DMs, and privacy enforcement.
4. **The account model.** Privacy, creator switching rules, the restaurant type, the multi-step signup and business verification.
5. **The business rebuild.** Real data, reviews, promotions, analytics and rankings.
6. **The real AI trip planner.** An LLM with tool calling over OSM, Nominatim, Overpass, OpenTripMap, Open-Meteo and Wikivoyage, with Travora businesses first, attribution, and an evaluation set.
7. **Communities and the vlogger ranking.**
8. **Security hardening, tests and CI.**

## 7. Decisions and inputs needed from the owner

- **Supabase project:** is the old project gone? A fresh free-tier project is needed. I can supply all migrations, but you must create the project and give me the URL, the anon key and the **service-role key** (in `.env.local` only, never committed).
- **LLM provider for the planner:** free tier. My recommendation is Google Gemini (free tier) or Groq. This needs an API key from you.
- **UI theme and logo:** you pick from my proposals, per your instructions.
