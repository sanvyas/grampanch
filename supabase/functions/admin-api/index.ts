import { createClient } from "jsr:@supabase/supabase-js@2";

const url = Deno.env.get("SUPABASE_URL")!;
const svc = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const H = { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, x-client-info, apikey, content-type", "access-control-allow-methods": "POST, OPTIONS" };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: H });
class Fail extends Error { status: number; constructor(m: string, s = 400) { super(m); this.status = s; } }

const tempPassword = () => { const a = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789"; return Array.from(crypto.getRandomValues(new Uint8Array(10)), (x) => a[x % a.length]).join(""); };
async function sha256Hex(s: string) { const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)); return Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join(""); }
const b64url = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const s = (v: unknown, max = 200) => { const t = String(v ?? "").trim(); return t ? t.slice(0, max) : ""; };
const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

async function audit(tenant_id: string | null, actor: { uid: string; email?: string } | null, action: string, target: string | null, meta: Record<string, unknown> = {}) {
  await svc.from("audit_log").insert({ tenant_id, actor_id: actor?.uid ?? null, actor_label: actor?.email ?? "system", action, target, meta });
}

async function whoami(req: Request) {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  const { data, error } = await svc.auth.getUser(token);
  if (error || !data.user) return null;
  const uid = data.user.id;
  const { data: pa } = await svc.from("platform_admins").select("user_id").eq("user_id", uid).maybeSingle();
  const { data: m } = await svc.from("members").select("*, role_row:roles(*)").eq("user_id", uid).maybeSingle();
  return { uid, email: data.user.email ?? undefined, isPlatform: !!pa, member: m as null | Member };
}

type RoleRow = { id: string; tenant_id: string; key: string | null; name_en: string; name_hi: string; is_preset: boolean; legacy_key: string; case_scope: string; status_scope: string; permissions: string[] };
type Member = { user_id: string; tenant_id: string; role: string; role_id: string; department_id: string | null; full_name: string; active: boolean; role_row?: RoleRow };
type Me = { uid: string; email?: string; isPlatform: boolean; member: Member | null };
const PERMS = ["case.create", "case.comment", "case.status", "case.reopen_close", "case.assign", "case.phone", "assignable", "receives_cases", "dashboard.view", "team.manage", "roles.manage", "settings.manage"];
const CASE_RANK: Record<string, number> = { assigned: 1, department: 2, all: 3 };
const STATUS_RANK: Record<string, number> = { own: 1, any: 2 };

const can = (me: Me, perm: string) => me.isPlatform || (!!me.member?.active && !!me.member.role_row?.permissions.includes(perm));
const needsDept = (r: RoleRow) => r.case_scope === "department" || r.permissions.includes("receives_cases");

async function getRole(tenant_id: string, p: { role_id?: string; role?: string }): Promise<RoleRow> {
  const q = svc.from("roles").select("*").eq("tenant_id", tenant_id);
  const { data } = p.role_id ? await q.eq("id", p.role_id).maybeSingle() : await q.eq("key", p.role ?? "").maybeSingle();
  if (!data) throw new Fail("invalid_role");
  return data as RoleRow;
}

// Nobody can hand out more than they hold. Platform admins are exempt (support work, always audited).
function assertGrantable(me: Me, r: RoleRow) {
  if (me.isPlatform) return;
  const mine = me.member?.role_row; if (!mine) throw new Fail("forbidden", 403);
  // receives_cases only says "route new cases to this person". It gives no authority, so it is not limited.
  const tooMuch = !r.permissions.every((p) => p === "receives_cases" || mine.permissions.includes(p))
    || (CASE_RANK[r.case_scope] ?? 0) > (CASE_RANK[mine.case_scope] ?? 0)
    || (r.permissions.includes("case.status") && (STATUS_RANK[r.status_scope] ?? 0) > (STATUS_RANK[mine.status_scope] ?? 0));
  if (tooMuch) throw new Fail("role_too_powerful", 403);
}

