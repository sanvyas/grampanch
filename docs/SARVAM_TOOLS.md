# Connecting the Sarvam voice agent

The agent talks to Samadhan Desk with five HTTP tools. Every tool is a **POST with a JSON body** (health is a GET).

- **Base URL:** `https://zwkalzafrswwrqauvevv.supabase.co/functions/v1/agent-api`
- **Header on every call:** `Authorization: Bearer <that panchayat's API key>` (`x-api-key: <key>` also works)
- **Header:** `Content-Type: application/json`
- No other key is needed. Never put a Supabase service key in Sarvam.
- Each panchayat has its own key. The key decides which panchayat the case goes to. Rotate it from the **Voice agent** page in the app.
- Every reply is JSON with `ok`. When the agent should speak, the reply has `say_hi` (Hindi) and `say_en` (English): read these out. A rejected call returns `ok:false` and an `error` code.
- The agent has **30 seconds** to wait for a tool. Our calls take 1 to 2 seconds.
- Use the **same `interaction_id` for the whole call** (Sarvam's call or session id). It makes a retry safe: the same id never creates a second case.

## Test the connection first

```bash
curl https://zwkalzafrswwrqauvevv.supabase.co/functions/v1/agent-api/health
# {"ok":true,"service":"samadhan-agent-api",...}

curl -X POST https://zwkalzafrswwrqauvevv.supabase.co/functions/v1/agent-api/list-cases \
  -H "Authorization: Bearer YOUR_KEY" -H "Content-Type: application/json" \
  -d '{"phone":"9000000001"}'
# {"ok":true,"cases":[]}   (a wrong key gives {"ok":false,"error":"invalid_api_key"})
```

## The five tools

### 1. `create_complaint` → `POST /create-case`
Use when the caller reports a problem. Ask for the problem, the location or village landmark, the ward if they know it, and their name.

| Field | Required | Notes |
|---|---|---|
| `description` | yes | The problem in the caller's own words (any language). |
| `interaction_id` | yes | Call/session id. Makes retries safe. |
| `phone` | recommended | Caller's number (10 digits). Needed later for status checks. |
| `category` | no | One code from the list below. If omitted, the system works it out from the words. |
| `title` | no | Short one-line summary (max 160 chars). |
| `location` | no | Village, ward or landmark. |
| `ward` | no | "Ward 1" to "Ward 10". |
| `name` | no | Caller's name. |
| `priority` | no | `urgent`, `high`, `normal`, `low`. Words like fire, accident, no water for days are raised automatically. |
| `language` | no | `hi` (default) or `en`. |

Reply: `case_no`, `case_no_spoken`, `department_hi/en`, `expected_by`, `say_hi`, `say_en`, `duplicate` (true on a retry). Read `say_hi` to the caller: it already contains the case number.

Category codes (Jawas): `water_supply`, `water_quality`, `electricity_outage`, `streetlight`, `road_damage`, `drainage`, `garbage`, `toilet`, `ration`, `pension`, `awas`, `rozgar`, `health_issue`, `school_issue`, `other`.

### 2. `check_status` → `POST /case-status`
Use when the caller asks about a complaint. For safety the caller must say the **last four digits of the phone number** the complaint was filed with.

| Field | Required | Notes |
|---|---|---|
| `case_no` | yes | The number they were given (digits only). |
| `last4` | yes | Last four digits of the registering phone. |
| `phone` | no | Alternative to `last4` when the caller's number is known. |

Replies you must handle: `need_last4:true` (ask for the digits), `found:false` (no such complaint), `locked:true` (too many wrong tries, tell them to contact the office), otherwise read `say_hi`. Five wrong tries on one complaint lock it for an hour.

### 3. `find_my_complaints` → `POST /list-cases`
Use when the caller does not know the number. Body: `{"phone": "<caller number>"}`. Returns `cases` (newest first, no full phone numbers) and `latest_case_no_spoken`, `latest_status_hi`, `latest_title`.

### 4. `add_information` → `POST /add-note`
Use when the caller adds details or says the problem is not solved.

| Field | Required | Notes |
|---|---|---|
| `case_no` | yes | |
| `last4` | yes | Same verification as status. |
| `note` | yes | What the caller added (max 500 chars). |
| `reopen` | no | `true` if the problem came back after being marked solved. |

### 5. `end_of_call` → `POST /call-ended`
Call **once when the call finishes**, so the cost page is correct.

| Field | Required | Notes |
|---|---|---|
| `interaction_id` | yes | Same id as above. |
| `duration_sec` | yes | Call length in seconds. |
| `transcript` | no | Optional, stored with the call. |

A repeat of the same `interaction_id` is ignored, so it never double counts.

## Limits and errors

| Error / status | Meaning |
|---|---|
| `401 missing_api_key` / `invalid_api_key` | Header missing or key wrong or rotated. |
| `403 tenant_suspended` | Panchayat switched off from the Platform page. |
| `400 description_required`, `invalid_json` | Bad input. |
| `413 payload_too_large` | Body over 20 KB (200 KB for `call-ended`). |
| `429 rate_limited` | More than 120 requests a minute, 100 new complaints in 10 minutes for the panchayat, or 5 complaints in 10 minutes from one caller number. Reply includes a speakable `say_hi`. |

## Suggested instructions for the agent

- Always say the case number slowly, digit by digit (`case_no_spoken` is written for this).
- Never read out a full phone number. Ask only for the last four digits.
- If a tool fails or times out, say the system is busy and ask the caller to call back or contact the panchayat office. Do not invent a case number.
- Create the complaint only after confirming what the caller said back to them.
