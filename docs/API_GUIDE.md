# Samadhan Desk: API guide and "new panchayat" guide

One page to find out how the voice agent talks to Samadhan Desk, and what to do each time a new gram panchayat is added. Keep it true: change it in the same commit as the code.

## 1. The short answer: one URL, one key per panchayat

- **The web address (base URL) is the same for every panchayat.** Do not deploy new code for a new panchayat.
- **The API key is different for every panchayat.** The key *is* the panchayat: whichever key the voice agent sends decides which panchayat the case goes to. A key from Jawas can never read or write another panchayat's cases.
- A new panchayat therefore means: create it in the admin portal (one form), copy its API key, and paste that key into that panchayat's Sarvam agent.

```
Base URL   https://zwkalzafrswwrqauvevv.supabase.co/functions/v1/agent-api
Header     Authorization: Bearer <that panchayat's API key>
Header     Content-Type: application/json
```

Keys look like `sd_live_...`. Only a fingerprint is stored on our side, so a lost key cannot be looked up: rotate it (section 5) and paste the new one.

## 2. The admin portal

There is no separate admin site. The same web app has a **Platform** section that only the platform admin sees.

| What | Where |
|---|---|
| Web app (everyone signs in here) | https://samadhan-desk.netlify.app |
| Platform admin sign-in | the same page, with the platform admin account |
| Panchayats: create, suspend, rotate API key, see each one's admin | Platform > Panchayats |
| Usage and cost per panchayat (calls, minutes, rental, GST) | Platform > Usage and Panchayats |
| System health (database, sign-in, API, scheduler) | Platform > Health |
| Rates (per-minute, per-pulse, rental, GST) and the optional AI switch | Platform > Settings |
| Who did what on the platform | Platform > Audit |

The platform admin sees counts, cost and health. It **cannot** see case contents or citizens' phone numbers, by design. Each panchayat's own admin manages its team, roles and cases inside the same app after signing in.

## 3. The tools (endpoints)

All are `POST` with a JSON body, under the base URL above. Field names are lowercase and case-sensitive (`description`, not `Description`).

| Tool name in Sarvam | Endpoint | When the agent calls it |
|---|---|---|
| `create_complaint` | `/create-case` | Caller reports a problem |
| `check_case_status` | `/case-status` | Caller asks about a complaint |
| `find_my_complaints` | `/list-cases` | Caller has no number, and the call's own phone number is known |
| `add_complaint_information` | `/add-note` | Optional: add a message or reopen |
| (Sarvam end-of-call hook) | `/call-ended` | After the call, to record minutes and cost |
| (health check) | `GET /health` | Any time, no key needed |

### `/create-case`

| Field | Required | Notes |
|---|---|---|
| `description` | yes | The problem in the caller's own words. |
| `phone` | yes in practice | 10-digit mobile. Needed so the caller can check later. |
| `location` | no | Village, ward or landmark. |
| `name` | no | Caller's name. |
| `interaction_id` | no | Sarvam's call id. Makes a retry safe: the same id never creates a second case. |
| `category`, `priority`, `ward`, `language` | no | Leave `category` out: the system routes by words in the description. |

Reply: `ok`, `case_no`, `case_no_spoken`, `department_hi/en`, `expected_by`, `priority`, `status`, `duplicate`, `say_hi`, `say_en`. The agent reads `say_hi`; it already contains the number.

### `/case-status`

| Field | Required | Notes |
|---|---|---|
| `case_no` | yes | Digits only. |
| `last4` | yes | Last four digits of the phone the complaint was filed with. |

Reply when verified:

| Field | Meaning |
|---|---|
| `description`, `title`, `location` | What the complaint is about, in the caller's words. |
| `status`, `status_hi`, `status_en` | Current status in plain words. |
| `assigned_to` | First name of the officer, or null. |
| `progress` | Up to three latest public notes from the office: `[{on, note}]`, newest first. Empty if the office has written nothing yet. |
| `eta` / `expected_by` | Date by which it should be looked at. |
| `overdue` | true if that date has passed. |
| `resolution_note` | What was done, when resolved or closed. |
| `say_hi`, `say_en` | One ready-to-read paragraph with all of the above. |

Other replies: `need_last4:true` (ask for the digits), `found:false` (no such complaint), `locked:true` (five wrong tries in an hour; send them to the office). Only notes the officer marked public are returned, and never internal comments.

### `/list-cases`

Body `{"phone": "<the call's own number>"}`. Returns `cases` (newest first, phone masked) plus `latest_case_no_spoken`, `latest_status_hi`, `latest_title`. Use only the number the call came from, never one the caller dictates.

### `/add-note`

Body `{"case_no","last4","note","reopen"}`. `reopen:true` only when the caller says the problem came back after it was marked resolved.

### `/call-ended`

Body `{"interaction_id","duration_sec","transcript"}`. Records minutes and cost against the panchayat. Safe to send twice for the same `interaction_id`.

### Errors and limits

| Reply | Meaning |
|---|---|
| 401 `missing_api_key` / `invalid_api_key` | Header missing or key wrong or rotated. |
| 403 `tenant_suspended` | The panchayat is switched off in the portal. |
| 400 `description_required` | Create called without a description. |
| 429 `rate_limited` | More than 120 requests a minute, 100 new voice cases per 10 minutes, or 5 new cases per 10 minutes from one phone. The reply carries `say_hi`; read it and offer the office. |

## 4. Adding a new gram panchayat (checklist)

Takes about 15 minutes. Nothing is deployed.

1. **Create it.** Sign in as platform admin. Platform > Panchayats > New panchayat. Fill name, Hindi name, state, district, block, a short name (a-z, 0-9, `-`), the agent's name, office hours, and the panchayat admin's name and email. **Leave Demo off.**
2. **Copy the two secrets shown once:** the admin's temporary password and the **API key**. Send them to the right people separately. The admin must change the password at first sign-in.
3. **Panchayat admin signs in**, then in **Settings** adds the office phone number and hours, in **Team** adds the officers (one department each), and in **Roles** adds any custom roles.
4. **Sarvam agent for this panchayat.** Duplicate an existing agent (or create one), and change only:
   - the **Authorization header** in each tool to `Bearer <new key>`;
   - the **panchayat name** and `{{panchayat_state}}`, `{{office_phone}}`, `{{office_days}}`, `{{office_hours}}` in the prompt (template: `docs/SARVAM_AGENT_PROMPT.md`);
   - the **phone number** and the **knowledge base** for that area.
   Tool URLs and field names stay the same.
5. **Test before announcing.** Call the new number, file a complaint, and check that it appears on the panchayat admin's dashboard. Check its status by voice. Then run `tests/api-smoke.mjs` only against a *test* panchayat, never a real one.
6. **Go live.** Tell the panchayat admin the dashboard address and give officers their logins.

## 5. Rotating or revoking a key

Platform > Panchayats > the panchayat > Rotate API key. The old key stops working at once. Paste the new key into every Sarvam tool of that panchayat. Do this if the key was pasted anywhere public, or when staff who knew it leave.

## 6. Quick test from a terminal

```bash
curl -s https://zwkalzafrswwrqauvevv.supabase.co/functions/v1/agent-api/health

curl -s -X POST https://zwkalzafrswwrqauvevv.supabase.co/functions/v1/agent-api/create-case \
  -H "Authorization: Bearer <key>" -H "Content-Type: application/json" \
  -d '{"description":"paani nahi aa raha","location":"Ward 3","phone":"9876543210"}'
```

Test cases from a real panchayat's key are real cases in its dashboard. Use a test panchayat key for experiments.
