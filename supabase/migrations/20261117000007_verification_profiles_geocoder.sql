-- Phase 3 follow-up: business verification review, admin flag, shared geocoder cache/throttle.

-- ---------------------------------------------------------------------------
-- Admins (set by SQL only: scripts/make-admin.mjs). Never settable through the API.
-- ---------------------------------------------------------------------------
alter table users add column is_admin boolean not null default false;

-- ---------------------------------------------------------------------------
-- Business verification review
-- ---------------------------------------------------------------------------
alter table business_profiles
  add column submitted_at timestamptz,
  add column reviewed_at timestamptz,
  add column reviewed_by uuid references users(id) on delete set null,
  add column review_note text check (char_length(review_note) <= 500);

update business_profiles set submitted_at = created_at where verification_status = 'pending' and submitted_at is null;
create index business_profiles_status_idx on business_profiles (verification_status, submitted_at);

alter type notification_type add value if not exists 'business_verified';
alter type notification_type add value if not exists 'business_rejected';

-- ---------------------------------------------------------------------------
-- Geocoder: cache shared by every server instance, and a global request throttle
-- so all instances together respect Nominatim's 1 request/second policy.
-- ---------------------------------------------------------------------------
create table geocode_cache (
  key text primary key,
  value jsonb not null,
  expires_at timestamptz not null
);
create index geocode_cache_expiry_idx on geocode_cache (expires_at);
alter table geocode_cache enable row level security;

create table geocoder_slots (
  provider text primary key,
  last_at timestamptz not null default 'epoch'
);
alter table geocoder_slots enable row level security;
insert into geocoder_slots (provider) values ('nominatim'), ('photon');

-- Atomically claims the next request slot for a provider. Returns true if the caller
-- may send one request now (at least p_interval_ms since the previous one, app-wide).
create function public.claim_geocoder_slot(p_provider text, p_interval_ms int)
returns boolean
language sql volatile
set search_path = public, pg_temp
as $$
  with claimed as (
    update geocoder_slots
       set last_at = clock_timestamp()
     where provider = p_provider
       and last_at <= clock_timestamp() - make_interval(secs => p_interval_ms / 1000.0)
    returning 1
  )
  select exists (select 1 from claimed);
$$;

revoke execute on function public.claim_geocoder_slot(text, int) from public, anon, authenticated;
grant execute on function public.claim_geocoder_slot(text, int) to service_role;
