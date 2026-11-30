-- Settings that change what the server does: preferences, per-person lists (mute, restrict,
-- close friends, hide story), story audience, comment moderation, mentions and creator verification.

-- One row of preferences per account. Validated by the app (src/lib/settings-prefs.ts); unknown
-- keys are ignored and missing keys fall back to defaults.
create table user_settings (
  user_id uuid primary key references users(id) on delete cascade,
  prefs jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- People an account has put on a list. Nobody is told they're on someone's list.
create type user_list_kind as enum ('mute_posts', 'mute_stories', 'restrict', 'close_friend', 'hide_story');
create table user_lists (
  owner_id uuid not null references users(id) on delete cascade,
  kind user_list_kind not null,
  target_id uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (owner_id, kind, target_id),
  check (owner_id <> target_id)
);
create index user_lists_target_idx on user_lists (target_id, kind);

-- Stories can be for close friends only.
alter table stories add column audience text not null default 'everyone' check (audience in ('everyone', 'close_friends'));

-- Comments the post owner's settings hold back: 'restricted' (shown to the commenter and the post
-- owner only) or 'hidden_word' (shown to the commenter only).
alter table comments add column held text check (held in ('restricted', 'hidden_word'));

alter type notification_type add value if not exists 'mention';
alter type notification_type add value if not exists 'creator_verified';
alter type notification_type add value if not exists 'creator_rejected';

-- Creators asking for the verified badge. Evidence is links to their public channels, not ID documents.
create table creator_verifications (
  user_id uuid primary key references users(id) on delete cascade,
  category text not null check (category in ('vlogger', 'photographer', 'guide', 'writer')),
  links text[] not null check (cardinality(links) between 1 and 5),
  about text not null check (char_length(about) between 20 and 1000),
  status verification_status not null default 'pending',
  review_note text check (char_length(review_note) <= 500),
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references users(id) on delete set null
);
create index creator_verifications_status_idx on creator_verifications (status, submitted_at);
create index creator_verifications_reviewer_idx on creator_verifications (reviewed_by);

alter table user_settings enable row level security;
alter table user_lists enable row level security;
alter table creator_verifications enable row level security;

-- Feed: also leave out authors the viewer muted.
create or replace function public.feed_posts(p_viewer uuid, p_kind post_kind, p_before timestamptz, p_limit int)
returns setof posts
language sql stable
set search_path = public, pg_temp
as $$
  select p.*
  from posts p
  where p.kind = p_kind
    and (p_before is null or p.created_at < p_before)
    and can_view(p_viewer, p.author_id)
    and not exists (
      select 1 from user_lists l
      where l.owner_id = p_viewer and l.kind = 'mute_posts' and l.target_id = p.author_id
    )
  order by p.created_at desc
  limit least(greatest(p_limit, 1), 50);
$$;

-- Stories: respect mutes, "hide story from" and close-friends-only stories.
create or replace function public.visible_stories(p_viewer uuid)
returns setof stories
language sql stable
set search_path = public, pg_temp
as $$
  select s.*
  from stories s
  where s.expires_at > now()
    and (
      s.user_id = p_viewer
      or (
        can_view(p_viewer, s.user_id)
        and exists (
          select 1 from follows f
          where f.follower_id = p_viewer and f.following_id = s.user_id and f.status = 'accepted'
        )
        and not exists (
          select 1 from user_lists l
          where l.owner_id = p_viewer and l.kind = 'mute_stories' and l.target_id = s.user_id
        )
        and not exists (
          select 1 from user_lists l
          where l.owner_id = s.user_id and l.kind = 'hide_story' and l.target_id = p_viewer
        )
        and (
          s.audience = 'everyone'
          or exists (
            select 1 from user_lists l
            where l.owner_id = s.user_id and l.kind = 'close_friend' and l.target_id = p_viewer
          )
        )
      )
    )
  order by s.created_at asc;
$$;

-- ---------------------------------------------------------------------------
-- Stories, Instagram-style: replies and reactions arrive as messages linked to the story,
-- stories can be shared in a message, and highlights keep chosen stories on a profile.
-- ---------------------------------------------------------------------------
alter table messages add column kind text not null default 'text'
  check (kind in ('text', 'story_reply', 'story_reaction', 'story_share'));
alter table messages add column story_id uuid references stories(id) on delete set null;
create index messages_story_idx on messages (story_id) where story_id is not null;

create table story_highlights (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 30),
  created_at timestamptz not null default now()
);
create index story_highlights_user_idx on story_highlights (user_id, created_at);

create table story_highlight_items (
  highlight_id uuid not null references story_highlights(id) on delete cascade,
  story_id uuid not null references stories(id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (highlight_id, story_id)
);
create index story_highlight_items_story_idx on story_highlight_items (story_id);

alter table story_highlights enable row level security;
alter table story_highlight_items enable row level security;
