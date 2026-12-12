# Migrations

Files here are the SQL that was applied to the live Supabase project, in order. Each has a matching undo file in `../rollback/` from `006` onwards.

Saved so far: `004b`, `005`, `006`, `007`.

**Not saved yet:** `001_core_schema_rls`, `002_case_logic_rpcs`, `003_rpcs_agent_admin_cron`, `004a_seed_defaults_and_demo_cases` (about 70 KB). They are recorded in Supabase (`supabase_migrations.schema_migrations`). Bring them in exactly, with a Supabase access token:

```bash
supabase link --project-ref zwkalzafrswwrqauvevv
supabase db pull        # writes them under supabase/migrations/
```

Until then, this folder alone cannot rebuild the database from scratch.
