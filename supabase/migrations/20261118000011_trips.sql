-- AI trip planner: saved trips and a shared cache for external travel-data providers.
-- Same lock-down as every other table: RLS on, no policies, no grants for anon/authenticated.
-- All access goes through server routes that check ownership (see docs/TRIP_PLANNER.md).

create table trips (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  start_date date not null,
  end_date date not null check (end_date >= start_date),
  -- What the traveller asked for (validated request) and the validated plan we built.
  request jsonb not null check (jsonb_typeof(request) = 'object'),
  plan jsonb not null check (jsonb_typeof(plan) = 'object' and octet_length(plan::text) < 600000),
  -- Places we retrieved for this trip (used to swap or add activities without another AI call).
  catalog jsonb not null default '[]'::jsonb check (jsonb_typeof(catalog) = 'array' and octet_length(catalog::text) < 600000),
  -- private: owner only. link: anyone with the unguessable share URL (never listed or searchable).
  visibility text not null default 'private' check (visibility in ('private', 'link')),
  share_token text unique check (share_token is null or share_token ~ '^[A-Za-z0-9_-]{24,64}$'),
  -- Optimistic concurrency: every edit must name the version it was based on.
  version int not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((visibility = 'link') = (share_token is not null))
);
create index trips_owner_idx on trips (owner_id, updated_at desc);
create trigger trips_touch before update on trips for each row execute function touch_updated_at();

create table provider_cache (
  key text primary key check (char_length(key) <= 400),
  value jsonb not null,
  expires_at timestamptz not null
);
create index provider_cache_expiry_idx on provider_cache (expires_at);

alter table trips enable row level security;
alter table provider_cache enable row level security;
revoke all on table trips from anon, authenticated;
revoke all on table provider_cache from anon, authenticated;

-- App-wide request slots (claim_geocoder_slot) for the planner's free providers:
-- OSRM public routing (max 1 request/second) and the public Overpass API (one query at a time).
insert into geocoder_slots (provider) values ('osrm'), ('overpass') on conflict do nothing;
