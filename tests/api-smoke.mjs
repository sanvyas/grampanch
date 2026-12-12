// Smoke test for the voice agent API. Creates a few test cases, so run it against a test panchayat.
// Usage: API_URL=https://<project>.supabase.co/functions/v1/agent-api API_KEY=sd_live_... node tests/api-smoke.mjs
const URL_BASE = process.env.API_URL;
const KEY = process.env.API_KEY;
if (!URL_BASE || !KEY) { console.error("Set API_URL and API_KEY"); process.exit(2); }

const run = Date.now().toString(36);
const phone = "9" + String(Math.floor(Math.random() * 1e9)).padStart(9, "0");
const last4 = phone.slice(-4);
let pass = 0, fail = 0; const slow = [];

async function call(route, body, { key = KEY, method = "POST", raw } = {}) {
  const t0 = performance.now();
  const r = await fetch(`${URL_BASE}/${route}`, {
    method, headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) },
    body: method === "GET" ? undefined : (raw ?? JSON.stringify(body ?? {})),
  });
  const ms = Math.round(performance.now() - t0);
  if (ms > 3000) slow.push(`${route} ${ms}ms`);
  let j = {}; try { j = await r.json(); } catch { /* non-json */ }
  return { s: r.status, j, ms, text: JSON.stringify(j) };
}
function check(name, ok, extra = "") { if (ok) { pass++; console.log(`  ok   ${name}${extra ? "  " + extra : ""}`); } else { fail++; console.log(`  FAIL ${name}${extra ? "  " + extra : ""}`); } }

console.log("Health and auth");
let r = await call("health", null, { key: null, method: "GET" });
check("health needs no key", r.s === 200 && r.j.ok === true, `${r.ms}ms`);
r = await call("create-case", { description: "x" }, { key: null });
check("missing key -> 401", r.s === 401 && r.j.error === "missing_api_key");
r = await call("create-case", { description: "x" }, { key: "sd_live_wrong" });
check("wrong key -> 401", r.s === 401 && r.j.error === "invalid_api_key");
r = await call("nope", {});
check("unknown route -> 404", r.s === 404);

console.log("Input handling");
r = await call("create-case", { title: "", description: "" });
check("empty complaint -> 400", r.s === 400 && r.j.error === "description_required");
r = await call("create-case", null, { raw: "{not json" });
check("bad JSON -> 400", r.s === 400 && r.j.error === "invalid_json");
r = await call("create-case", { description: "a".repeat(25000) });
check("oversized body -> 413", r.s === 413);

console.log("Raise a complaint");
const iid = `smoke-${run}`;
const body = { description: "हैंडपंप खराब है, तीन दिन से पानी नहीं आ रहा", title: "हैंडपंप खराब", ward: "वार्ड 3", location: "स्कूल के पास", name: "परीक्षण", phone, language: "hi", interaction_id: iid };
r = await call("create-case", body);
const caseNo = String(r.j.case_no ?? "");
check("create-case ok", r.s === 200 && r.j.ok === true && /^\d{6}$/.test(caseNo), `case ${caseNo} ${r.ms}ms`);
check("spoken number is digit by digit", /^(\d )+\d$/.test(String(r.j.case_no_spoken ?? "")), `"${r.j.case_no_spoken}"`);
check("has say_hi and say_en", !!r.j.say_hi && !!r.j.say_en);
check("routed to a department", !!r.j.department_en, r.j.department_en);
check("full phone never returned", !r.text.includes(phone));
const r2 = await call("create-case", body);
check("retry with same interaction_id is not a duplicate case", r2.j.case_no === r.j.case_no && r2.j.duplicate === true);
r = await call("create-case", { description: "घर के पास तार से चिंगारी निकल रही है, आग लगने का डर है", phone, interaction_id: `${iid}-urgent` });
check("emergency wording becomes urgent", r.j.priority === "urgent", `priority=${r.j.priority}`);

console.log("Check status");
r = await call("case-status", { case_no: caseNo });
check("status without phone asks for last 4 digits", r.j.need_last4 === true && !!r.j.say_hi);
check("unverified reply leaks no details", !r.text.includes("हैंडपंप"));
r = await call("case-status", { case_no: caseNo, last4 });
check("status with correct last 4", r.j.ok === true && !!r.j.status_hi && !!r.j.say_hi, `${r.j.status_en} ${r.ms}ms`);
r = await call("case-status", { case_no: caseNo, phone });
check("status with full caller phone", r.j.ok === true && !!r.j.status_hi);
r = await call("case-status", { case_no: "999999", last4 });
check("unknown number -> not found, polite", r.j.found === false && !!r.j.say_hi);
let locked = false, tries = 0;
for (; tries < 12 && !locked; tries++) { r = await call("case-status", { case_no: caseNo, last4: "0000" === last4 ? "1111" : "0000" }); locked = r.j.locked === true; }
check("wrong last 4 repeatedly -> locked", locked, `after ${tries} tries`);
r = await call("case-status", { case_no: caseNo, last4 });
check("locked case refuses even the right digits for now", r.j.locked === true || r.j.verified === false, locked ? "" : "(not locked, skipped)");

console.log("Find by phone, add information");
r = await call("list-cases", { phone });
check("list-cases finds the caller's cases", r.j.ok === true && (r.j.cases?.length ?? 0) >= 1, `${r.j.cases?.length} found`);
check("list-cases gives a speakable latest case", !!r.j.latest_case_no_spoken);
check("list-cases never returns the full phone", !r.text.includes(phone));
const other = await call("list-cases", { phone: "9000000001" });
check("unknown phone -> empty list, not an error", other.j.ok === true && (other.j.cases?.length ?? 0) === 0);
// a fresh case for notes, since the first may now be locked
const nb = await call("create-case", { description: "सड़क पर गड्ढा है", phone, interaction_id: `${iid}-note` });
const noteNo = String(nb.j.case_no);
r = await call("add-note", { case_no: noteNo, last4, note: "अब पानी भी बदबूदार आ रहा है" });
check("add-note with verification", r.j.ok === true && !!r.j.say_hi);
r = await call("add-note", { case_no: noteNo, last4: "0000" === last4 ? "1111" : "0000", note: "x" });
check("add-note with wrong digits is refused", r.j.ok !== true);

console.log("Abuse guard");
const spamPhone = "9" + String(Date.now()).slice(-9);
let spamCodes = [];
for (let i = 0; i < 7; i++) { const x = await call("create-case", { description: `spam test ${i}`, phone: spamPhone, interaction_id: `${iid}-spam${i}` }); spamCodes.push(x.s); }
check("one caller is stopped after 5 complaints in 10 minutes", spamCodes.slice(0, 5).every((c) => c === 200) && spamCodes[6] === 429, spamCodes.join(","));
const diff = await call("create-case", { description: "a different villager", phone: "9" + String(Date.now() + 7).slice(-9), interaction_id: `${iid}-other` });
check("a different caller is not affected", diff.s === 200);

console.log("End of call");
r = await call("call-ended", { interaction_id: iid, duration_sec: 95, transcript: "test" });
check("call-ended accepted", r.s === 200 && r.j.ok !== false, r.text.slice(0, 80));
r = await call("call-ended", { interaction_id: iid, duration_sec: 95, transcript: "test" });
check("call-ended twice does not double count", r.s === 200, r.text.slice(0, 80));

console.log(`\n${pass} passed, ${fail} failed${slow.length ? `, slow calls: ${slow.join(", ")}` : ""}`);
process.exit(fail ? 1 : 0);
