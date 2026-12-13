import { FormEvent, useEffect, useState } from "react";
import { adminApi, RoleDef, sb } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { useT } from "../lib/i18n";
import { Modal, Secret, useToast, errText } from "../components/ui";
import { UserPlus, Pencil } from "lucide-react";

export const needsDept = (r?: RoleDef) => !!r && (r.case_scope === "department" || r.permissions.includes("receives_cases"));

/** Mirrors the server rule: nobody can hand out more than they hold. The server enforces it too. */
export function useGrantable() {
  const { me } = useAuth();
  const mine = me?.member;
  const CASE = { assigned: 1, department: 2, all: 3 } as Record<string, number>;
  return (r?: RoleDef) => {
    if (!r || !mine) return false;
    if (!r.permissions.every((p) => p === "receives_cases" || mine.perms.includes(p))) return false;
    if ((CASE[r.case_scope] ?? 0) > (CASE[mine.case_scope] ?? 0)) return false;
    if (r.permissions.includes("case.status") && r.status_scope === "any" && mine.status_scope === "own") return false;
    return true;
  };
}

export function Team() {
  const { t, lang } = useT(); const { refs, reloadRefs, me } = useAuth(); const toast = useToast(); const grantable = useGrantable();
  const [adding, setAdding] = useState(false); const [editing, setEditing] = useState<string | null>(null);
  const [secret, setSecret] = useState<{ email: string; pw: string } | null>(null);
  const [linkInfo, setLinkInfo] = useState<{ email: string; link: string } | null>(null); const [sentTo, setSentTo] = useState("");
  const [busy, setBusy] = useState("");
  const dn = (id?: string | null) => { const d = refs.depts.find((x) => x.id === id); return d ? (lang === "hi" ? d.name_hi : d.name_en) : "—"; };
  const roleOf = (id: string) => refs.roles.find((r) => r.id === id);
  const rn = (r?: RoleDef) => (r ? (lang === "hi" ? r.name_hi : r.name_en) : "—");

  async function act(label: string, fn: () => Promise<any>) {
    setBusy(label);
    try { const r = await fn(); await reloadRefs(); return r; } catch (e) { toast(`${t("failed")} ${errText(e)}`, "err"); } finally { setBusy(""); }
  }
  return (
    <>
      <div className="page-head"><h1>{t("nav_team")}</h1><button className="btn" onClick={() => setAdding(true)}><UserPlus size={20} />{t("t_add")}</button></div>
      <div className="scroll-x"><table className="tbl team-tbl">
        <thead><tr><th>{t("t_name")}</th><th>{t("t_role")}</th><th>{t("department")}</th><th></th></tr></thead>
        <tbody>{refs.people.map((p) => {
          const r = roleOf(p.role_id); const self = p.user_id === me?.user_id; const locked = !grantable(r);
          return (
            <tr key={p.user_id} style={p.active ? undefined : { opacity: 0.55 }}>
              <td><strong>{p.full_name}</strong>{self && <> <span className="tag">{t("t_you")}</span></>}{p.invite_pending && <> <span className="tag">{t("inv_pending")}</span></>}{!p.active && <> <span className="tag">{t("t_off")}</span></>}</td>
              <td>{rn(r)}</td><td>{needsDept(r) ? dn(p.department_id) : "—"}</td>
              <td className="act">
                {!self && locked && <span className="hint" title={t("t_locked")}>{t("t_locked")}</span>}
                {!self && !locked && <>
                  <button className="btn ghost sm" disabled={!!busy} onClick={() => setEditing(p.user_id)}><Pencil size={16} />{t("t_edit")}</button>{" "}
                  {p.invite_pending && <><button className="btn ghost sm" disabled={!!busy} onClick={async () => { const x = await act("rs" + p.user_id, () => adminApi("resend_invite", { user_id: p.user_id })); if (x) setSentTo(p.full_name); }}>{t("inv_resend")}</button>{" "}
                  <button className="btn ghost sm" disabled={!!busy} onClick={async () => { const x = await act("rl" + p.user_id, () => adminApi("resend_invite", { user_id: p.user_id, invite_mode: "link" })); if (x?.invite_link) setLinkInfo({ email: p.full_name, link: x.invite_link }); }}>{t("inv_resend_link")}</button>{" "}</>}
                  <button className="btn ghost sm" disabled={!!busy} onClick={async () => { const x = await act("pw" + p.user_id, () => adminApi("reset_password", { user_id: p.user_id })); if (x) setSecret({ email: p.full_name, pw: x.temp_password }); }}>{t("reset_pw")}</button>{" "}
                  <button className="btn ghost sm" disabled={!!busy} onClick={() => act("tg" + p.user_id, () => adminApi("update_member", { user_id: p.user_id, active: !p.active }))}>{p.active ? t("switch_off") : t("switch_on")}</button>
                </>}
              </td>
            </tr>);
        })}
        </tbody>
      </table></div>
      {adding && <AddMember onClose={() => setAdding(false)} onDone={async (r) => { setAdding(false); await reloadRefs(); if (r.temp_password) setSecret({ email: r.email, pw: r.temp_password }); else if (r.invite_link) setLinkInfo({ email: r.email, link: r.invite_link }); else setSentTo(r.email); }} />}
      {editing && <EditMember id={editing} onClose={() => setEditing(null)} onDone={async () => { setEditing(null); await reloadRefs(); toast(t("saved")); }} />}
      {sentTo && (<Modal title={t("inv_sent_title")} onClose={() => setSentTo("")}>
        <p>{t("inv_sent").replace("{e}", sentTo)}</p>
        <div className="act-row"><button className="btn" onClick={() => setSentTo("")}>{t("done")}</button></div>
      </Modal>)}
      {linkInfo && (<Modal title={t("inv_link_title")} onClose={() => setLinkInfo(null)}>
        <p><strong>{linkInfo.email}</strong></p>
        <Secret label={t("inv_link_title")} value={linkInfo.link} help={t("inv_link_share")} />
        <div className="act-row"><button className="btn" onClick={() => setLinkInfo(null)}>{t("done")}</button></div>
      </Modal>)}
      {secret && (<Modal title={t("temp_pw")} onClose={() => setSecret(null)}>
        <p><strong>{secret.email}</strong></p>
        <Secret label={t("temp_pw")} value={secret.pw} help={t("temp_pw_help")} />
        <div className="act-row"><button className="btn" onClick={() => setSecret(null)}>{t("done")}</button></div>
      </Modal>)}
    </>
  );
}

