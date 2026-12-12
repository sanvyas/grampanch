// End-to-end guardrail test for admin-api + roles. Creates a throwaway demo tenant, attacks it as each kind of user, prints PASS/FAIL.
// Run: NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt PLATFORM_EMAIL=... PLATFORM_PASSWORD=... node tests/admin-guard.mjs
// Cleanup of the test tenant is done separately with SQL (see bottom of output).
const BASE = process.env.SUPABASE_URL || "https://zwkalzafrswwrqauvevv.supabase.co";
const KEY = process.env.SUPABASE_KEY || "sb_publishable_O2J0yc20YzRIBHpiLMTqfA_SeQmDIWr";
const SLUG = process.env.TEST_SLUG || "qa-guard";
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { cond ? pass++ : fail++; console.log(`${cond ? "PASS" : "FAIL"}  ${name}${cond ? "" : "  -> " + extra}`); };

async function login(email, password) {
  const r = await fetch(`${BASE}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: KEY, "content-type": "application/json" }, body: JSON.stringify({ email, password }) });
  const j = await r.json(); if (!j.access_token) throw new Error(`login failed ${email}: ${JSON.stringify(j).slice(0, 120)}`);
  return j.access_token;
}
const admin = (tok, body) => fetch(`${BASE}/functions/v1/admin-api`, { method: "POST", headers: { authorization: `Bearer ${tok}`, apikey: KEY, "content-type": "application/json" }, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
const rest = (tok, path) => fetch(`${BASE}/rest/v1/${path}`, { headers: { authorization: `Bearer ${tok}`, apikey: KEY } }).then((r) => r.json());
const rpc = (tok, fn, args = {}) => fetch(`${BASE}/rest/v1/rpc/${fn}`, { method: "POST", headers: { authorization: `Bearer ${tok}`, apikey: KEY, "content-type": "application/json" }, body: JSON.stringify(args) }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));

const plat = await login(process.env.PLATFORM_EMAIL, process.env.PLATFORM_PASSWORD);
const prov = await admin(plat, { action: "provision_tenant", slug: SLUG, name: "QA Guard Panchayat", admin_email: `admin@${SLUG}.test`, admin_name: "QA Admin", demo: true });
ok("platform admin provisions a tenant", prov.ok === true, JSON.stringify(prov));
if (!prov.ok) process.exit(1);
const tid = prov.tenant.id;
const PW = prov.demo.password;
const tadmin = await login(`admin@${SLUG}.test`, prov.admin.temp_password);
const sup = await login(`gvo@${SLUG}.demo`, PW);
const elec = await login(`electrician@${SLUG}.demo`, PW);
const sarp = await login(`sarpanch@${SLUG}.demo`, PW);

const roles = await rest(sup, `roles?tenant_id=eq.${tid}&select=*`);
const byKey = Object.fromEntries(roles.filter((r) => r.key).map((r) => [r.key, r]));
ok("4 preset roles seeded for the new tenant", Object.keys(byKey).length === 4, Object.keys(byKey).join());

// --- supervisor limits
let r = await admin(sup, { action: "create_role", name_en: "Too big", name_hi: "बहुत बड़ा", permissions: ["case.create", "settings.manage"], case_scope: "all", status_scope: "any" });
ok("supervisor cannot create a role with settings.manage", r.error === "role_too_powerful", JSON.stringify(r));
r = await admin(sup, { action: "create_role", name_en: "Ward clerk", name_hi: "वार्ड क्लर्क", permissions: ["case.create", "case.comment", "dashboard.view"], case_scope: "all", status_scope: "own" });
ok("supervisor creates custom role 'Ward clerk'", r.ok === true, JSON.stringify(r));
const clerkRole = r.role;
r = await admin(sup, { action: "create_role", name_en: "Ward clerk", name_hi: "x", permissions: ["case.create"], case_scope: "all", status_scope: "own" });
ok("duplicate role name rejected", r.error === "role_name_taken", JSON.stringify(r));
r = await admin(sup, { action: "create_role", name_en: "Bogus", name_hi: "x", permissions: ["case.create", "god.mode"] });
ok("unknown permission rejected", r.error === "invalid_permission", JSON.stringify(r));
r = await admin(sup, { action: "create_member", email: `clerk@${SLUG}.test`, full_name: "Test Clerk", role_id: clerkRole.id });
ok("supervisor adds a person with the custom role", r.ok === true, JSON.stringify(r));
const clerkPw = r.temp_password, clerkId = r.user_id;
r = await admin(sup, { action: "create_member", email: `x1@${SLUG}.test`, full_name: "Escalator", role_id: byKey.tenant_admin.id });
ok("supervisor cannot add a panchayat admin", r.error === "role_too_powerful", JSON.stringify(r));
r = await admin(sup, { action: "create_member", email: `x2@${SLUG}.test`, full_name: "Dept less", role: "officer" });
ok("officer role without a department is rejected", r.error === "department_required", JSON.stringify(r));
const { data: _ } = { data: null };
const adminRow = (await rest(sup, `members?tenant_id=eq.${tid}&role_id=eq.${byKey.tenant_admin.id}&select=user_id`))[0];
r = await admin(sup, { action: "update_member", user_id: adminRow.user_id, active: false });
ok("supervisor cannot switch off the admin", r.error === "role_too_powerful", JSON.stringify(r));
r = await admin(sup, { action: "reset_password", user_id: adminRow.user_id });
ok("supervisor cannot reset the admin's password", r.error === "role_too_powerful", JSON.stringify(r));
const supRow = (await rest(sup, `members?tenant_id=eq.${tid}&role_id=eq.${byKey.supervisor.id}&select=user_id`))[0];
r = await admin(tadmin, { action: "update_member", user_id: adminRow.user_id, role: "viewer" });
ok("nobody can change their own role", r.error === "cannot_change_self", JSON.stringify(r));
const elecRow = (await rest(sup, `members?tenant_id=eq.${tid}&full_name=like.*बिजली*&select=user_id`))[0];
r = await admin(sup, { action: "reset_password", user_id: elecRow.user_id });
ok("on a demo panchayat, seeded demo accounts cannot be reset by users", r.error === "demo_account_locked", JSON.stringify(r));
r = await admin(sup, { action: "update_member", user_id: elecRow.user_id, active: false });
ok("on a demo panchayat, seeded demo accounts cannot be switched off", r.error === "demo_account_locked", JSON.stringify(r));
r = await admin(sup, { action: "update_role", role_id: byKey.officer.id, name_en: "Officer", permissions: ["case.create"] });
ok("preset roles are locked", r.error === "preset_locked", JSON.stringify(r));
r = await admin(sup, { action: "delete_role", role_id: clerkRole.id });
ok("role in use cannot be deleted", r.error === "role_in_use", JSON.stringify(r));
r = await admin(sup, { action: "rotate_api_key" });
ok("supervisor cannot rotate the voice-agent key", r.status === 403, JSON.stringify(r));

// --- officers and sarpanch have no management powers
for (const [who, tok] of [["officer", elec], ["sarpanch", sarp]]) {
  r = await admin(tok, { action: "create_member", email: `z-${who}@${SLUG}.test`, full_name: "Nope", role: "viewer" });
  ok(`${who} cannot add people`, r.status === 403, JSON.stringify(r));
  r = await admin(tok, { action: "create_role", name_en: "Nope", name_hi: "x", permissions: [] });
  ok(`${who} cannot create roles`, r.status === 403, JSON.stringify(r));
}

// --- the custom role really limits what the person can do
const clerk = await login(`clerk@${SLUG}.test`, clerkPw);
const meC = await rpc(clerk, "me");
ok("custom role shows up in me()", meC.body?.member?.perms?.includes("case.create") && !meC.body.member.perms.includes("case.status"), JSON.stringify(meC.body?.member));
const visible = await rest(clerk, "cases?select=id&limit=1000");
const visibleSup = await rest(sup, "cases?select=id&limit=1000");
ok("clerk (scope all) sees every case, like the supervisor", Array.isArray(visible) && visible.length === visibleSup.length && visible.length > 0, `${visible.length} vs ${visibleSup.length}`);
const anyCase = visible[0].id;
r = await rpc(clerk, "case_set_status", { p_case: anyCase, p_status: "closed", p_note: "x" });
ok("clerk cannot change status", r.status >= 400, JSON.stringify(r.body));
r = await rpc(clerk, "case_assign", { p_case: anyCase, p_assignee: null, p_department: null, p_note: "x" });
ok("clerk cannot assign", r.status >= 400, JSON.stringify(r.body));
r = await rpc(clerk, "case_get_phone", { p_case: anyCase });
ok("clerk cannot reveal the phone number", r.status >= 400, JSON.stringify(r.body));
r = await rpc(clerk, "case_add_comment", { p_case: anyCase, p_note: "clerk note", p_public: false });
ok("clerk can add a note", r.status < 300, JSON.stringify(r.body));

// --- editing a person's role; last-admin protection
r = await admin(sup, { action: "update_member", user_id: clerkId, role: "viewer" });
ok("supervisor moves clerk to Sarpanch (view only)", r.ok === true, JSON.stringify(r));
r = await admin(sup, { action: "delete_role", role_id: clerkRole.id });
ok("unused custom role can now be deleted", r.ok === true, JSON.stringify(r));
r = await admin(plat, { action: "update_member", tenant_id: tid, user_id: adminRow.user_id, role: "supervisor" });
ok("last panchayat admin cannot be demoted", r.error === "last_admin", JSON.stringify(r));
r = await admin(plat, { action: "update_member", tenant_id: tid, user_id: adminRow.user_id, active: false });
ok("last panchayat admin cannot be switched off", r.error === "last_admin", JSON.stringify(r));
r = await admin(plat, { action: "reset_password", tenant_id: tid, user_id: supRow.user_id });
ok("platform admin cannot reset a supervisor's password", r.error === "platform_can_reset_admins_only", JSON.stringify(r));
r = await admin(plat, { action: "reset_password", tenant_id: tid, user_id: adminRow.user_id });
ok("platform admin can recover a panchayat admin", r.ok === true, JSON.stringify(r));
r = await rest(plat, "cases?select=id&limit=1");
ok("platform admin still sees no case contents", Array.isArray(r) && r.length === 0, JSON.stringify(r).slice(0, 100));

console.log(`\n${pass} passed, ${fail} failed`);
console.log(`Cleanup: tenant ${tid} has append-only history, so remove it with the purge steps in docs/RUNBOOK.md (test tenants only).`);
process.exit(fail ? 1 : 0);