async function checkDepartment(tenant_id: string, department_id: string | null) {
  if (!department_id) return;
  const { data: d } = await svc.from("departments").select("id").eq("id", department_id).eq("tenant_id", tenant_id).maybeSingle();
  if (!d) throw new Fail("department_not_found");
}

// The shared-password demo logins sit on a public link. Keep visitors from locking those accounts out or re-roling them.
async function assertNotDemoSeed(me: Me, tenant_id: string, uid: string) {
  if (me.isPlatform) return;
  const { data: t } = await svc.from("tenants").select("is_demo").eq("id", tenant_id).maybeSingle();
  if (!t?.is_demo) return;
  const { data: u } = await svc.auth.admin.getUserById(uid);
  if (u?.user?.email?.endsWith(".demo")) throw new Fail("demo_account_locked", 403);
}

// How many other active people can still change settings. Never let this reach zero.
async function otherAdmins(tenant_id: string, excludeUser?: string, excludeRole?: string) {
  const { data: rs } = await svc.from("roles").select("id").eq("tenant_id", tenant_id).contains("permissions", ["settings.manage"]);
  const ids = (rs ?? []).map((r) => r.id); if (!ids.length) return 0;
  let q = svc.from("members").select("user_id", { count: "exact", head: true }).eq("tenant_id", tenant_id).eq("active", true).in("role_id", ids);
  if (excludeUser) q = q.neq("user_id", excludeUser);
  if (excludeRole) q = q.neq("role_id", excludeRole);
  const { count } = await q; return count ?? 0;
}

function cleanPerms(input: unknown): string[] {
  const list = Array.isArray(input) ? input.map(String) : [];
  if (list.some((p) => !PERMS.includes(p))) throw new Fail("invalid_permission");
  const set = new Set(list);
  if (set.has("receives_cases")) set.add("assignable");
  return [...set];
}

async function newKey(tenant_id: string, label = "Voice agent") {
  const raw = "sd_live_" + b64url(crypto.getRandomValues(new Uint8Array(24)));
  const { error } = await svc.from("api_keys").insert({ tenant_id, label, prefix: raw.slice(0, 14), key_hash: await sha256Hex(raw) });
  if (error) throw new Fail(error.message, 500);
  return raw;
}

async function makeUser(email: string, full_name: string, password: string) {
  const { data, error } = await svc.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name } });
  if (error || !data.user) throw new Fail(error?.message?.includes("already") ? "email_exists" : (error?.message ?? "user_create_failed"), 400);
  return data.user.id;
}

const APP_URL = Deno.env.get("APP_URL") ?? "https://samadhan-desk.netlify.app";
// A share-link points at our own app, which redeems the one-time token itself. It works whatever Site URL the auth settings hold,
// and a chat app or mail scanner that merely previews the link cannot use it up (only a browser running the app can).
const appLink = (hashed: string) => `${APP_URL}/?invite_token=${encodeURIComponent(hashed)}&type=invite`;
/** Invites someone. mode "email": Supabase mails a one-time link. mode "link": no email is sent; the admin gets the link to pass on (WhatsApp, SMS).
 *  Either way, opening the link proves they hold that address or phone, signs them in once, and the app asks them to choose a password. */
async function inviteUser(email: string, full_name: string, mode: "email" | "link", out: { link?: string }) {
  if (mode === "link") {
    const { data, error } = await svc.auth.admin.generateLink({ type: "invite", email, options: { redirectTo: APP_URL, data: { full_name } } });
    if (error || !data.user) throw new Fail(/already|registered|exists/i.test(error?.message ?? "") ? "email_exists" : "invite_link_failed", 400);
    out.link = appLink(data.properties.hashed_token); return data.user.id;
  }
  const { data, error } = await svc.auth.admin.inviteUserByEmail(email, { redirectTo: APP_URL, data: { full_name } });
  if (error || !data.user) throw new Fail(/already|registered|exists/i.test(error?.message ?? "") ? "email_exists" : "invite_email_failed", 400);
  return data.user.id;
}