function RoleSelect({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const { t, lang } = useT(); const { refs } = useAuth(); const grantable = useGrantable();
  const list = refs.roles.filter((r) => grantable(r) || r.id === value);
  return (
    <label className="f"><span>{t("t_role")}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} required>
        <option value="">—</option>
        {list.map((r) => <option key={r.id} value={r.id} disabled={!grantable(r)}>{lang === "hi" ? r.name_hi : r.name_en}</option>)}
      </select>
    </label>
  );
}

function DeptSelect({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const { t, lang } = useT(); const { refs } = useAuth();
  return (
    <label className="f"><span>{t("department")}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} required><option value="">{t("choose_dept")}</option>{refs.depts.map((d) => <option key={d.id} value={d.id}>{lang === "hi" ? d.name_hi : d.name_en}</option>)}</select>
    </label>
  );
}

function AddMember({ onClose, onDone }: { onClose: () => void; onDone: (r: { email: string; temp_password?: string; invite_link?: string }) => void }) {
  const { t } = useT(); const { refs } = useAuth(); const grantable = useGrantable();
  const firstOk = refs.roles.find((r) => r.key === "officer" && grantable(r)) ?? refs.roles.find(grantable);
  const [f, setF] = useState({ full_name: "", email: "", phone: "", role_id: firstOk?.id ?? "", department_id: "" });
  const [mode, setMode] = useState<"email" | "link" | "pw">("email");
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const role = refs.roles.find((r) => r.id === f.role_id);
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(""); setBusy(true);
    try { const r = await adminApi("create_member", { ...f, department_id: needsDept(role) ? f.department_id : "", ...(mode === "pw" ? {} : { invite_mode: mode }) }); onDone(r); } catch (x) { const m = errText(x); setErr(/could not be sent|नहीं जा सका/.test(m) ? t("inv_failed") : m); setBusy(false); }
  }
  return (
    <Modal title={t("t_add")} onClose={onClose}>
      <form onSubmit={submit}>
        <label className="f"><span>{t("t_name")}</span><input type="text" value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} required autoFocus /></label>
        <label className="f"><span>{t("email")}</span><input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></label>
        <label className="f"><span>{t("phone")}</span><input type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
        <RoleSelect value={f.role_id} onChange={(id) => setF({ ...f, role_id: id })} />
        {needsDept(role) && <DeptSelect value={f.department_id} onChange={(id) => setF({ ...f, department_id: id })} />}
        <fieldset className="f" style={{ border: 0, padding: 0, margin: "0 0 1rem" }}>
          <legend style={{ fontWeight: 600, marginBottom: ".4rem" }}>{t("inv_how")}</legend>
          {([["email", "inv_email"], ["link", "inv_link"], ["pw", "inv_pw"]] as const).map(([k, lbl]) => (
            <label key={k} style={{ display: "flex", gap: ".6rem", alignItems: "center", padding: ".35rem 0", cursor: "pointer" }}>
              <input type="radio" name="inv" checked={mode === k} onChange={() => setMode(k)} style={{ width: 20, height: 20 }} />{t(lbl)}
            </label>))}
          <p className="hint" style={{ margin: ".3rem 0 0" }}>{mode === "email" ? t("inv_email_help") : mode === "link" ? t("inv_link_help") : t("temp_pw_help")}</p>
        </fieldset>
        {err && <div className="errbox" role="alert" style={{ marginBottom: "1rem" }}>{err}</div>}
        <div className="act-row"><button className="btn" disabled={busy || !f.role_id}>{t("t_add")}</button><button type="button" className="btn ghost" onClick={onClose}>{t("cancel")}</button></div>
      </form>
    </Modal>
  );
}

