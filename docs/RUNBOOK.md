# Samadhan Desk runbook

How to deploy a change, undo it, add a panchayat, and go live for real calls. Keep this file true: if you change how something works, change it here.

## 1. What runs where

| Part | Where | Source in this repo |
|---|---|---|
| Web app (React, Vite) | Netlify site `samadhan-desk` | `src/`, `netlify.toml` |
| Database, auth, storage, cron | Supabase project `zwkalzafrswwrqauvevv` (Mumbai) | `supabase/migrations/` |
| Voice agent API | Supabase Edge Function `agent-api` | `supabase/functions/agent-api/` |
| Admin API (team, roles, new panchayat) | Supabase Edge Function `admin-api` | `supabase/functions/admin-api/` |
| Voice agent | Sarvam (outside this repo) | tool settings are shown in the app under **Voice agent** |

Never touch the other Supabase project `bajnpbdjvbyasrovotsc`.

## 2. Tests you can run any time

Both need Node 20 and read credentials from the environment. Neither keeps secrets in the repo.

```bash
# Voice agent API: 29 checks (create, retry, status lockout, notes, call-ended, errors)
API_URL=https://zwkalzafrswwrqauvevv.supabase.co/functions/v1/agent-api API_KEY=<key of a TEST tenant> node tests/api-smoke.mjs

# Roles and permissions: creates a throwaway demo tenant and tries to break the rules as each kind of user
PLATFORM_EMAIL=... PLATFORM_PASSWORD=... node tests/admin-guard.mjs
```

On this cloud sandbox prefix with `NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt`.

Run the API test against a **test tenant** (`qa-test-gp`), never against the real panchayat: it creates cases.

Test tenants cannot be deleted with a plain `delete`, because case history is append-only on purpose. To remove a throwaway tenant, run this once, replacing `<TENANT_ID>` and `<SLUG>`:

```sql
begin;
set local session_replication_role = replica;  -- test tenants only. Switches off the append-only guard for the next statements.
delete from attachments where tenant_id='<TENANT_ID>';
delete from case_events where tenant_id='<TENANT_ID>';
delete from cases where tenant_id='<TENANT_ID>';
delete from members where tenant_id='<TENANT_ID>';
delete from routing_rules where tenant_id='<TENANT_ID>';
delete from categories where tenant_id='<TENANT_ID>';
delete from wards where tenant_id='<TENANT_ID>';
delete from departments where tenant_id='<TENANT_ID>';
delete from roles where tenant_id='<TENANT_ID>';
delete from api_keys where tenant_id='<TENANT_ID>';
delete from usage_events where tenant_id='<TENANT_ID>';
delete from audit_log where tenant_id='<TENANT_ID>';
delete from tenants where id='<TENANT_ID>';
set local session_replication_role = origin;  -- back to normal so deleting the login accounts cleans every auth table
delete from auth.users where email like '%@<SLUG>.%';
commit;
```

Never run this for a real panchayat. A real panchayat that stops using the service is **suspended** from the Platform page, not deleted.

## 3. Shipping a change safely

Order matters. Always **database, then edge functions, then web app**, because the web app depends on both and the old web app must keep working while the database moves ahead.

1. Write the change. A database change is a new file `supabase/migrations/NNN_name.sql` **and** a matching `supabase/rollback/NNN_down.sql`.
2. Make it backwards compatible: add columns and functions, do not remove or rename what the live web app still uses. Remove old things in a later release once nobody uses them.
3. Try it on a test tenant first. Run both test scripts above.
4. Apply the migration, deploy `agent-api` / `admin-api`, then publish the web app.
5. Run the two test scripts again. Open the app as a supervisor, an officer and a sarpanch and look at Team, Roles and one case.

The CI check (`.github/workflows/ci.yml`) type-checks and builds the app with production flags, and fails if the production bundle contains the demo password.

### Undo

- **Web app**: in Netlify, Deploys, pick the last good deploy, **Publish deploy**. Takes seconds.
- **Edge function**: redeploy the previous version of the file from git (`git show <old-commit>:supabase/functions/admin-api/index.ts`).
- **Database**: run the matching file in `supabase/rollback/`. Migration 006 has `006_down.sql`. Data written since then stays, so read the file first.

## 4. Adding a new panchayat

