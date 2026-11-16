-- Travora core schema (Phase 2 foundation)
--
-- Security model: the browser never talks to Postgres directly. Every table has
-- RLS enabled and NO policies for the anon/authenticated roles, so the public
-- (publishable/anon) key can read and write nothing. All access goes through
-- Next.js route handlers using the server-only service-role key, which enforce
-- authentication, privacy and authorisation in code.

create extension if not exists pgcrypto;
create extension if not exists citext;

-- ---------------------------------------------------------------------------
-- Users and account model
-- ---------------------------------------------------------------------------
create type account_role as enum ('traveller', 'business');
create type traveller_type as enum ('normal', 'vlogger');
create type business_type as enum ('agency', 'hotel', 'restaurant');
create type verification_status as enum ('unverified', 'pending', 'verified', 'rejected');

create table users (
  id uuid primary key default gen_random_uuid(),
  username citext not null unique check (username ~ '^[a-z0-9._]{3,30}$'),
  email citext not null unique,
  password_hash text not null,
  full_name text not null check (char_length(full_name) between 1 and 100),
  phone text,
  avatar_url text,
  bio text check (char_length(bio) <= 300),
  website_url text,
  country text,
  role account_role not null,
  traveller_type traveller_type,
  -- Vloggers and businesses are always public; enforced by the check below.
  is_private boolean not null default false,
  is_verified boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((role = 'traveller') = (traveller_type is not null)),
  check (not is_private or (role = 'traveller' and traveller_type = 'normal'))
);

create table business_profiles (
  user_id uuid primary key references users(id) on delete cascade,
  business_type business_type not null,
  business_name text not null check (char_length(business_name) between 1 and 100),
  registration_number text not null,
  gst_number text,
  phone text not null,
  address text not null,
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  website_url text,
  booking_model text not null default 'redirect' check (booking_model in ('direct', 'redirect')),
  verification_status verification_status not null default 'unverified',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Auth: device sessions (multi-account), password resets
-- ---------------------------------------------------------------------------
create table device_sessions (
  id uuid primary key default gen_random_uuid(),
  device_id text not null,
  user_id uuid not null references users(id) on delete cascade,
  refresh_token_hash text not null unique,
  -- Hash of the previous token; presenting it again means the token was stolen.
  previous_token_hash text,
  is_active boolean not null default false,
  user_agent text,
  ip_address text,
  last_active_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  unique (device_id, user_id)
);
create index device_sessions_device_idx on device_sessions (device_id);
create index device_sessions_prev_hash_idx on device_sessions (previous_token_hash);

create table password_resets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  code_hash text not null,
  attempts int not null default 0,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index password_resets_user_idx on password_resets (user_id);

-- ---------------------------------------------------------------------------
-- Social graph
-- ---------------------------------------------------------------------------
create type follow_status as enum ('pending', 'accepted');

create table follows (
  follower_id uuid not null references users(id) on delete cascade,
  following_id uuid not null references users(id) on delete cascade,
  status follow_status not null default 'accepted',
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id),
  check (follower_id <> following_id)
);
create index follows_following_idx on follows (following_id, status);

create table blocks (
  blocker_id uuid not null references users(id) on delete cascade,
  blocked_id uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index blocks_blocked_idx on blocks (blocked_id);

-- ---------------------------------------------------------------------------
-- Content: posts (photo/carousel), reels, vlogs
-- ---------------------------------------------------------------------------
create type post_kind as enum ('post', 'reel', 'vlog');

create table posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references users(id) on delete cascade,
  kind post_kind not null default 'post',
  caption text not null default '' check (char_length(caption) <= 2200),
  location text check (char_length(location) <= 100),
  -- [{ "url": "...", "type": "image" | "video", "width": n, "height": n }]
  media jsonb not null default '[]'::jsonb check (jsonb_typeof(media) = 'array'),
  tags text[] not null default '{}',
  likes_count int not null default 0,
  comments_count int not null default 0,
  created_at timestamptz not null default now()
);
create index posts_author_created_idx on posts (author_id, created_at desc);
create index posts_created_idx on posts (created_at desc);
create index posts_tags_idx on posts using gin (tags);