function EditMember({ id, onClose, onDone }: { id: string; onClose: () => void; onDone: () => void }) {
  const { t } = useT(); const { refs } = useAuth();
  const p = refs.people.find((x) => x.user_id === id)!;
  const [f, setF] = useState({ full_name: p.full_name, phone: p.phone ?? "", role_id: p.role_id, department_id: p.department_id ?? "" });
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false); const [open, setOpen] = useState(0);
  const role = refs.roles.find((r) => r.id === f.role_id);
  const roleChanged = f.role_id !== p.role_id;
  useEffect(() => {
    sb.from("cases").select("id", { count: "exact", head: true }).eq("assignee_id", id).in("status", ["new", "assigned", "in_progress"]).then(({ count }) => setOpen(count ?? 0));
  }, [id]);
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(""); setBusy(true);
    try { await adminApi("update_member", { user_id: id, full_name: f.full_name, phone: f.phone, role_id: f.role_id, department_id: needsDept(role) ? f.department_id : "" }); onDone(); } catch (x) { setErr(errText(x)); setBusy(false); }
  }
  return (
    <Modal title={t("t_edit_title")} onClose={onClose}>
      <form onSubmit={submit}>
        <label className="f"><span>{t("t_name")}</span><input type="text" value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} required /></label>
        <label className="f"><span>{t("phone")}</span><input type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
        <RoleSelect value={f.role_id} onChange={(rid) => setF({ ...f, role_id: rid })} />
        {needsDept(role) && <DeptSelect value={f.department_id} onChange={(d) => setF({ ...f, department_id: d })} />}
        {roleChanged && open > 0 && <div className="note-warn" role="status">{t("t_open_warn").replace("{n}", String(open))}</div>}
        {err && <div className="errbox" role="alert" style={{ marginBottom: "1rem" }}>{err}</div>}
        <div className="act-row"><button className="btn" disabled={busy}>{t("save")}</button><button type="button" className="btn ghost" onClick={onClose}>{t("cancel")}</button></div>
      </form>
    </Modal>
  );
}