1. Sign in to the web app as the platform admin. **Panchayats**, **New panchayat**.
2. Fill the name, short name, block, district and the admin's email. Leave **Demo** off. This creates the panchayat, its departments, categories and wards, the four standard roles, the admin account, and the voice agent API key. All in one step.
3. Copy the admin's temporary password and the API key shown once. Send them separately and safely. The admin must change the password at first sign-in.
4. The admin signs in, adds the team under **Team** and, if needed, creates extra roles under **Roles**.
5. Still done by hand, once per panchayat: create the Sarvam agent, add the five tools (the app's **Voice agent** page shows the exact settings), attach the phone number, add the knowledge base. Paste the API key into the Sarvam tools.

The platform admin can see counts, usage, cost and health. It cannot see case contents or citizen phone numbers.

## 4b. Inviting people and password recovery (migration 011)
Team > Add a team member offers three ways. Whichever is used, the person opens a one-time link, then chooses their own password on the "Set a new password" screen.
- **Email invitation**: Supabase mails the link. Needs two things in the Supabase dashboard, which the app cannot set: Authentication > URL Configuration > Site URL = `https://samadhan-desk.netlify.app` (and the same under Redirect URLs), and a custom SMTP provider (Authentication > Emails > SMTP). Without SMTP, Supabase's built-in sender only reaches team members and is heavily limited. If the send fails the admin sees a message and can use the next option.
- **Share a link**: no email. The admin gets a link of the form `https://samadhan-desk.netlify.app/?invite_token=...` to send by WhatsApp or SMS. The app redeems the token itself, so it works whatever Site URL is set. Opening it once uses it up; "Invite pending" and Resend / New link show on the Team page until the person sets a password.
- **Temporary password**: as before.
"Forgot password?" on the sign-in page emails a reset link (also needs Site URL and SMTP).
Test without email: `admin-api` `create_member` with `invite_mode:"link"`, open the returned link in a browser.

## 5. Going live for real calls (checklist)

- [ ] Production site is published from `main` or a deploy you chose (Netlify, Deploys, Publish). `netlify.toml` asks for demo logins off in production, but **verify it**: open the live login page and check there are no demo buttons, and that the site's JavaScript does not contain `Samadhan@2026`. If a site-level `VITE_DEMO_LOGIN` variable in Netlify overrides it, set that to `0`.
- [ ] A **real** panchayat exists (not demo). Do not use `jawas-gp`: it holds fictional cases and demo users with a shared password.
- [ ] Supabase Auth, Settings, **Leaked password protection** is on. (Dashboard only.)
- [ ] The panchayat admin has changed their temporary password and created the real staff accounts. Demo users do not exist in this panchayat.
- [ ] Departments, categories, wards, routing rules and time limits match the panchayat. Check **Settings**.
- [ ] Sarvam tools point at `https://zwkalzafrswwrqauvevv.supabase.co/functions/v1/agent-api/<route>` with `Authorization: Bearer <that panchayat's key>`. Tool wait is 30 seconds at most. Our calls take 1 to 2 seconds.
- [ ] Sarvam's end-of-call step calls `call-ended` with the same `interaction_id` and the call duration. Without it the cost page stays empty.
- [ ] Make three test calls: one new complaint, one status check, one added note. Confirm each shows on the officer's dashboard and that the electrician-type officer sees only their department.
- [ ] Supabase backups: check Dashboard, Database, Backups. Point-in-time recovery is a paid Supabase add-on; confirm what the current plan keeps and turn it on before real citizen data is relied on.

## 6. Cost: what the numbers mean

The Platform pages show an **estimate**: call minutes from the voice agent's `call-ended` report times the rates in Platform settings (agent per minute, telephony per 30-second pulse), plus the number rental for each live panchayat, plus 18% GST. It does not include Supabase or Netlify hosting, or the optional AI helper (small, off by default). Compare with the Sarvam invoice every month and correct the rates if they differ.

## 7. Limits and guards already in place

- Voice agent API: 120 requests a minute and 100 new complaints in 10 minutes per panchayat, and 5 complaints in 10 minutes from one caller number (tunable in `agent-api/index.ts`), then a polite 429 the agent can speak. Payload size caps. Retries with the same `interaction_id` never make duplicate cases. Status checks lock after wrong phone digits.
- Case history and the audit log cannot be edited or deleted.
- Nobody can give a role more power than they have themselves; the last admin of a panchayat cannot be removed; nobody can change their own role.

## 8. Known gaps (be honest in front of the superiors)

- No SMS or WhatsApp alerts yet.
- No error alerting. Look at Platform health each day until a monitor is added.
- No staging environment. Use a test tenant and the two test scripts.
- Migrations `001` to `004a` are in Supabase but not yet saved in `supabase/migrations/` (see the README there). Run `supabase db pull` with a Supabase access token to bring them into the repo. Until then the repo alone cannot rebuild the database.
- Sarvam agent creation is manual.