async function addMember(tenant_id: string, p: { email: string; full_name: string; role?: string; role_id?: string; department_id?: string | null; phone?: string }, password: string, mustChange: boolean, check?: (r: RoleRow) => void, invite: false | "email" | "link" = false, out: { link?: string } = {}) {
  if (!validEmail(p.email)) throw new Fail("invalid_email");
  if (!p.full_name) throw new Fail("name_required");
  const role = await getRole(tenant_id, p);
  check?.(role);
  const dep = needsDept(role) ? (p.department_id || null) : null;
  if (needsDept(role) && !dep) throw new Fail("department_required");
  await checkDepartment(tenant_id, dep);
  const uid = invite ? await inviteUser(p.email, p.full_name, invite, out) : await makeUser(p.email, p.full_name, password);
  const { error } = await svc.from("members").insert({ user_id: uid, tenant_id, role: role.legacy_key, role_id: role.id, department_id: dep, full_name: p.full_name, phone: p.phone || null, must_change_password: mustChange || !!invite, invite_pending: !!invite, invited_at: invite ? new Date().toISOString() : null });
  if (error) { await svc.auth.admin.deleteUser(uid); throw new Fail(error.message, 500); }
  return uid;
}

async function timed(name: string, fn: () => Promise<{ status: "ok" | "warn" | "fail"; detail?: string }>) {
  const t = Date.now();
  try { const r = await fn(); return { check_name: name, status: r.status, latency_ms: Date.now() - t, detail: r.detail ?? null }; }
  catch (e) { return { check_name: name, status: "fail" as const, latency_ms: Date.now() - t, detail: String((e as Error).message ?? e).slice(0, 200) }; }
}

