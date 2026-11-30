# Travora — AI Trip Planner

_Phase 5 (2026-11-17). Replaces the old mock planner (`AUDIT.md` BUG-09), which invented attractions, airlines, prices and visa text for any destination outside six hand-written ones._

## 1. Defects found in the old planner

| Defect | Effect | Now |
|---|---|---|
| `MOCK_DESTINATIONS` (6 cities) plus generated placeholders such as "Central Heritage Museum of X" and invented airlines | Fabricated places, flights and prices for almost every destination | Removed. Places come only from real sources |
| `/api/destinations/[name]` always returned 404 | No backend at all | Removed; replaced by `/api/trips/*` |
| Trips saved to `localStorage` only (`planned-trips.ts`) | Lost on another device; no ownership checks | `trips` table, owner-only, optional share link |
| No LLM call, routing, opening hours or Travora businesses | No grounding | Full pipeline below |
| No date, budget or traveller validation | End date before start date accepted | Shared Zod schema, enforced in the browser and on the server |
| Home-screen "Travora AI Planner" chat answered with canned keyword text and offered "Book Stay Now" on invented listings, ending in a fake "booking confirmed" | Fake AI, fake bookings | Chat drawer now opens the real planner. The invented listings, their booking dialog and every card that opened it (reels, live streams, explore, vlogs) are removed; map cards no longer show made-up prices |

## 2. How a plan is made

The model never supplies facts about places. It **chooses and orders** places from a catalogue the server built from real data, and gives cost estimates that are always labelled as estimates.

```
request ─► validate ─► frame days & journeys ─► retrieve (parallel) ──────────► compose ─────────► validate & repair ─► route days ─► schedule ─► budget ─► save
            Zod        skeleton.ts              Wikipedia, OpenStreetMap,       Gemini, JSON        unknown ids dropped   OSRM / est.   hours,      budget.ts
                                                Travora businesses + agencies,  schema, ids only    names from catalogue                 buffers,
                                                MET Norway weather, road                            1 bounded retry                      conflicts
                                                routes for journeys, FX rates
```

| Step | Module | Notes |
|---|---|---|
| Request and plan schemas | `src/lib/trip/schema.ts` | Shared by browser and server |
| Days, stops and journeys | `src/lib/trip/skeleton.ts` | Nights per stop, travel days, home named by town only |
| Model answer schema | `src/lib/trip/model-output.ts` | The only shape accepted from the model |
| Assembly and trust rules | `src/lib/trip/assemble.ts` | Ids → real places, text cleaning, cost lines, feasibility warnings |
| Scheduling | `src/lib/trip/schedule.ts` | Re-times each day with real travel time + 10 min buffer, moves visits into opening hours, flags overruns |
| Opening hours | `src/lib/trip/opening-hours.ts` | OSM subset; anything unparseable is "confirm hours", never guessed |
| Budget engine | `src/lib/trip/budget.ts` | Deterministic; per person / per group / per room-night / per vehicle |
| Edits | `src/lib/trip/edits.ts` | Move, move to another day, remove, replace, add place, add own item, change time or cost |
| Providers | `src/lib/server/trip/providers/*` | Wikipedia, Overpass, routing, MET Norway, exchange rates; cached in `provider_cache` |
| Travora directory | `src/lib/server/trip/travora.ts` | Verified businesses within 30 km; agencies that list the destination |
| Orchestration | `src/lib/server/trip/plan.ts` | Pipeline, time budgets, request logging without personal data |
| Persistence | `src/lib/server/trip/store.ts`, migration 11 | Owner-scoped queries, optimistic versioning, share tokens, origin redaction |

### API

| Method and path | What it does | Access |
|---|---|---|
| `POST /api/trips` | Plan and save a trip (private) | Logged in; 8 plans/hour/person |
| `GET /api/trips` | Your trips | Owner |
| `GET /api/trips/:id` | One trip | Owner; anyone else gets 404 |
| `PATCH /api/trips/:id` | One edit, a new title, or sharing on/off (needs `version`) | Owner; stale version → 409 |
| `DELETE /api/trips/:id` | Delete | Owner |
| `POST /api/trips/:id/days/:n` | Re-plan one day with optional instruction; keeps your edits if asked | Owner; same AI limits |
| `GET /api/trips/shared/:token` | Read-only shared copy (no notes, catalogue or home address) | Anyone with the link |
| `POST /api/trips/suggest` | Destination ideas; each is checked with the geocoder | Logged in |

### Pages

`/trip-planner` (guided four-step form; `/trip-planner/<name>` pre-fills the destination), `/trips` (your trips), `/trips/:id` (view and edit), `/trips/shared/:token` (read-only). The profile's Saved tab lists your latest trips from the account.

## 3. Data providers

All free; terms checked 2026-11-17.

