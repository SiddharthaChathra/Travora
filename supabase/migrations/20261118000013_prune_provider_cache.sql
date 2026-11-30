-- Nightly cleanup of expired planner provider data (places, routes, weather, exchange rates).
select cron.schedule('prune-provider-cache', '50 3 * * *', $$delete from public.provider_cache where expires_at < now()$$);
