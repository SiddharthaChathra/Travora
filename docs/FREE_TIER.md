# Travora — Free-tier infrastructure

_Checked against each provider's own pages on 2026-11-17. Free tiers change; re-check before relying on a number. Nothing here has paid billing switched on._

## Services in use

| Service | Used for | Free allowance | Commercial use on the free tier | Credentials | What happens at the limit | Way out |
|---|---|---|---|---|---|---|
| **Supabase** (Postgres, Storage) | All data, media, rate limits, caches, scheduled jobs | 500 MB database, 1 GB file storage (50 MB max upload), 5 GB egress, 50,000 monthly active users, 2 active projects | Not stated on the pricing page; check the terms | URL, publishable key, service-role key (server only) | **Free projects pause after 1 week without activity.** Over quota: requests fail until upgrade | Supabase Pro, or any Postgres + S3-compatible storage (schema is plain SQL migrations) |
| **Vercel** (hosting, assumed) | Next.js app and API | 1M function invocations, 4 active CPU-hours, 360 GB-hrs memory, 100 GB fast data transfer per month; functions up to 300 s | **Check Vercel's Terms of Service before earning money:** the Hobby plan has historically been for personal, non-commercial use | Project link | Features pause until 30 days pass | Vercel Pro, or any Node host (the app has no Vercel-only code) |
| **Google Gemini** (AI Studio) | Trip planner, captions, offer copy, review replies, insights, review highlights | Flash and Flash-Lite models free of charge, rate-limited | Not stated; **free-tier prompts are used to improve Google's products** (the app never sends names, usernames, emails or phone numbers) | `GEMINI_API_KEY` (server only) | 429 or 503 → the app tries the next model, then shows "try again" | Paid Gemini tier (prompts not used for training) |
| **Resend** | Password-reset emails | 3,000 emails/month, 100/day, 3 domains | Not stated; check the terms | `RESEND_API_KEY` | Emails stop for the day/month | Resend paid, or any SMTP provider (`mailer.ts`) |
| **OpenFreeMap** | Map tiles | No keys, no request caps | Allowed | none | — | Self-host the tiles |
| **ArcGIS Location Platform** | Satellite view | Free tier, Basemaps privilege only | Allowed | `NEXT_PUBLIC_ARCGIS_API_KEY` (restrict by referrer) | Satellite tiles stop | Drop satellite view |
| **Nominatim / Photon** | Address search, reverse geocoding | Nominatim ≤ 1 request/s app-wide (enforced) | Light use with attribution | none | 503 → pin can be dropped by hand | Geoapify geocoding or self-hosted Nominatim |
| **Wikipedia (MediaWiki API)** | Notable places for the planner | No fixed quota; identify the app, request serially | Allowed (link to articles) | none | Planner continues with other sources | Wikimedia Enterprise for heavy use |
| **Overpass API** (OpenStreetMap) | Restaurants, stays, opening hours | ~10,000 queries/day on the main instance; one at a time (enforced) | **Public instances ask commercial users to self-host or pay** | none | Planner continues without them and says so | `OVERPASS_URLS` → self-hosted Overpass |
| **OSRM** on FOSSGIS | Road routes in the planner | ≤ 1 request/s (enforced) | **Non-commercial only** | none | Straight-line estimates, labelled | `GEOAPIFY_API_KEY` (3,000 credits/day free, commercial use allowed with "Powered by Geoapify") or `OSRM_URL` → self-hosted OSRM |
| **MET Norway** | Weather in the planner | ≤ 20 requests/s, cache until `Expires` | Allowed (CC BY 4.0 credit) | none | Plan shows "No forecast yet" | — |
| **open.er-api.com** | Exchange rates | Daily rates | Allowed with attribution | none | Travora prices shown only on their listings | — |

## Usage budgets in the app

| Budget | Value | Where |
|---|---|---|
| AI requests per person | 30 per hour | `rate-limit.ts` (`ai`) |
| Trip plans and day re-plans per person | 8 per hour | `rate-limit.ts` (`tripPlan`) |
| AI requests for the whole app | `AI_DAILY_LIMIT` per day (default 800) | `rate-limit.ts` (`aiDaily`) |
| Planner AI time | 40 s per model attempt, 80 s per plan | `trip/plan.ts` |
| Overpass | One query at a time app-wide, 25 s budget, results cached 7 days | `trip/providers/overpass.ts` |
| OSRM | 1 request/s app-wide, routes cached 30 days | `trip/providers/routing.ts` |
| Geocoding | 1 request/s app-wide, cached 7 days | `geocode.ts` |
| Saved trips | 100 per person | `trip/store.ts` |

Caches (`geocode_cache`, `ai_cache`, `provider_cache`) are pruned nightly by `pg_cron`.

## Things that won't fit a free budget

| Feature | Why | Staged plan |
|---|---|---|
| Live streaming | Needs a media server or a paid streaming service; bandwidth is the main cost | 1) Keep "Live" off. 2) Short pre-recorded "live replays" as normal videos. 3) A paid provider (for example Mux or Cloudflare Stream) once there is revenue |
| Large video uploads | Supabase free storage is 1 GB in total with 5 GB egress a month; 50 MB per file is already enforced | 1) Keep the 50 MB cap. 2) Move video to a CDN-backed store with transcoding (paid). 3) Adaptive streaming |
| Video metadata stripping | Needs ffmpeg, which free serverless hosts don't provide | A worker on a small VM or a media service |
| Live travel data (train/flight schedules and fares, hotel availability, traffic) | No free API permits this; scraping is not allowed | Official partner APIs or affiliate programmes when there is a business case; until then the planner links to official sites |
| Payments and bookings | Indian payment gateways charge per transaction | Enquiries and external booking links now; payments as a later decision |

## Before charging money

1. Confirm the commercial-use terms for Vercel (or move hosting), Supabase, Gemini and Resend.
2. Switch the planner off the non-commercial routing server and the public Overpass instances (see the table).
3. Move Gemini to a paid tier if prompts must not be used for training.
4. Keep Supabase active (free projects pause after a week idle) or upgrade.