async function runHealth() {
  const checks = await Promise.all([
    timed("database", async () => { const { error } = await svc.from("tenants").select("id", { count: "exact", head: true }); return error ? { status: "fail", detail: error.message } : { status: "ok" }; }),
    timed("auth", async () => { const { error } = await svc.auth.admin.listUsers({ page: 1, perPage: 1 }); return error ? { status: "fail", detail: error.message } : { status: "ok" }; }),
    timed("storage", async () => { const { error } = await svc.storage.from("proofs").list("", { limit: 1 }); return error ? { status: "fail", detail: error.message } : { status: "ok" }; }),
    timed("agent_api", async () => { const r = await fetch(`${url}/functions/v1/agent-api/health`); return r.ok ? { status: "ok" } : { status: "fail", detail: `HTTP ${r.status}` }; }),
    timed("scheduler", async () => {
      const { data } = await svc.from("job_runs").select("last_run_at").eq("job", "escalations").maybeSingle();
      if (!data) return { status: "warn", detail: "Escalation job has not run yet" };
      const mins = (Date.now() - new Date(data.last_run_at).getTime()) / 60000;
      return mins < 30 ? { status: "ok", detail: `Last run ${Math.round(mins)} min ago` } : mins < 120 ? { status: "warn", detail: `Last run ${Math.round(mins)} min ago` } : { status: "fail", detail: `Last run ${Math.round(mins / 60)} h ago` };
    }),
    timed("unassigned_backlog", async () => {
      const { count } = await svc.from("cases").select("id", { count: "exact", head: true }).eq("status", "new").lt("created_at", new Date(Date.now() - 86400000).toISOString());
      const n = count ?? 0; return n === 0 ? { status: "ok", detail: "No case waiting over 24 hours" } : { status: "warn", detail: `${n} case(s) unassigned for over 24 hours` };
    }),
  ]);
  await svc.from("health_checks").insert(checks);
  return checks;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: H });
  try {
    if (req.method !== "POST") throw new Fail("method_not_allowed", 405);
    const body = await req.json().catch(() => { throw new Fail("invalid_json"); });
    const action = s(body.action, 40);

    if (action === "bootstrap") {
      const { count } = await svc.from("platform_admins").select("user_id", { count: "exact", head: true });
      if ((count ?? 0) > 0) throw new Fail("already_initialised", 403);
      const email = s(body.email).toLowerCase(); if (!validEmail(email)) throw new Fail("invalid_email");
      const pw = tempPassword(); const uid = await makeUser(email, s(body.full_name) || "Platform admin", pw);
      await svc.from("platform_admins").insert({ user_id: uid, full_name: s(body.full_name) || "Platform admin" });
      await audit(null, { uid, email }, "platform_bootstrapped", email);
      return json({ ok: true, email, temp_password: pw });
    }

    const me = await whoami(req);
    if (!me) throw new Fail("unauthorized", 401);
    const tenantOf = (perm: string): string => { if (me.isPlatform) return s(body.tenant_id, 60); if (me.member?.active && can(me, perm)) return me.member.tenant_id; throw new Fail("forbidden", 403); };
    const needPlatform = () => { if (!me.isPlatform) throw new Fail("forbidden", 403); };

    switch (action) {
      case "create_platform_admin": {
        needPlatform();
        const email = s(body.email).toLowerCase(); if (!validEmail(email)) throw new Fail("invalid_email");
        const pw = tempPassword(); const uid = await makeUser(email, s(body.full_name) || "Platform admin", pw);
        await svc.from("platform_admins").insert({ user_id: uid, full_name: s(body.full_name) || "Platform admin" });
        await audit(null, me, "platform_admin_created", email);
        return json({ ok: true, email, temp_password: pw });
      }

      case "provision_tenant": {
        needPlatform();
        const slug = s(body.slug, 40).toLowerCase();
        const name = s(body.name, 120); const email = s(body.admin_email).toLowerCase();
        if (!/^[a-z0-9-]{3,40}$/.test(slug)) throw new Fail("invalid_slug");
        if (!name) throw new Fail("name_required");
        if (!validEmail(email)) throw new Fail("invalid_email");
        const { data: t, error: te } = await svc.from("tenants").insert({
          slug, name, name_hi: s(body.name_hi, 120) || null, state: s(body.state, 60) || null, district: s(body.district, 60) || null, block: s(body.block, 60) || null,
          is_demo: body.demo === true,
          settings: { agent_name: s(body.agent_name, 40) || "सहायक", default_language: "hi", office_hours: s(body.office_hours, 120) || "", helpline: "", panchayat_phone: "" },
        }).select().single();
        if (te || !t) throw new Fail(te?.code === "23505" ? "slug_taken" : (te?.message ?? "create_failed"), 400);
        try {
          const { error: se } = await svc.rpc("svc_seed_defaults", { p_tenant: t.id }); if (se) throw new Fail(se.message, 500);
          const apiKey = await newKey(t.id);
          const pw = tempPassword();
          await addMember(t.id, { email, full_name: s(body.admin_name, 100) || "Panchayat admin", role: "tenant_admin" }, pw, true);
          const out: Record<string, unknown> = { ok: true, tenant: { id: t.id, slug, name }, admin: { email, temp_password: pw }, api_key: apiKey };
          if (body.demo === true && body.with_demo_data !== false) {
            const demoPw = "Samadhan@2026";
            const { data: deps } = await svc.from("departments").select("id,code").eq("tenant_id", t.id);
            const d = (c: string) => deps?.find((x) => x.code === c)?.id;
            const people = [
              { e: "gvo", n: "रमेश मेघवाल (ग्राम विकास अधिकारी)", r: "supervisor" },
              { e: "sarpanch", n: "श्रीमती कमला देवी (सरपंच)", r: "viewer" },
              { e: "electrician", n: "भगवती लाल (बिजली मिस्त्री)", r: "officer", dep: d("electricity") },
              { e: "water", n: "कालू राम (जल सहायक)", r: "officer", dep: d("water") },
              { e: "roads", n: "मनोहर गरासिया (सड़क और नाली)", r: "officer", dep: d("roads") },
              { e: "sanitation", n: "सोहन भील (सफाई प्रभारी)", r: "officer", dep: d("sanitation") },
              { e: "welfare", n: "पुष्पा देवी (कल्याण सहायक)", r: "officer", dep: d("welfare") },
              { e: "rozgar", n: "गोपाल डामोर (रोज़गार सहायक)", r: "officer", dep: d("rozgar") },
              { e: "health", n: "सुनीता कटारा (स्वास्थ्य और शिक्षा)", r: "officer", dep: d("health_edu") },
            ];
            const domain = `${slug}.demo`; const created: string[] = [];
            for (const p of people) { await addMember(t.id, { email: `${p.e}@${domain}`, full_name: p.n, role: p.r, department_id: p.dep ?? null }, demoPw, false); created.push(`${p.e}@${domain}`); }
            await svc.from("members").update({ must_change_password: false }).eq("tenant_id", t.id);
            const { data: n, error: de } = await svc.rpc("svc_seed_demo_cases", { p_tenant: t.id }); if (de) throw new Fail(de.message, 500);
            out.demo = { password: demoPw, users: created, cases: n };
          }
          await audit(t.id, me, "tenant_provisioned", name, { slug, demo: body.demo === true });
          return json(out);
        } catch (e) {
          await svc.from("tenants").delete().eq("id", t.id);
          const { data: ms } = await svc.auth.admin.listUsers({ page: 1, perPage: 200 });
          for (const u of ms?.users ?? []) { if (u.email?.endsWith(`@${slug}.demo`) || u.email === email) { const { data: still } = await svc.from("members").select("user_id").eq("user_id", u.id).maybeSingle(); if (!still) await svc.auth.admin.deleteUser(u.id); } }
          throw e;
        }
      }

      case "create_member": {
        const tenant_id = tenantOf("team.manage"); if (!tenant_id) throw new Fail("tenant_required");
        const email = s(body.email).toLowerCase();
        const invite: false | "email" | "link" = body.invite_mode === "link" ? "link" : body.send_invite === true || body.invite_mode === "email" ? "email" : false;
        const pw = invite ? "" : tempPassword(); const out: { link?: string } = {};
        const uid = await addMember(tenant_id, { email, full_name: s(body.full_name, 100), role: s(body.role, 20) || undefined, role_id: s(body.role_id, 60) || undefined, department_id: s(body.department_id, 60) || null, phone: s(body.phone, 20) }, pw, true, (r) => assertGrantable(me, r), invite, out);
        await audit(tenant_id, me, invite ? "member_invited" : "member_created", email, { role: body.role ?? body.role_id, mode: invite || "password" });
        return json(invite ? { ok: true, user_id: uid, email, invited: true, ...(out.link ? { invite_link: out.link } : {}) } : { ok: true, user_id: uid, email, temp_password: pw });
      }

      case "resend_invite": {
        const tenant_id = tenantOf("team.manage"); const uid = s(body.user_id, 60);
        const { data: m } = await svc.from("members").select("*, role_row:roles(*)").eq("user_id", uid).maybeSingle();
        if (!m || (tenant_id && m.tenant_id !== tenant_id)) throw new Fail("not_found", 404);
        if (!m.invite_pending) throw new Fail("invite_not_pending");
        assertGrantable(me, (m as Member & { role_row: RoleRow }).role_row);
        const { data: u, error: ue } = await svc.auth.admin.getUserById(uid); if (ue || !u.user?.email) throw new Fail("not_found", 404);
        let link: string | undefined;
        if (body.invite_mode === "link") {
          const { data, error } = await svc.auth.admin.generateLink({ type: "invite", email: u.user.email, options: { redirectTo: APP_URL } });
          if (error) throw new Fail("invite_link_failed"); link = appLink(data.properties.hashed_token);
        } else {
          const { error } = await svc.auth.admin.inviteUserByEmail(u.user.email, { redirectTo: APP_URL, data: { full_name: m.full_name } });
          if (error) throw new Fail("invite_email_failed");
        }
        await svc.from("members").update({ invited_at: new Date().toISOString() }).eq("user_id", uid);
        await audit(m.tenant_id, me, "invite_resent", m.full_name, { mode: body.invite_mode === "link" ? "link" : "email" });
        return json({ ok: true, ...(link ? { invite_link: link } : {}) });
      }

      case "update_member": {
        const tenant_id = tenantOf("team.manage"); const uid = s(body.user_id, 60);
        const { data: m } = await svc.from("members").select("*, role_row:roles(*)").eq("user_id", uid).maybeSingle();
        if (!m || (tenant_id && m.tenant_id !== tenant_id)) throw new Fail("not_found", 404);
        const target = m as Member & { role_row: RoleRow };
        assertGrantable(me, target.role_row);
        await assertNotDemoSeed(me, m.tenant_id, uid);
        const wantsRole = body.role !== undefined || body.role_id !== undefined;
        const newRole = wantsRole ? await getRole(m.tenant_id, { role_id: s(body.role_id, 60) || undefined, role: s(body.role, 20) || undefined }) : target.role_row;
        if (wantsRole) assertGrantable(me, newRole);
        if (uid === me.uid && (body.active === false || newRole.id !== target.role_row.id)) throw new Fail("cannot_change_self");
        const losesAdmin = target.role_row.permissions.includes("settings.manage") && target.active && (!newRole.permissions.includes("settings.manage") || body.active === false);
        if (losesAdmin && (await otherAdmins(m.tenant_id, uid)) === 0) throw new Fail("last_admin");
        const patch: Record<string, unknown> = {};
        if (body.full_name !== undefined) patch.full_name = s(body.full_name, 100) || m.full_name;
        if (body.phone !== undefined) patch.phone = s(body.phone, 20) || null;
        if (wantsRole) patch.role_id = newRole.id;
        if (body.department_id !== undefined || wantsRole) {
          const dep = body.department_id !== undefined ? (s(body.department_id, 60) || null) : m.department_id;
          if (needsDept(newRole) && !dep) throw new Fail("department_required");
          await checkDepartment(m.tenant_id, needsDept(newRole) ? dep : null);
          patch.department_id = needsDept(newRole) ? dep : null;
        }
        if (body.active !== undefined) {
          patch.active = body.active === true;
          await svc.auth.admin.updateUserById(uid, { ban_duration: body.active === true ? "none" : "876000h" });
        }
        const { error } = await svc.from("members").update(patch).eq("user_id", uid);
        if (error) throw new Fail(error.message);
        await audit(m.tenant_id, me, "member_updated", m.full_name, { ...patch, from_role: target.role_row.name_en, to_role: newRole.name_en });
        return json({ ok: true });
      }

      case "create_role": case "update_role": {
        const tenant_id = tenantOf("roles.manage"); if (!tenant_id) throw new Fail("tenant_required");
        const nameHi = s(body.name_hi, 60); const nameEn = s(body.name_en, 60) || nameHi;
        if (!nameHi && !nameEn) throw new Fail("name_required");
        const caseScope = s(body.case_scope, 20) || "all"; const statusScope = s(body.status_scope, 10) || "any";
        if (!(caseScope in CASE_RANK)) throw new Fail("invalid_scope");
        if (!(statusScope in STATUS_RANK)) throw new Fail("invalid_scope");
        const permissions = cleanPerms(body.permissions);
        const next = { name_hi: nameHi || nameEn, name_en: nameEn, case_scope: caseScope, status_scope: statusScope, permissions };
        const probe = { ...next, id: "", tenant_id, key: null, is_preset: false, legacy_key: "viewer" } as RoleRow;
        if (action === "create_role") {
          assertGrantable(me, probe);
          const { data: r, error } = await svc.from("roles").insert({ tenant_id, ...next, is_preset: false, legacy_key: "viewer", created_by: me.uid }).select().single();
          if (error) throw new Fail(error.code === "23505" ? "role_name_taken" : error.message);
          await audit(tenant_id, me, "role_created", next.name_en, next);
          return json({ ok: true, role: r });
        }
        const { data: cur } = await svc.from("roles").select("*").eq("id", s(body.role_id, 60)).eq("tenant_id", tenant_id).maybeSingle();
        if (!cur) throw new Fail("not_found", 404);
        if (cur.is_preset) throw new Fail("preset_locked");
        assertGrantable(me, cur as RoleRow); assertGrantable(me, probe);
        if (cur.permissions.includes("settings.manage") && !permissions.includes("settings.manage") && (await otherAdmins(tenant_id, undefined, cur.id)) === 0) throw new Fail("last_admin");
        if (needsDept(probe)) {
          const { count } = await svc.from("members").select("user_id", { count: "exact", head: true }).eq("role_id", cur.id).is("department_id", null);
          if ((count ?? 0) > 0) throw new Fail("members_need_department");
        }
        const { error } = await svc.from("roles").update({ ...next, updated_at: new Date().toISOString() }).eq("id", cur.id);
        if (error) throw new Fail(error.code === "23505" ? "role_name_taken" : error.message);
        await audit(tenant_id, me, "role_updated", cur.name_en, { from: cur.permissions, to: permissions, case_scope: caseScope, status_scope: statusScope });
        return json({ ok: true });
      }

      case "delete_role": {
        const tenant_id = tenantOf("roles.manage"); if (!tenant_id) throw new Fail("tenant_required");
        const { data: cur } = await svc.from("roles").select("*").eq("id", s(body.role_id, 60)).eq("tenant_id", tenant_id).maybeSingle();
        if (!cur) throw new Fail("not_found", 404);
        if (cur.is_preset) throw new Fail("preset_locked");
        assertGrantable(me, cur as RoleRow);
        const { count } = await svc.from("members").select("user_id", { count: "exact", head: true }).eq("role_id", cur.id);
        if ((count ?? 0) > 0) throw new Fail("role_in_use");
        const { error } = await svc.from("roles").delete().eq("id", cur.id); if (error) throw new Fail(error.message);
        await audit(tenant_id, me, "role_deleted", cur.name_en);
        return json({ ok: true });
      }

      case "reset_password": {
        const tenant_id = tenantOf("team.manage"); const uid = s(body.user_id, 60);
        const { data: m } = await svc.from("members").select("*, role_row:roles(*)").eq("user_id", uid).maybeSingle();
        if (!m || (tenant_id && m.tenant_id !== tenant_id)) throw new Fail("not_found", 404);
        const targetRole = (m as Member & { role_row: RoleRow }).role_row;
        assertGrantable(me, targetRole);
        await assertNotDemoSeed(me, m.tenant_id, uid);
        // Platform staff may only recover a panchayat admin account, never read their way into other staff accounts.
        if (me.isPlatform && !targetRole.permissions.includes("settings.manage")) throw new Fail("platform_can_reset_admins_only", 403);
        const pw = tempPassword();
        const { error } = await svc.auth.admin.updateUserById(uid, { password: pw }); if (error) throw new Fail(error.message);
        await svc.from("members").update({ must_change_password: true, invite_pending: false }).eq("user_id", uid);
        await audit(m.tenant_id, me, "password_reset", m.full_name);
        return json({ ok: true, temp_password: pw });
      }

      case "rotate_api_key": {
        const tenant_id = tenantOf("settings.manage"); if (!tenant_id) throw new Fail("tenant_required");
        await svc.from("api_keys").update({ revoked_at: new Date().toISOString() }).eq("tenant_id", tenant_id).is("revoked_at", null);
        const key = await newKey(tenant_id);
        await audit(tenant_id, me, "api_key_rotated", null);
        return json({ ok: true, api_key: key });
      }

      case "health_run": { needPlatform(); return json({ ok: true, checks: await runHealth() }); }

      default: throw new Fail("unknown_action", 404);
    }
  } catch (e) {
    if (e instanceof Fail) return json({ ok: false, error: e.message }, e.status);
    console.error(e);
    return json({ ok: false, error: "server_error" }, 500);
  }
});
