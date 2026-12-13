drop function if exists public.dashboard_breakdown(integer, uuid);
drop function if exists public.dashboard_stats(integer, uuid);
-- then re-create the pre-010 dashboard_stats(integer) from supabase_migrations.schema_migrations / migration 003.
