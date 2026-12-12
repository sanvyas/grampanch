import { FormEvent, useState } from "react";
import { adminApi, Role } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { useT } from "../lib/i18n";
import { Modal, Secret, useToast, errText } from "../components/ui";
import { UserPlus } from "lucide-react";

export function Team() {
  const { t, lang } = useT(); const { refs, reloadRefs, me } = useAuth(); const toast = useToast();
  const [adding, setAdding] = useState(false); const [secret, setSecret] = useState<{ email: string; pw: string } | null>(null);
  const [busy, setBusy] = useState("");
  const dn = (id?: string | null) => { const d = refs.depts.find((x) => x.id === id); return d ? (lang === "hi" ? d.name_hi : d.name_en) : "—"; };

  async function act(label: string, fn: () => Promise<any>) {
    setBusy(label);
    try { const r = await fn(); await reloadRefs(); return r; } catch (e) { toast(`${t("failed")} ${errText(e)}`, "err"); } finally { setBusy(""); }
  }
  return (
    <>
      <div className="page-head"><h1>{t("nav_team")}</h1><button className="btn" onClick={() => setAdding(true)}><UserPlus size={20} />{t("t_add")}</button></div>
      <div className="scroll-x"><table className="tbl">
        <thead><tr><th>{t("t_name")}</th><th>{t("t_role")}</th><th>{t("department")}</th><th></th></tr></thead>
        <tbody>{refs.people.map((p) => (
          <tr key={p.user_id} style={p.active ? undefined : { opacity: 0.55 }}>
            <td><strong>{p.full_name}</strong>{!p.active && <> <span className="tag">{t("t_off")}</span></>}</td>
            <td>{t(`r_short_${p.role}`)}</td><td>{p.role === "officer" ? dn(p.department_id) : "—"}</td>
            <td className="act">
              {p.user_id !== me?.user_id && <>
                <button className="btn ghost sm" disabled={!!busy} onClick={async () => { const r = await act("pw" + p.user_id, () => adminApi("reset_password", { user_id: p.user_id })); if (r) setSecret({ email: p.full_name, pw: r.temp_password }); }}>{t("reset_pw")}</button>{" "}
                <button className="btn ghost sm" disabled={!!busy} onClick={() => act("tg" + p.user_id, () => adminApi("update_member", { user_id: p.user_id, active: !p.active }))}>{p.active ? t("switch_off") : t("switch_on")}</button>
              </>}
            </td>
          </tr>))}
        </tbody>
      </table></div>
      {adding && <AddMember onClose={() => setAdding(false)} onDone={async (email, pw) => { setAdding(false); await reloadRefs(); setSecret({ email, pw }); }} />}
      {secret && (<Modal title={t("temp_pw")} onClose={() => setSecret(null)}>
        <p><strong>{secret.email}</strong></p>
        <Secret label={t("temp_pw")} value={secret.pw} help={t("temp_pw_help")} />
        <div className="act-row"><button className="btn" onClick={() => setSecret(null)}>{t("done")}</button></div>
      </Modal>)}
    </>
  );
}

function AddMember({ onClose, onDone }: { onClose: () => void; onDone: (email: string, pw: string) => void }) {
  const { t, lang } = useT(); const { refs } = useAuth();
  const [f, setF] = useState({ full_name: "", email: "", phone: "", role: "officer" as Role, department_id: "" });
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(""); setBusy(true);
    try { const r = await adminApi("create_member", f); onDone(r.email, r.temp_password); } catch (x) { setErr(errText(x)); setBusy(false); }
  }
  return (
    <Modal title={t("t_add")} onClose={onClose}>
      <form onSubmit={submit}>
        <label className="f"><span>{t("t_name")}</span><input type="text" value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} required autoFocus /></label>
        <label className="f"><span>{t("email")}</span><input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></label>
        <label className="f"><span>{t("phone")}</span><input type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
        <label className="f"><span>{t("t_role")}</span><select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>{(["officer", "supervisor", "viewer", "tenant_admin"] as Role[]).map((r) => <option key={r} value={r}>{t(`r_${r}`)}</option>)}</select></label>
        {f.role === "officer" && <label className="f"><span>{t("department")}</span><select value={f.department_id} onChange={(e) => setF({ ...f, department_id: e.target.value })} required><option value="">{t("choose_dept")}</option>{refs.depts.map((d) => <option key={d.id} value={d.id}>{lang === "hi" ? d.name_hi : d.name_en}</option>)}</select></label>}
        {err && <div className="errbox" role="alert" style={{ marginBottom: "1rem" }}>{err}</div>}
        <div className="act-row"><button className="btn" disabled={busy}>{t("t_add")}</button><button type="button" className="btn ghost" onClick={onClose}>{t("cancel")}</button></div>
      </form>
    </Modal>
  );
}
