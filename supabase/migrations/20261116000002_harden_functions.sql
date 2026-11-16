-- Fix Supabase security advisor warnings on the core schema.
-- 1. Pin search_path on functions so they can't be hijacked by objects in other schemas.
-- 2. Move citext out of the public schema.

create schema if not exists extensions;
alter extension citext set schema extensions;

alter function public.check_rate_limit(text, int, int) set search_path = public, extensions, pg_temp;
alter function public.bump_post_counter() set search_path = public, pg_temp;
alter function public.touch_updated_at() set search_path = public, pg_temp;
