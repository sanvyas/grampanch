import { createClient } from "jsr:@supabase/supabase-js@2";

const url = Deno.env.get("SUPABASE_URL")!;
const svc = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

const H = { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, x-api-key, content-type", "access-control-allow-methods": "GET, POST, OPTIONS" };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: H });

const HI_MONTHS: Record<string, string> = { Jan: "जनवरी", Feb: "फ़रवरी", Mar: "मार्च", Apr: "अप्रैल", May: "मई", Jun: "जून", Jul: "जुलाई", Aug: "अगस्त", Sep: "सितंबर", Oct: "अक्टूबर", Nov: "नवंबर", Dec: "दिसंबर" };
const hiDate = (s?: string | null) => { if (!s) return ""; const [d, m] = s.split(" "); return `${parseInt(d, 10)} ${HI_MONTHS[m] ?? m}`; };
const enDate = (s?: string | null) => { if (!s) return ""; const [d, m] = s.split(" "); return `${parseInt(d, 10)} ${m}`; };

async function sha256Hex(s: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

function str(v: unknown, max = 2000): string | undefined {
  if (v === undefined || v === null) return undefined;
  const s = String(v).trim();
  return s ? s.slice(0, max) : undefined;
}

// Optional AI helper: only runs when the platform switch, the tenant switch and the secret are all present. Fails open.
async function aiCategory(tenantId: string, text: string): Promise<string | null> {
  try {
    const key = Deno.env.get("ANTHROPIC_API_KEY");
    if (!key) return null;
    const { data: s } = await svc.from("platform_settings").select("value").eq("key", "llm").maybeSingle();
    if (!s?.value?.enabled) return null;
    const { data: t } = await svc.from("tenants").select("settings").eq("id", tenantId).single();
    if (!t?.settings?.ai_triage) return null;
    const { data: cats } = await svc.from("categories").select("code,name_en").eq("tenant_id", tenantId).eq("active", true);
    if (!cats?.length) return null;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 4000);
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST", signal: ctl.signal,
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: s.value.model ?? "claude-haiku-5-5", max_tokens: 20,
        system: "You sort village complaints into categories. Reply with exactly one category code from the list and nothing else.",
        messages: [{ role: "user", content: `Categories:\n${cats.map((c) => `${c.code}: ${c.name_en}`).join("\n")}\n\nComplaint:\n${text.slice(0, 1200)}` }],
      }),
    });
    clearTimeout(timer);
    if (!r.ok) return null;
    const j = await r.json();
    const code = String(j?.content?.[0]?.text ?? "").trim().toLowerCase();
    await svc.from("usage_events").insert({ tenant_id: tenantId, kind: "ai_triage", qty: 1, meta: { model: s.value.model } });
    return cats.some((c) => c.code === code) ? code : null;
  } catch (_) { return null; }
}

function say(kind: string, b: any) {
  const sp = b.case_no_spoken;
  if (kind === "created") return {
    say_en: b.duplicate ? `Your complaint is already registered. The number is ${sp}.` : `Your complaint is registered. The number is ${sp}. It has gone to the ${b.department_en} section. We expect it to be looked at by ${enDate(b.expected_by)}.`,
    say_hi: b.duplicate ? `आपकी शिकायत पहले ही दर्ज है। नंबर है ${sp}।` : `आपकी शिकायत दर्ज हो गई है। नंबर है ${sp}। यह ${b.department_hi} विभाग को भेजी गई है। इसे ${hiDate(b.expected_by)} तक देखा जाएगा।`,
  };
  if (kind === "status") {
    const desc = String(b.description ?? b.title ?? "").replace(/\s+/g, " ").slice(0, 120);
    const open = b.status === "new" || b.status === "assigned" || b.status === "in_progress";
    const prog = Array.isArray(b.progress) && b.progress.length ? b.progress[0] : null;
    const upd = prog?.note ? String(prog.note).replace(/[.।\s]+$/, "") : null;
    const done = b.status === "resolved" || b.status === "closed";
    return {
      say_en: `Complaint ${sp}${desc ? `, about: ${desc}` : ""}. Status: ${b.status_en}.${b.assigned_to ? ` Officer: ${b.assigned_to}.` : ""}${upd ? ` Progress so far: ${upd}.` : open ? " No update from the officer yet." : ""}${open && b.expected_by ? (b.overdue ? ` The expected date ${enDate(b.expected_by)} has passed and the office has been alerted.` : ` Expected to be looked at by ${enDate(b.expected_by)}.`) : ""}${done && b.resolution_note ? ` Resolution: ${b.resolution_note}.` : ""}`,
      say_hi: `शिकायत ${sp}${desc ? `, विषय: ${desc}` : ""}। स्थिति: ${b.status_hi}।${b.assigned_to ? ` अधिकारी: ${b.assigned_to}।` : ""}${upd ? ` अब तक की प्रगति: ${upd}।` : open ? " अधिकारी की ओर से अभी कोई अपडेट नहीं है।" : ""}${open && b.expected_by ? (b.overdue ? ` अपेक्षित तारीख ${hiDate(b.expected_by)} निकल चुकी है, कार्यालय को सूचित कर दिया गया है।` : ` इसे ${hiDate(b.expected_by)} तक देखा जाएगा।`) : ""}${done && b.resolution_note ? ` समाधान: ${b.resolution_note}।` : ""}`,
    };
  }
  return { say_en: "", say_hi: "" };
}

