# Travora rankings

## Business rankings (live)

Two separate leaderboards, so agencies don't compete with hotels:

| Leaderboard | Who is in it |
|---|---|
| **Travel agencies** | `business_type = agency` |
| **Stays & food** | `business_type = hotel` or `restaurant` |

**Only verified businesses are ranked.** A business that is pending, rejected or revoked is not in the table.

### Formula

For each review *i* of a business:

```
w_i = (verified visit ? 1.5 : 1) × 0.5 ^ (age_in_days / 180)
```

A review counts half as much after 180 days and a quarter after a year. A "verified visit" is set only by the server, when the business marked an enquiry from that traveller as completed. Hidden reviews (moderated) are excluded.

| Signal | Definition | Range |
|---|---|---|
| **Bayesian rating** `B` | `(C·m + Σ w_i·r_i) / (m + Σ w_i)` with `m = 5` and `C` = weighted mean rating of the category (3.5 if the category has no reviews) | 1–5 |
| **Volume** `V` | `min(1, ln(1 + Σ w_i) / ln(1 + 50))` | 0–1 |
| **Response rate** `R` | (enquiries in the last 180 days answered within 48 h + reviews with a reply) ÷ (enquiries in the last 180 days + reviews). 0.5 when there is no data yet | 0–1 |
| **Verified share** `S` | verified-visit reviews ÷ reviews | 0–1 |

```
score = 0.60 · (B − 1) / 4  +  0.20 · V  +  0.15 · R  +  0.05 · S
```

Ties are broken by the number of reviews. Rank is computed separately per leaderboard.

### Why it's shaped like this

- **The Bayesian average** stops one 5★ review from beating fifty 4.8★ reviews: every business starts with five "average" reviews (`m = 5`), and real reviews gradually outweigh them.
- **Recency decay** means a business can recover from old problems, and a once-great place that slipped doesn't coast.
- **Volume is logarithmic** and capped, so huge review counts help but can't dominate.
- **Responsiveness** rewards businesses that answer travellers, which is the behaviour Travora wants.
- **Verified visits** count 1.5× and add a small bonus, because they are much harder to fake.

### Abuse resistance

- One review per traveller per business (database constraint). Businesses can't review themselves or other businesses.
- Reviews are rate-limited (10 per hour per account), and blocked users can't review.
- Reported reviews can be hidden by moderators. Hidden reviews drop out of ratings and rankings immediately and stay on record.
- The verified-visit flag can't be set by the client; it comes only from a completed enquiry.

### Schedule

`refresh_business_rankings()` runs hourly via `pg_cron` (job `refresh-business-rankings`, minute 7). The public API (`/api/rankings/businesses`) and profile badges read the stored table, so page loads never compute rankings.

### Planned changes

The weights are constants in one SQL function (`supabase/migrations/…_business_rebuild.sql`), so they can be tuned without code changes. Later it can be replaced by a learned model with the same output (one score per business).

## Vlogger ranking

Comes with the Ranking phase (followers and growth, views and watch time, engagement rate, consistency, recency decay, and spike detection). It will be documented here.
