-- Phase 4: business rebuild. Profile content, offerings, offers and promotions,
-- enquiries (lead inbox), reviews with replies, reports/moderation, analytics
-- events, and scheduled business rankings. Same security model as before: RLS on,
-- no policies, all access through the server.

-- ---------------------------------------------------------------------------
-- Business profile content (not part of verification; editing doesn't re-trigger review)
-- ---------------------------------------------------------------------------
alter table business_profiles
  add column description text check (char_length(description) <= 1000),
  add column price_range smallint check (price_range between 1 and 4),
  -- {"mon":[["09:00","21:00"]], "tue": [], ...}; a missing day means closed.
  add column opening_hours jsonb not null default '{}'::jsonb check (jsonb_typeof(opening_hours) = 'object'),
  add column amenities text[] not null default '{}',
  add column whatsapp text check (char_length(whatsapp) <= 20),
  add column photos jsonb not null default '[]'::jsonb check (jsonb_typeof(photos) = 'array');

-- ---------------------------------------------------------------------------
-- Offerings: packages (agencies), rooms (hotels), menu items (restaurants), services
-- ---------------------------------------------------------------------------
create type offering_kind as enum ('package', 'room', 'menu_item', 'service');

create table business_offerings (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references users(id) on delete cascade,
  kind offering_kind not null,
  title text not null check (char_length(title) between 1 and 120),
  description text not null default '' check (char_length(description) <= 1500),
  price_from numeric(10, 2) check (price_from >= 0),
  price_to numeric(10, 2) check (price_to is null or (price_from is not null and price_to >= price_from)),
  price_unit text check (char_length(price_unit) <= 30),
  duration_days smallint check (duration_days between 1 and 60),
  photos jsonb not null default '[]'::jsonb check (jsonb_typeof(photos) = 'array'),
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index business_offerings_business_idx on business_offerings (business_id, is_active, sort_order);

-- ---------------------------------------------------------------------------
-- Offers and deals (always have an expiry)
-- ---------------------------------------------------------------------------
create table business_offers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 100),
  description text not null default '' check (char_length(description) <= 600),
  discount_label text check (char_length(discount_label) <= 40),
  code text check (char_length(code) <= 30),
  offering_id uuid references business_offerings(id) on delete set null,
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index business_offers_business_idx on business_offers (business_id, ends_at);

-- Promoted posts: a business post shown (labelled "Promoted") to travellers who don't follow it.
alter table posts
  add column promoted_until timestamptz,
  add column cta text check (cta in ('enquire', 'book', 'call', 'whatsapp', 'directions', 'website')),
  add column offer_id uuid references business_offers(id) on delete set null;
create index posts_promoted_idx on posts (promoted_until) where promoted_until is not null;

-- ---------------------------------------------------------------------------
-- Enquiries (lead inbox)
-- ---------------------------------------------------------------------------
create type enquiry_status as enum ('new', 'replied', 'completed', 'declined');

create table enquiries (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references users(id) on delete cascade,
  traveller_id uuid not null references users(id) on delete cascade,
  offering_id uuid references business_offerings(id) on delete set null,
  offer_id uuid references business_offers(id) on delete set null,
  travel_date date,
  nights smallint check (nights between 1 and 60),
  adults smallint not null default 1 check (adults between 1 and 50),
  children smallint not null default 0 check (children between 0 and 50),
  message text not null check (char_length(message) between 1 and 1000),
  contact_phone text check (char_length(contact_phone) <= 20),
  status enquiry_status not null default 'new',
  business_reply text check (char_length(business_reply) <= 1000),
  replied_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  check (traveller_id <> business_id)
);
create index enquiries_business_idx on enquiries (business_id, status, created_at desc);
create index enquiries_traveller_idx on enquiries (traveller_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Reviews: one per traveller per business; a business can reply once (editable)
-- ---------------------------------------------------------------------------
create table reviews (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references users(id) on delete cascade,
  author_id uuid not null references users(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  text text not null check (char_length(text) between 10 and 2000),
  photos jsonb not null default '[]'::jsonb check (jsonb_typeof(photos) = 'array'),
  visited_on date,
  -- "Verified visit" is set by the server only: the author had an enquiry with this
  -- business that the business marked completed.
  enquiry_id uuid references enquiries(id) on delete set null,
  is_verified_visit boolean not null default false,
  reply text check (char_length(reply) <= 1000),
  replied_at timestamptz,
  status text not null default 'visible' check (status in ('visible', 'hidden')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, author_id),
  check (business_id <> author_id)
);
create index reviews_business_idx on reviews (business_id, status, created_at desc);

-- ---------------------------------------------------------------------------
-- Reports and moderation
-- ---------------------------------------------------------------------------
create type report_target as enum ('review', 'post', 'comment', 'user');

create table reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references users(id) on delete cascade,
  target_type report_target not null,
  target_id uuid not null,
  reason text not null check (reason in ('spam', 'fake', 'offensive', 'harassment', 'misleading', 'other')),
  details text check (char_length(details) <= 500),
  status text not null default 'open' check (status in ('open', 'actioned', 'dismissed')),
  resolved_by uuid references users(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (reporter_id, target_type, target_id)
);
create index reports_status_idx on reports (status, created_at);
create index reports_target_idx on reports (target_type, target_id);

alter type notification_type add value if not exists 'enquiry';
alter type notification_type add value if not exists 'enquiry_reply';
alter type notification_type add value if not exists 'review';
alter type notification_type add value if not exists 'review_reply';

-- ---------------------------------------------------------------------------
-- Analytics events (no personal data: viewer_key is a salted daily hash)
-- ---------------------------------------------------------------------------
create type business_event_type as enum (
  'profile_view', 'cta_click', 'offering_view', 'offer_view',
  'promo_impression', 'promo_click', 'website_click', 'ai_plan_appearance'
);

create table business_events (
  id bigint generated always as identity primary key,
  business_id uuid not null references users(id) on delete cascade,
  type business_event_type not null,
  detail text check (char_length(detail) <= 40),
  post_id uuid references posts(id) on delete set null,
  viewer_key text check (char_length(viewer_key) <= 64),
  viewer_country text check (char_length(viewer_country) <= 60),
  created_at timestamptz not null default now()
);
create index business_events_idx on business_events (business_id, type, created_at);

-- ---------------------------------------------------------------------------
-- Business rankings (see docs/RANKINGS.md for the formula)
-- ---------------------------------------------------------------------------
create table business_rankings (
  business_id uuid primary key references users(id) on delete cascade,
  category text not null check (category in ('agency', 'stay_food')),
  score double precision not null,
  bayes_rating double precision not null,
  review_count int not null,
  verified_count int not null,
  response_rate double precision not null,
  rank int not null,
  computed_at timestamptz not null default now()
);
create index business_rankings_rank_idx on business_rankings (category, rank);

alter table business_offerings enable row level security;
alter table business_offers enable row level security;
alter table enquiries enable row level security;
alter table reviews enable row level security;
alter table reports enable row level security;
alter table business_events enable row level security;
alter table business_rankings enable row level security;

create function public.refresh_business_rankings()
returns void
language plpgsql
set search_path = public, pg_temp
as $$
declare
  prior_weight constant double precision := 5;        -- m: how many "average" reviews every business starts with
  half_life_days constant double precision := 180;    -- review weight halves every 180 days
  verified_boost constant double precision := 1.5;    -- a verified-visit review counts 1.5x
  volume_cap constant double precision := 50;         -- weighted reviews at which volume maxes out
begin
  delete from business_rankings where true;  -- Supabase rejects DELETE without WHERE

  with biz as (
    select bp.user_id as business_id,
           case when bp.business_type = 'agency' then 'agency' else 'stay_food' end as category
    from business_profiles bp
    where bp.verification_status = 'verified'
  ),
  rv as (
    select r.business_id, r.rating, r.is_verified_visit, r.reply,
           (case when r.is_verified_visit then verified_boost else 1 end)
             * power(0.5, extract(epoch from (now() - r.created_at)) / 86400 / half_life_days) as w
    from reviews r
    join biz on biz.business_id = r.business_id
    where r.status = 'visible'
  ),
  per_biz as (
    select biz.business_id, biz.category,
           coalesce(sum(rv.w), 0) as wsum,
           coalesce(sum(rv.w * rv.rating), 0) as wrating,
           count(rv.rating)::int as n,
           count(*) filter (where rv.is_verified_visit)::int as n_verified,
           count(*) filter (where rv.reply is not null)::int as n_replied_reviews
    from biz left join rv on rv.business_id = biz.business_id
    group by biz.business_id, biz.category
  ),
  prior as (
    -- C: weighted mean rating per category; 3.5 when a category has no reviews yet.
    select category, coalesce(sum(wrating) / nullif(sum(wsum), 0), 3.5) as c
    from per_biz group by category
  ),
  responses as (
    select e.business_id,
           count(*)::int as total,
           count(*) filter (where e.replied_at is not null and e.replied_at <= e.created_at + interval '48 hours')::int as fast
    from enquiries e
    join biz on biz.business_id = e.business_id
    where e.created_at > now() - interval '180 days'
    group by e.business_id
  ),
  scored as (
    select p.business_id, p.category, p.n, p.n_verified,
           (prior.c * prior_weight + p.wrating) / (prior_weight + p.wsum) as bayes,
           least(1, ln(1 + p.wsum) / ln(1 + volume_cap)) as volume,
           -- Replies to enquiries within 48h, plus replies to reviews. Neutral 0.5 with no data.
           case when coalesce(resp.total, 0) + p.n = 0 then 0.5
                else (coalesce(resp.fast, 0) + p.n_replied_reviews)::double precision / (coalesce(resp.total, 0) + p.n) end as rr,
           case when p.n = 0 then 0 else p.n_verified::double precision / p.n end as verified_share
    from per_biz p
    join prior on prior.category = p.category
    left join responses resp on resp.business_id = p.business_id
  )
  insert into business_rankings (business_id, category, score, bayes_rating, review_count, verified_count, response_rate, rank)
  select business_id, category,
         0.60 * (bayes - 1) / 4 + 0.20 * volume + 0.15 * rr + 0.05 * verified_share as score,
         bayes, n, n_verified, rr,
         rank() over (partition by category order by 0.60 * (bayes - 1) / 4 + 0.20 * volume + 0.15 * rr + 0.05 * verified_share desc, n desc)
  from scored;
end;
$$;

revoke execute on function public.refresh_business_rankings() from public, anon, authenticated;
grant execute on function public.refresh_business_rankings() to service_role;

-- Recompute hourly; prune analytics older than 400 days nightly.
create extension if not exists pg_cron;
select cron.schedule('refresh-business-rankings', '7 * * * *', $$select public.refresh_business_rankings()$$);
select cron.schedule('prune-business-events', '30 3 * * *', $$delete from public.business_events where created_at < now() - interval '400 days'$$);
