<a id="top"></a>

<div align="center">

<img src="public/brand/logo-3d.png" alt="Travora logo: a blue camera with a sunrise over mountains in its lens" width="120">

# Travora

### Plan the trip. Share the story.

A travel community where creators share real journeys, verified local businesses earn trust,<br>
and an AI trip planner turns *"I want to go to Coorg"* into a day-by-day plan you can actually follow.

<br>

![Next.js](https://img.shields.io/badge/Next.js-16-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-149ECA?style=for-the-badge&logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Postgres-3FCF8E?style=for-the-badge&logo=supabase&logoColor=white)
![Gemini](https://img.shields.io/badge/AI-Google%20Gemini-1D6FD1?style=for-the-badge&logo=googlegemini&logoColor=white)
![OpenStreetMap](https://img.shields.io/badge/Maps-OpenStreetMap-7EBC6F?style=for-the-badge&logo=openstreetmap&logoColor=white)

![Unit tests](https://img.shields.io/badge/unit%20tests-142%20passing-1f7a4d?style=flat-square)
![Browser tests](https://img.shields.io/badge/browser%20tests-77%20passing%20·%20phone%20%2B%20desktop-1f7a4d?style=flat-square)
![API checks](https://img.shields.io/badge/live%20API%20checks-220%2B%20passing-1f7a4d?style=flat-square)
![Status](https://img.shields.io/badge/status-MVP%20in%20active%20development-FF7A59?style=flat-square)

<br>

**[Features](#-what-you-can-do)** &nbsp;·&nbsp;
**[Screenshots](#-see-it)** &nbsp;·&nbsp;
**[AI trip planner](#-the-ai-trip-planner)** &nbsp;·&nbsp;
**[Trust](#-built-on-trust)** &nbsp;·&nbsp;
**[Architecture](#-architecture)** &nbsp;·&nbsp;
**[Run it](#-run-it-locally)** &nbsp;·&nbsp;
**[Roadmap](#-roadmap)**

</div>

<br>

> [!NOTE]
> Travora is a working MVP, not a mock-up. Every number on its screens comes from real data, and anything that is an estimate says so. Features that aren't ready (like live streaming) are labelled "Coming soon" instead of being faked.

<br>

## ✨ What you can do

<table>
<tr>
<td width="33%" valign="top">

### 🧭 Plan trips with AI
Tell it where, when, who and your budget. Get a day-by-day plan built from **real places**, real road routes, opening hours and the weather forecast, with every cost labelled *listed* or *estimate*. Edit anything, re-plan a single day, share by private link.

</td>
<td width="33%" valign="top">

### 📸 Share your journeys
Photo and video posts, **reels**, likes, comments, saves and follows, plus **direct messages** and **people search**. **Stories** work like you'd expect: close-friends stories, replies and reactions, "seen by", sharing in a message and profile **highlights**. Personal accounts can be private (with real follow requests); creator accounts are public and can apply for the verified badge.

</td>
<td width="33%" valign="top">

### 🏨 Find trusted businesses
Hotels, restaurants and travel agencies with **checked registration details**, real reviews (with *verified visit* badges), opening hours, offers and one-tap enquiries.

</td>
</tr>
<tr>
<td width="33%" valign="top">

### 📊 Grow a business
A dashboard with real analytics: profile views, enquiries, button taps, audience countries, and how often the AI planner suggested you. Reply to reviews and enquiries; promote posts with a clear "Promoted" label.

</td>
<td width="33%" valign="top">

### 🏆 Fair rankings
Separate leaderboards for agencies and for stays and food, using a Bayesian rating that a single 5-star review can't game. Recomputed hourly. [How it's scored →](docs/RANKINGS.md)

</td>
<td width="33%" valign="top">

### 🔒 Stay in control
Block and report accounts, choose who sees your content, sign out of every device, and delete your account and all its data in one step.

</td>
</tr>
</table>

<p align="right"><a href="#top">Back to top ↑</a></p>

## 👀 See it

<table>
<tr>
<td width="50%"><img src="docs/screenshots/desktop-trip.png" alt="A generated three-day trip from Bengaluru to Udupi, with a timeline of real places, travel legs and opening-hour checks"></td>
<td width="50%"><img src="docs/screenshots/desktop-trip-budget.png" alt="The trip budget: total, per person, a bar showing listed versus estimated costs, and costs by category"></td>
</tr>
<tr>
<td align="center"><b>A real AI-planned trip</b><br><sub>Real places, routed travel legs, opening-hour checks</sub></td>
<td align="center"><b>An honest budget</b><br><sub>Listed prices vs estimates, plus a 10% buffer</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/desktop-business.png" alt="A verified homestay profile with rating, leaderboard rank, open-now status, amenities, offers and enquiry buttons"></td>
<td width="50%"><img src="docs/screenshots/desktop-login.png" alt="The Travora sign-in screen with the 3D camera logo"></td>
</tr>
<tr>
<td align="center"><b>Verified business profile</b><br><sub>Rating, rank, hours, offers, one-tap enquiry</sub></td>
<td align="center"><b>Welcome screen</b><br><sub>Light and dark themes</sub></td>
</tr>
</table>

<details>
<summary><b>📱 Tap to see it on a phone</b></summary>
<br>
<table>
<tr>
<td align="center" width="33%"><img src="docs/screenshots/mobile-planner.png" alt="The guided trip planner form on a phone" width="240"><br><sub><b>Guided planner</b></sub></td>
<td align="center" width="33%"><img src="docs/screenshots/mobile-trip.png" alt="A trip itinerary on a phone" width="240"><br><sub><b>Your itinerary</b></sub></td>
<td align="center" width="33%"><img src="docs/screenshots/mobile-live.png" alt="The Live screen saying live streaming is coming soon, with a button to post a live replay" width="240"><br><sub><b>Honest "coming soon"</b></sub></td>
</tr>
</table>
</details>

<p align="right"><a href="#top">Back to top ↑</a></p>

## 🧭 The AI trip planner

Most AI trip planners let a language model make things up. Travora's doesn't: the model only **chooses and orders** places that Travora has already looked up, and every fact on the page comes from a real source.

```mermaid
flowchart LR
    A([Your trip details]) --> B{Validate<br>dates, budget,<br>travellers}
    B --> C[Look up real places]
    C --> C1[(Wikipedia)]
    C --> C2[(OpenStreetMap<br>hours & websites)]
    C --> C3[(Verified Travora<br>businesses)]
    C --> C4[(Weather &<br>road routes)]
    C1 & C2 & C3 & C4 --> D[AI picks & orders<br>catalogue places only]
    D --> E{Check every answer}
    E -->|unknown place| X[Dropped &<br>reported]
    E --> F[Route each day<br>& fit opening hours]
    F --> G[Budget in code,<br>not by the AI]
    G --> H([Your editable plan])
```

<details>
<summary><b>🔍 What the planner promises (and checks in code)</b></summary>
<br>

| Rule | How it's enforced |
|---|---|
| No invented places | A place appears only if its id exists in the catalogue Travora retrieved; anything else is removed and listed in the plan's notes |
| No invented contact details | Links, emails and phone numbers are stripped from AI text; names, hours and links come from the source data |
| Honest prices | Every cost is labelled **Travora listing**, **estimate** or **yours**; totals are calculated in code |
| Honest budgets | Over budget? It says so, keeps the real total and shows concrete ways to save |
| Realistic days | Days are re-timed with real travel time; closed or unknown opening hours are flagged |
| Infeasible trips | Journeys too long for the dates get specific fixes: extra days, flights or fewer stops |
| Private by default | Trips are visible only to you; share links hide your home address |

Full design: **[docs/TRIP_PLANNER.md](docs/TRIP_PLANNER.md)**
</details>

<p align="right"><a href="#top">Back to top ↑</a></p>

## 🛡️ Built on trust

<table>
<tr>
<td width="50%" valign="top">

**For travellers**
- ✅ Reviews can't be written by the business itself
- ✅ *Verified visit* badges come only from completed enquiries
- ✅ Promoted posts are always labelled
- ✅ Ratings are never shown without real reviews

</td>
<td width="50%" valign="top">

**Under the hood**
- 🔐 The browser never talks to the database directly
- 🔐 15-minute access tokens in httpOnly cookies, rotating refresh tokens
- 🔐 Uploads checked by their actual bytes; photo location data stripped
- 🔐 Rate limits on every sensitive action

</td>
</tr>
</table>

Details: **[docs/SECURITY.md](docs/SECURITY.md)**

<p align="right"><a href="#top">Back to top ↑</a></p>

## 🏗️ Architecture

```mermaid
flowchart TB
    subgraph Browser
        UI[Next.js pages<br>React 19]
    end
    subgraph Server["Next.js server (route handlers)"]
        API[API routes<br>auth · validation · privacy]
        TP[Trip planner pipeline]
        AI[Gemini client<br>schema-checked JSON]
    end
    subgraph Data
        PG[(Supabase Postgres<br>RLS on, no public access)]
        ST[(Supabase Storage<br>quarantine → media)]
    end
    subgraph Free_APIs["Free data sources"]
        W[Wikipedia]
        O[OpenStreetMap / Overpass]
        R[OSRM routing]
        M[MET Norway weather]
    end
    UI -- httpOnly cookies --> API
    API --> PG
    API --> ST
    API --> TP
    TP --> AI
    TP --> W & O & R & M
```

<details>
<summary><b>🧰 Tech stack</b></summary>
<br>

| Layer | Choice |
|---|---|
| App | Next.js 16 (App Router), React 19, TypeScript |
| Data | Supabase Postgres with row-level security and SQL migrations; Supabase Storage |
| Auth | Own JWT access tokens plus rotating refresh tokens, multi-account switching |
| AI | Google Gemini (server only), every answer validated with Zod |
| Maps | MapLibre + OpenFreeMap tiles, Nominatim and Photon geocoding |
| Planner data | Wikipedia, OpenStreetMap (Overpass), OSRM, MET Norway, exchange rates |
| Tests | Vitest, Playwright (phone + desktop), live API smoke suites |

Every external service, its free-tier limits and commercial terms: **[docs/FREE_TIER.md](docs/FREE_TIER.md)**
</details>

<p align="right"><a href="#top">Back to top ↑</a></p>

## 🚀 Run it locally

<details>
<summary><b>1. Install and configure</b></summary>
<br>

```bash
npm install
cp .env.example .env.local   # then fill it in
```

You need a Supabase project (URL, publishable key and service-role key) and a `JWT_SECRET` of at least 32 random characters. `GEMINI_API_KEY` is optional; AI features and the planner stay off without it. Every variable is explained in [`.env.example`](.env.example).
</details>

<details>
<summary><b>2. Create the database</b></summary>
<br>

Apply the SQL files in [`supabase/migrations/`](supabase/migrations) in order, with `supabase db push` or the Supabase SQL editor. They only add things; they never drop data.
</details>

<details>
<summary><b>3. Start</b></summary>
<br>

```bash
npm run dev      # http://localhost:3000
```

Optional: `node scripts/make-admin.mjs <username>` creates a moderator, and `npm run seed:demo` adds a demo homestay with sample content.
</details>

<details>
<summary><b>🧪 Run the tests</b></summary>
<br>

| Command | What it checks |
|---|---|
| `npm test` | Unit tests: validation, budget engine, opening hours, scheduling, rankings, privacy rules |
| `npm run typecheck` · `npm run lint` | Types and lint |
| `npm run test:e2e` | API security and social features against a running server |
| `npm run test:e2e:business` | Business profiles, enquiries, reviews, promotions, analytics |
| `npm run test:e2e:trips` | The trip planner with real data sources and Gemini |
| `npm run test:e2e:privacy` | Blocking and account deletion |
| `npm run test:ui` | Playwright browser tests on a phone and a desktop |

The end-to-end suites default to `http://localhost:3100`; set `BASE_URL` to use another server. Use `npm test` (not `npx vitest`) on Windows.
</details>

<details>
<summary><b>☁️ Deploy</b></summary>
<br>

1. Set the variables from `.env.example` on your host. Server secrets never get a `NEXT_PUBLIC_` prefix.
2. Set `RESEND_API_KEY` and `MAIL_FROM` so password-reset codes are emailed.
3. The trip-planning route needs up to 180 seconds; on Vercel that's Fluid Compute, the default.
4. Before charging money, move the planner off free non-commercial services (`OVERPASS_URLS`, `GEOAPIFY_API_KEY` or `OSRM_URL`). See [docs/FREE_TIER.md](docs/FREE_TIER.md).
</details>

<p align="right"><a href="#top">Back to top ↑</a></p>

## 🗺️ Roadmap

**Done**
- [x] Secure accounts: personal, creator and business, with multi-account switching
- [x] Posts, stories, follows, comments, private accounts, blocking and reporting
- [x] Verified businesses with reviews, enquiries, offers, promotions and analytics
- [x] Fair Bayesian business rankings
- [x] AI trip planner grounded in real data, with editing, sharing and an honest budget
- [x] Account deletion with full data cleanup
- [x] Phone-first layout
- [x] Direct messages with unread counts
- [x] Reels from real video posts, and people search
- [x] Sample content removed from the home app
- [x] Every settings page works for real: notifications, mute, restrict, comments, hidden words, mentions, like counts, close friends, story privacy, archive and data download, accessibility, trip plan language, account status and creator verification
- [x] Stories: post from the app, close friends, replies and reactions, "seen by", share in a message, highlights

**Next**
- [ ] Creator subscriptions (needs a payment provider)
- [ ] Save places from posts and vlogs straight into a trip
- [ ] Destination collections and wish-lists
- [ ] Package enquiries to agencies from a trip plan
- [ ] Collaborative group trips
- [ ] Live streaming (needs a paid media service; recorded *live replays* work today)

Every idea with its trade-offs: **[docs/ROADMAP.md](docs/ROADMAP.md)**

<details>
<summary><b>📚 All documentation</b></summary>
<br>

| Document | What's inside |
|---|---|
| [AUDIT.md](docs/AUDIT.md) | Every issue found and how it was fixed, phase by phase |
| [SECURITY.md](docs/SECURITY.md) | How the app is secured, and the known gaps |
| [TRIP_PLANNER.md](docs/TRIP_PLANNER.md) | Planner pipeline, data sources and honesty rules |
| [RANKINGS.md](docs/RANKINGS.md) | The business ranking formula |
| [FREE_TIER.md](docs/FREE_TIER.md) | Every external service, limits and commercial terms |
| [ROADMAP.md](docs/ROADMAP.md) | Product ideas, MVP versus later |
| [BRAND.md](docs/BRAND.md) | Theme and logo |
</details>

<br>

<div align="center">

<img src="public/brand/icon-192.png" alt="" width="40">

**Travora** · Plan the trip. Share the story.

<sub>Place data © OpenStreetMap contributors · Descriptions from Wikipedia and Wikidata · Weather from MET Norway</sub>

<a href="#top">Back to top ↑</a>

</div>
