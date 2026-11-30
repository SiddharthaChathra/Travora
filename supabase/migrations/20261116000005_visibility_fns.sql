-- Visibility rules for list queries (feed, stories), evaluated in Postgres so
-- privacy and blocks are applied before LIMIT and pagination stays correct.
-- Mirrors canViewContent() in src/lib/server/privacy.ts.

create function public.can_view(p_viewer uuid, p_owner uuid)
returns boolean
language sql stable
set search_path = public, pg_temp
as $$
  select
    p_viewer = p_owner
    or (
      not exists (
        select 1 from blocks b
        where (b.blocker_id = p_viewer and b.blocked_id = p_owner)
           or (b.blocker_id = p_owner and b.blocked_id = p_viewer)
      )
      and (
        not (select u.is_private from users u where u.id = p_owner)
        or exists (
          select 1 from follows f
          where f.follower_id = p_viewer and f.following_id = p_owner and f.status = 'accepted'
        )
      )
    );
$$;

create function public.feed_posts(p_viewer uuid, p_kind post_kind, p_before timestamptz, p_limit int)
returns setof posts
language sql stable
set search_path = public, pg_temp
as $$
  select p.*
  from posts p
  where p.kind = p_kind
    and (p_before is null or p.created_at < p_before)
    and can_view(p_viewer, p.author_id)
  order by p.created_at desc
  limit least(greatest(p_limit, 1), 50);
$$;

create function public.visible_stories(p_viewer uuid)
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
        -- Stories tray shows people you follow (plus yourself), like Instagram.
        and exists (
          select 1 from follows f
          where f.follower_id = p_viewer and f.following_id = s.user_id and f.status = 'accepted'
        )
      )
    )
  order by s.created_at asc;
$$;

revoke execute on function public.can_view(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.feed_posts(uuid, post_kind, timestamptz, int) from public, anon, authenticated;
revoke execute on function public.visible_stories(uuid) from public, anon, authenticated;
grant execute on function public.can_view(uuid, uuid) to service_role;
grant execute on function public.feed_posts(uuid, post_kind, timestamptz, int) to service_role;
grant execute on function public.visible_stories(uuid) to service_role;