create table comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references posts(id) on delete cascade,
  author_id uuid not null references users(id) on delete cascade,
  text text not null check (char_length(text) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index comments_post_idx on comments (post_id, created_at);

create table post_likes (
  post_id uuid not null references posts(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table post_saves (
  post_id uuid not null references posts(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);

-- Denormalised counters kept correct by triggers.
create function bump_post_counter() returns trigger language plpgsql as $$
begin
  if tg_table_name = 'post_likes' then
    update posts set likes_count = likes_count + (case when tg_op = 'INSERT' then 1 else -1 end)
      where id = coalesce(new.post_id, old.post_id);
  elsif tg_table_name = 'comments' then
    update posts set comments_count = comments_count + (case when tg_op = 'INSERT' then 1 else -1 end)
      where id = coalesce(new.post_id, old.post_id);
  end if;
  return null;
end $$;
create trigger post_likes_counter after insert or delete on post_likes
  for each row execute function bump_post_counter();
create trigger comments_counter after insert or delete on comments
  for each row execute function bump_post_counter();

-- ---------------------------------------------------------------------------
-- Stories (24h) and views
-- ---------------------------------------------------------------------------
create table stories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  media_url text not null,
  media_type text not null default 'image' check (media_type in ('image', 'video')),
  caption text check (char_length(caption) <= 300),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours')
);
create index stories_user_expires_idx on stories (user_id, expires_at desc);

create table story_views (
  story_id uuid not null references stories(id) on delete cascade,
  viewer_id uuid not null references users(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (story_id, viewer_id)
);

-- ---------------------------------------------------------------------------
-- Notifications and direct messages
-- ---------------------------------------------------------------------------
create type notification_type as enum ('like', 'comment', 'follow', 'follow_request', 'follow_accepted', 'message');

create table notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  actor_id uuid not null references users(id) on delete cascade,
  type notification_type not null,
  post_id uuid references posts(id) on delete cascade,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on notifications (user_id, created_at desc);

create table messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references users(id) on delete cascade,
  receiver_id uuid not null references users(id) on delete cascade,
  text text not null check (char_length(text) between 1 and 1000),
  is_read boolean not null default false,
  created_at timestamptz not null default now(),
  check (sender_id <> receiver_id)
);
create index messages_pair_idx on messages (
  least(sender_id, receiver_id), greatest(sender_id, receiver_id), created_at
);

-- ---------------------------------------------------------------------------
-- Security infrastructure: audit log and rate limiting
-- ---------------------------------------------------------------------------
create table audit_logs (
  id bigint generated always as identity primary key,
  user_id uuid references users(id) on delete set null,
  action text not null,
  ip_address text,
  user_agent text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_user_idx on audit_logs (user_id, created_at desc);

create table rate_limits (
  key text primary key,
  count int not null,
  window_start timestamptz not null
);

-- Fixed-window rate limiter. Returns true if the request is allowed.
create function check_rate_limit(p_key text, p_limit int, p_window_seconds int)
returns boolean language plpgsql as $$
declare
  v_count int;
begin
  insert into rate_limits as r (key, count, window_start)
    values (p_key, 1, now())
  on conflict (key) do update set
    count = case when r.window_start < now() - make_interval(secs => p_window_seconds) then 1 else r.count + 1 end,
    window_start = case when r.window_start < now() - make_interval(secs => p_window_seconds) then now() else r.window_start end
  returning count into v_count;
  return v_count <= p_limit;
end $$;

-- ---------------------------------------------------------------------------
-- updated_at maintenance
-- ---------------------------------------------------------------------------
create function touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
create trigger users_touch before update on users for each row execute function touch_updated_at();
create trigger business_profiles_touch before update on business_profiles for each row execute function touch_updated_at();

-- ---------------------------------------------------------------------------
-- Lock everything down: RLS on, no policies for anon/authenticated.
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'users', 'business_profiles', 'device_sessions', 'password_resets', 'follows',
    'blocks', 'posts', 'comments', 'post_likes', 'post_saves', 'stories',
    'story_views', 'notifications', 'messages', 'audit_logs', 'rate_limits'
  ] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on table %I from anon, authenticated', t);
  end loop;
end $$;

revoke execute on function check_rate_limit(text, int, int) from public, anon, authenticated;
grant execute on function check_rate_limit(text, int, int) to service_role;
revoke execute on function bump_post_counter() from public, anon, authenticated;
revoke execute on function touch_updated_at() from public, anon, authenticated;