| Need | Provider | Limits we respect | Commercial use | Upgrade path |
|---|---|---|---|---|
| Geocoding | Nominatim → Photon (existing) | 1 req/s app-wide (Postgres slot), 7-day cache | Light use with attribution | Geoapify geocoding |
| Notable places | **Wikipedia** (MediaWiki Action API) | Identifying User-Agent, serial requests, 7-day cache | Allowed (titles link to articles; descriptions from Wikidata, CC0) | Wikimedia Enterprise for high volume |
| Restaurants, stays, opening hours, websites | **Overpass API** (OpenStreetMap) | One query at a time app-wide, 25 s budget, 7-day cache | **Public instances ask commercial users to self-host or pay.** Fine before launch | `OVERPASS_URLS` → self-hosted Overpass |
| Road routing | **OSRM** on FOSSGIS `routing.openstreetmap.de` | ≤1 req/s app-wide, 30-day cache | **Non-commercial only** | `GEOAPIFY_API_KEY` (used first when set; free tier allows commercial use with "Powered by Geoapify") or `OSRM_URL` → self-hosted OSRM |
| Routing fallback | Straight-line estimate | — | — | Always labelled "estimate" |
| Weather | **MET Norway** Locationforecast | ≤20 req/s, identifying User-Agent, cache until `Expires` | Allowed, CC BY 4.0 credit | — |
| Exchange rates | open.er-api.com (existing) | 12 h cache | Allowed with attribution | — |
| Itinerary composition | Google Gemini (existing client) | 8 plans/h/person, shared `AI_DAILY_LIMIT`, 40 s per model attempt, 80 s total | Allowed; free tier may use prompts to improve Google products (no names or contacts are sent) | Paid Gemini tier |

**Deliberately not used:** Open-Meteo's free API (non-commercial only), the OSRM demo server `router.project-osrm.org` (non-commercial), and scraping of any kind.

**Not available for free, so never shown as fact:** train, bus and flight schedules or fares, live hotel availability and prices, live traffic. Train and flight legs are estimates with links to official operators (IRCTC for trains within India).

**Observed reliability (2026-11-17):** the main public Overpass instance answered "at capacity"; the alternative instance answered in about 24 s. When Overpass fails the plan still works from Wikipedia and Travora data, says that restaurants and opening hours are limited, and doesn't cache the failure. Gemini's first-choice model often answers 503 "high demand"; the client falls through to the next model within the time budget.

## 4. Honesty rules enforced in code

- A place exists in a plan only if its catalogue id exists. Unknown ids are dropped and listed in the plan's notes.
- Names, coordinates, opening hours and links come from the catalogue, never from the model.
- An "activity" the model gives without a place becomes "Suggestion · not a verified place".
- URLs, e-mail addresses and phone numbers are stripped from model text.
- Each place is used once per trip; places more than 80 km from the day's stop are dropped.
- Cost lines are `travora` (a listing's own lowest room price, converted at daily rates), `estimate` (AI) or `user`. Totals come from `budget.ts`. The budget card shows how much is listed versus estimated.
- Over budget: the plan says so, keeps the real estimate, and lists computed ways to save. It never lowers the total to fit.
- Infeasible trips: journeys over 10 h and trips that spend over 40% of waking hours travelling are flagged with concrete revisions (extra days needed, flying for long hops, dropping a stop).
- Opening hours: visits are moved into listed hours when that works; otherwise flagged as closed; missing or unparseable hours show "Confirm opening hours".
- Fewer than 3 usable places → the request fails with a retry message rather than letting the model improvise.
- AI unavailable → 503 with a retry message; the form keeps everything the traveller typed.

## 5. Privacy and security

- Trips are private by default. Every query is scoped to the owner; another user's trip is 404, so ids can't be probed.
- Sharing creates a fresh 192-bit token; turning sharing off deletes it, so old links die. Shared copies have `noindex`, no notes, no catalogue, and the home location reduced to its town with coordinates rounded to about 10 km.
- `trips` and `provider_cache` have RLS on with no policies and no grants for `anon`/`authenticated`.
- The traveller's notes go to the model inside `<user_content>` tags and are treated as data. Model output is validated against a schema and can't trigger any action.
- Deleting an account deletes its trips (foreign key cascade).
- Business analytics count an "appearance in an AI trip plan" per business and trip, with no traveller or trip id stored.

## 6. Limits

| Limit | Value |
|---|---|
| Trip length | 1–14 days |
| Destinations | 1–3, at least one night each when there's more than one |
| Travellers | 1–20 adults, 0–10 children (children count as full travellers in costs) |
| Saved trips | 100 per person |
| Typical time to plan | 15–60 s (cached destinations are faster); hard limit 180 s |

## 7. Tests

| Suite | What it covers | How to run |
|---|---|---|
| `tests/unit/trip-core.test.ts` | Validation (dates, budget, origin, groups, nights), budget bases, opening hours, scheduling, estimates | `npm test` |
| `tests/unit/trip-assemble.test.ts` | Skeleton, catalogue-only places, text cleaning, Travora pricing, transfers, budget arithmetic, repair detection, edits, share redaction, infeasible trips, agency matching | `npm test` |
| `tests/unit/trip-failures.test.ts` | Provider outages, AI timeout, too little data, routing fallback, one bounded repair (all mocked) | `npm test` |
| `tests/unit/trip-weather.test.ts` | Forecast summaries | `npm test` |
| `tests/unit/trip-live.test.ts` | The real pipeline with timings (skipped unless `LIVE=1`) | `LIVE=1 npx vitest run tests/unit/trip-live.test.ts` |
| `tests/e2e/trip-smoke.mjs` | Live API: validation, real plans, catalogue grounding, Travora listing and pricing, plan appearances, access control, edits, 409 conflicts, sharing, re-planning a day, deletion, tight budget, multi-city, too-long route | `BASE_URL=http://localhost:3000 node tests/e2e/trip-smoke.mjs` |
| `tests/ui/trip-planner.spec.ts` | Browser, phone and desktop: form validation, real plan, remove and add items, share link read-only, delete; logged-out states | `npx playwright test tests/ui/trip-planner.spec.ts` |

Use `npm test`, which starts Vitest with an upper-case drive letter. Plain `npx vitest` from a lowercase `c:\dev\travora` folder loads two copies of Vitest and every file fails with "failed to find the current suite".
