# Samadhan Desk: project context for Claude Code

Multi-tenant case-management platform for gram panchayats, connected to a Sarvam voice agent.
Citizens call the voice agent in Hindi/local language -> agent calls our Agent API -> case appears on the officer dashboard.
Product name: **Samadhan Desk**. Audience: low-tech government officers, so Hindi first, big tap targets, plain words.

## Stack
- Web app: React 18 + Vite + TypeScript, plain CSS (src/styles.css), react-router, recharts, supabase-js. Hosted on Netlify (site `samadhan-desk`, id 34b704a1-2f1c-4b1c-9bdc-930c87bd1dc8, not yet deployed).
- Backend: Supabase project `zwkalzafrswwrqauvevv` (ap-south-1 Mumbai, org "Sanskar"). Do not touch the other project `bajnpbdjvbyasrovotsc`.
- Edge Functions (Deno), both `verify_jwt=false` and doing their own auth:
  - `agent-api`: Bearer per-tenant API key (sha256 in `api_keys`). Routes: create-case, case-status, list-cases, add-note, call-ended, health. Idempotent on `interaction_id`.
  - `admin-api`: user JWT. Actions: bootstrap, create_platform_admin, provision_tenant, create_member, update_member, reset_password, rotate_api_key, health_run.
- Source of the functions and migrations lives in Supabase. Export them into this repo with:
  - `supabase functions download agent-api` and `supabase functions download admin-api`
  - `supabase db pull` (migrations 001_core_schema_rls, 002_case_logic_rpcs, 003_rpcs_agent_admin_cron, 004a_seed_defaults_and_demo_cases, 004b_admin_reset_demo, 005_lock_down_rpcs_and_indexes)

## Key design rules (do not break)
- One pooled DB, `tenant_id` + RLS on every table. "Deploy for a new panchayat" = `provision_tenant` (creates tenant, seeds defaults, admin user, API key).
- All case writes go through RPCs, so `case_events` stays append-only. Platform admin must NOT see case contents.
- Visibility: supervisor/admin/viewer see all tenant cases; officer sees own department or assigned. Full citizen phone is column-protected (`reporter_phone`); UI shows `reporter_phone_masked`, reveal via `case_get_phone` (audited). Never `select *` from `cases`; use `CASE_COLS` in src/lib/supabase.ts.
- `agent_*` and `svc_*` functions are service-role only (migration 005). Keep it that way. Never put the service-role key in the browser or the voice agent.
- Assignment is rules-based (routing rule, else least-busy officer in department). SLA escalation runs via pg_cron every 15 minutes. LLM triage is optional, fail-open, off by default.
- Hindi first, English toggle (src/lib/i18n.tsx). Design: indigo ink, marigold primary, madder red ONLY for overdue/errors; five-block status band is the signature element.

## Roles and permissions (migration 006, live)
- Roles are per panchayat rows in `roles`: a list of permission keys plus `case_scope` (all/department/assigned) and `status_scope` (any/own). Four presets are seeded for every tenant (tenant_admin, supervisor, officer, viewer = Sarpanch); presets are locked. Custom roles are made on the Roles page.
- Permission keys: case.create, case.comment, case.status, case.reopen_close, case.assign, case.phone, assignable, receives_cases, dashboard.view, team.manage, roles.manage, settings.manage.
- All checks go through `app.has_perm()` / `app.status_scope()` in the database; the web app only hides what the server would refuse (`can()` in src/lib/auth.tsx). `members.role` is still filled (from `roles.legacy_key`) for backward compatibility.
- admin-api rules: nobody can grant more than they hold (`assertGrantable`), nobody changes their own role or active flag, the last admin cannot be removed, presets are locked, a role in use cannot be deleted, the platform admin can reset passwords of panchayat admins only.

## Status (2026-12-12)
Done and tested: schema, RLS, roles and permissions, agent API (29 checks, `tests/api-smoke.mjs`), admin guardrails (32 checks, `tests/admin-guard.mjs`), rate limits on the agent API, per-panchayat cost with rental and GST, change-password for everyone, calmer UI, Team edit, Roles page.
Web app: LIVE in production at https://samadhan-desk.netlify.app (deployed 2026-12-12 by upload from branch claude/nifty-gauss-khsovq via the Netlify deploy helper; the Netlify project is not linked to GitHub, so a git push does not deploy). Production has demo logins off (verified: no demo buttons, demo password absent from the bundle). To redeploy, ask the Netlify `deploy-site` tool for the upload command and run it from the repo with the proxy variables; the sandbox must allow `netlify-mcp.netlify.app`.
Separate DEMO site (one-click demo logins ON, same backend): https://samadhan-desk-demo.netlify.app (Netlify project samadhan-desk-demo, id b27a10bd-23fa-4aa1-9e81-f29dd42692b7). It is deployed from a copy of the repo whose netlify.toml sets VITE_DEMO_LOGIN=1 for production; never deploy that copy to the main site. Sarvam tool setup: docs/SARVAM_TOOLS.md.
Demo tenant `jawas-gp` holds fictional data and shared-password demo users. Do not use it for real calls. Create a real, non-demo panchayat from the Platform page. Platform admin is `platform@samadhan.demo`; its password was shared in chat: change it with the key icon in the top bar.
Added 2026-12-13 (migrations 008-011, admin-api v7; web app needs a redeploy to carry them): richer `/case-status` reply, reopen and back-and-forth case transitions fixed (009), Reports page with Excel/CSV/PDF export, dashboard chart types and widget filters (010), case list filters and sorting, invite by email or share-link with forced set-password, "Forgot password?" (011). Email invites and reset emails need Supabase Site URL and SMTP configured in the dashboard (see RUNBOOK 4b); share-link and temporary password work without them.
Not done: leaked-password protection (Supabase dashboard only), SMS/WhatsApp alerts, citizen photo link, AI triage key, automatic Sarvam agent creation, error alerting, staging, export of migrations 001-005 into the repo (`supabase db pull`), the Sarvam tool config doc, the spec and pitch deck, KB split per article for Sarvam and a Rajasthan rewrite.
See docs/RUNBOOK.md for deploy order, rollback, adding a panchayat, and the go-live checklist.

## Run locally
`cp .env.example .env && npm install && npm run dev`
