# Travora — Product roadmap

_Evaluated 2026-11-17. The focus is features that connect the social side (creators, reviews, businesses) to the trip planner, because that link is what other apps don't have._

Complexity: **S** about a week, **M** two to three weeks, **L** a month or more (one developer).

## MVP (next)

| Feature | User problem | Audience | Benefit | Depends on | Size | Free tier? | Privacy | Success metric |
|---|---|---|---|---|---|---|---|---|
| **Save places from posts and vlogs to a trip** | "I saw a great spot in a reel and lost it" | Travellers | Turns content into plans; the core social → planner bridge | Location tags on posts (exist as text), trips (done) | M | Yes | Saved places are private to the saver | Share of trips with at least one saved-from-post place |
| **Destination collections** | Wish-lists scattered across apps | Travellers | Lightweight planning before dates are known; feeds the planner's must-visit list | Catalogue lookup (done) | S | Yes | Private by default, shareable by link like trips | Collections created per active user; collection → trip conversion |
| **Structured package enquiry from a plan** | Hard to ask an agency about *this* itinerary | Travellers, agencies | Agencies get qualified leads with dates, party size and stops | Enquiries (done), agency destinations (done) | S | Yes | Shares only what the traveller confirms, never home address | Enquiries sent from plans; agency reply rate |
| **Business profile completeness score** | Businesses don't know what to fill in | Businesses | Better listings for travellers and the planner | Business profile fields (done) | S | Yes | None (own data) | Median completeness; planner appearances per business |
| **Reviews linked to trips** | Reviews lack context | Travellers, businesses | "Visited on a 3-day Coorg trip" context; strengthens verified-visit signals | Trips, reviews (done) | S | Yes | Trip shown only if the reviewer chooses | Share of reviews with trip context |

## Later

| Feature | User problem | Audience | Benefit | Depends on | Size | Free tier? | Privacy | Success metric |
|---|---|---|---|---|---|---|---|---|
| **Collaborative trips** (invite friends to edit) | Group trips planned in chat threads | Friends, families | Retention and organic invites | Trip membership table, per-item conflict handling (versioning exists) | M | Yes | Members see the whole trip; owner controls invites | Trips with 2+ editors; invites accepted |
| **Map-based discovery** | Hard to see what's near where I'm going | Travellers | Browse posts, businesses and sights on one map | Post locations as coordinates (needs migration), map stack (done) | M | Yes (OpenFreeMap) | Only public posts; exact home locations never shown | Map sessions leading to saves or enquiries |
| **Community destination tips** | Generic guide content | Travellers, creators | Local knowledge feeds the planner's tips (with attribution) | Communities (not built), moderation (exists) | L | Yes | Public by design; reportable | Tips used in plans; tip helpfulness votes |
| **AI-assisted plan updates** ("it's raining tomorrow") | Plans go stale on the trip | Travellers on a trip | Re-plan a day around weather or closures | Day re-planning (done), weather (done), notifications | S | Yes, within AI budgets | Uses the trip only | Re-plans during trips |
| **Accessibility details for places** | Step-free info is hard to find | Travellers with access needs | Better plans for everyone | OSM `wheelchair` tag (used), business amenity field | S | Yes | None | Plans with step-free requests; feedback |
| **Creator growth insights** | Creators can't see what works | Vloggers | Retention of creators, who bring audiences | Post analytics events (business analytics exist) | M | Yes | Aggregates only, same 5-person minimum as businesses | Weekly active creators |
| **Business suggestions for travellers** ("people who liked X") | Discovery beyond rankings | Travellers | More enquiries for good small businesses | Enough review and follow data | M | Yes | Based on aggregate behaviour, opt-out | Click-through to profiles |
| **Trust and moderation tools** (bulk actions, reviewer reputation) | Fake reviews erode trust | Everyone | Protects the ranking's credibility | Reports and moderation (done) | M | Yes | Moderator access audit-logged | Time to resolve reports; share of hidden reviews |
| **Payments and bookings** | Booking happens elsewhere | Travellers, businesses | Revenue (commission) | Payment gateway (per-transaction fees), terms, support | L | **No** | Payment data stays with the gateway | Paid bookings |
| **Sponsored placements in plans** | Businesses want visibility | Businesses | Revenue | Clear "Sponsored" labelling, separate from organic ranking | M | Yes | Never targeted on private data | Revenue without a drop in plan satisfaction |

## Explicitly not planned

- Anything that shows availability, live prices or schedules without a licensed data source.
- Ranking businesses with an AI model or letting payments change organic rankings.
