-- Cached AI results (review highlights, insight summaries), shared by all server instances.
create table ai_cache (
  key text primary key,
  value jsonb not null,
  expires_at timestamptz not null
);
create index ai_cache_expiry_idx on ai_cache (expires_at);
alter table ai_cache enable row level security;

select cron.schedule('prune-ai-cache', '45 3 * * *', $$delete from public.ai_cache where expires_at < now()$$);