Deno.serve(async (req) => {
  const t0 = Date.now();
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: H });
  const route = new URL(req.url).pathname.split("/").filter(Boolean).pop() ?? "";
  if (route === "health" || route === "agent-api" && req.method === "GET") return json({ ok: true, service: "samadhan-agent-api", time: new Date().toISOString() });

  const raw = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim() || (req.headers.get("x-api-key") ?? "").trim();
  if (!raw) return json({ ok: false, error: "missing_api_key" }, 401);
  const { data: key } = await svc.from("api_keys").select("id, tenant_id, last_used_at, tenants(status)").eq("key_hash", await sha256Hex(raw)).is("revoked_at", null).maybeSingle();
  if (!key) return json({ ok: false, error: "invalid_api_key" }, 401);
  // deno-lint-ignore no-explicit-any
  if ((key as any).tenants?.status !== "active") return json({ ok: false, error: "tenant_suspended" }, 403);
  const tenant = key.tenant_id as string;

  // Abuse guard: a leaked key or a looping agent cannot flood one panchayat. Limits are far above real call traffic.
  const minuteAgo = new Date(Date.now() - 60_000).toISOString();
  const { count: recent } = await svc.from("usage_events").select("id", { count: "exact", head: true }).eq("tenant_id", tenant).eq("kind", "api_request").gte("created_at", minuteAgo);
  if ((recent ?? 0) >= 120) return json({ ok: false, error: "rate_limited", say_en: "The system is busy. Please try again in a minute.", say_hi: "सिस्टम अभी व्यस्त है। कृपया एक मिनट बाद कोशिश करें।" }, 429);
  if (route === "create-case") {
    const { count: fresh } = await svc.from("cases").select("id", { count: "exact", head: true }).eq("tenant_id", tenant).eq("source", "voice").gte("created_at", new Date(Date.now() - 600_000).toISOString());
    if ((fresh ?? 0) >= 100) return json({ ok: false, error: "rate_limited", say_en: "Many complaints are coming in. Please call the panchayat office.", say_hi: "अभी बहुत शिकायतें आ रही हैं। कृपया पंचायत कार्यालय को फ़ोन करें।" }, 429);
  }

  let status = 200; let result: Record<string, unknown> = {};
  try {
    const text = await req.text();
    if (text.length > (route === "call-ended" ? 200000 : 20000)) return json({ ok: false, error: "payload_too_large" }, 413);
    const body = text ? JSON.parse(text) : {};
    const phone = str(body.phone ?? body.caller_phone ?? body.user_identifier, 40);
    if (route === "create-case") {
      // One caller cannot file a stream of complaints (power cuts still let many different villagers through).
      const digits = (phone ?? "").replace(/\D/g, "").slice(-10);
      if (digits.length === 10) {
        const { count: mine } = await svc.from("cases").select("id", { count: "exact", head: true }).eq("tenant_id", tenant).like("reporter_phone", `%${digits}`).gte("created_at", new Date(Date.now() - 600_000).toISOString());
        if ((mine ?? 0) >= 5) return json({ ok: false, error: "rate_limited", say_en: "You have already registered several complaints just now. Please call the panchayat office.", say_hi: "आप अभी कई शिकायतें दर्ज कर चुके हैं। कृपया पंचायत कार्यालय को फ़ोन करें।" }, 429);
      }
      const description = str(body.description) ?? str(body.title);
      if (!description) { status = 400; result = { ok: false, error: "description_required" }; }
      else {
        let category = str(body.category, 60);
        if (!category) category = (await aiCategory(tenant, `${body.title ?? ""} ${description}`)) ?? undefined;
        const { data, error } = await svc.rpc("agent_create_case", { p_tenant: tenant, p: {
          title: str(body.title, 160), description, category, ward: str(body.ward, 80), location: str(body.location, 300),
          priority: str(body.priority, 10), name: str(body.name, 100), phone, language: str(body.language, 5) ?? "hi", interaction_id: str(body.interaction_id, 120) } });
        if (error) { status = 400; result = { ok: false, error: error.message }; } else result = { ok: true, ...data, ...say("created", data) };
      }
    } else if (route === "case-status") {
      const { data, error } = await svc.rpc("agent_case_status", { p_tenant: tenant, p: { case_no: str(body.case_no, 20), phone, last4: str(body.last4, 8) } });
      if (error) { status = 400; result = { ok: false, error: error.message }; }
      else if (!data.found) result = { ok: true, ...data, say_en: "I could not find a complaint with that number.", say_hi: "इस नंबर की कोई शिकायत नहीं मिली।" };
      else if (data.locked) result = { ok: true, ...data, say_en: "For safety I cannot share details now. Please speak to the panchayat office.", say_hi: "सुरक्षा के कारण अभी जानकारी नहीं दे सकता। कृपया पंचायत कार्यालय से बात करें।" };
      else if (!data.verified) result = { ok: true, ...data, need_last4: true, say_en: "Please tell me the last four digits of the phone number the complaint was registered with.", say_hi: "कृपया वह फ़ोन नंबर बताइए जिससे शिकायत दर्ज हुई थी, उसके आख़िरी चार अंक।" };
      else result = { ok: true, ...data, ...say("status", data) };
    } else if (route === "list-cases") {
      const { data, error } = await svc.rpc("agent_list_by_caller", { p_tenant: tenant, p: { phone } });
      if (error) { status = 400; result = { ok: false, error: error.message }; }
      else {
        const first = data.cases?.[0];
        result = { ok: true, ...data, ...(first ? { latest_case_no_spoken: first.case_no_spoken, latest_status_en: first.status_en, latest_status_hi: first.status_hi, latest_title: first.title } : {}) };
      }
    } else if (route === "add-note") {
      const { data, error } = await svc.rpc("agent_add_note", { p_tenant: tenant, p: { case_no: str(body.case_no, 20), phone, last4: str(body.last4, 8), note: str(body.note, 500), reopen: body.reopen === true || body.reopen === "true" } });
      if (error) { status = 400; result = { ok: false, error: error.message }; }
      else result = { ok: true, ...data, ...(data.ok ? { say_en: data.reopened ? "I have reopened your complaint and told the officer." : "I have added your message to the complaint.", say_hi: data.reopened ? "मैंने आपकी शिकायत फिर से खोल दी है और अधिकारी को बता दिया है।" : "मैंने आपकी बात शिकायत में जोड़ दी है।" } : { need_last4: data.verified === false }) };
    } else if (route === "call-ended") {
      let dur = Number(body.duration_sec ?? body.call_length ?? 0);
      if (!Number.isFinite(dur) || dur < 0) dur = 0;
      const { data, error } = await svc.rpc("agent_call_ended", { p_tenant: tenant, p: { interaction_id: str(body.interaction_id, 120), duration_sec: Math.min(dur, 7200), transcript: str(body.transcript, 6000) } });
      if (error) { status = 400; result = { ok: false, error: error.message }; } else result = data;
    } else { status = 404; result = { ok: false, error: "unknown_route" }; }
  } catch (e) {
    status = e instanceof SyntaxError ? 400 : 500;
    result = { ok: false, error: status === 400 ? "invalid_json" : "server_error" };
  }

  const ms = Date.now() - t0;
  const log = svc.from("usage_events").insert({ tenant_id: tenant, kind: "api_request", qty: 1, meta: { route, ok: status < 400, status, ms } });
  const touch = (!key.last_used_at || Date.now() - new Date(key.last_used_at).getTime() > 300000)
    ? svc.from("api_keys").update({ last_used_at: new Date().toISOString() }).eq("id", key.id) : Promise.resolve();
  // deno-lint-ignore no-explicit-any
  const er = (globalThis as any).EdgeRuntime; const bg = Promise.all([log, touch]);
  if (er?.waitUntil) er.waitUntil(bg); else await bg;
  return json(result, status);
});
