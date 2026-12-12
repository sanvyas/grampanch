import { useState } from "react";
import { adminApi, CaseScope, RoleDef, StatusScope } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { useT } from "../lib/i18n";
import { Modal, useToast, errText } from "../components/ui";
import { Plus, Copy, Pencil, Trash2, Lock } from "lucide-react";

// Order shown on screen. "assignable" is implied by receives_cases, so it is not shown separately.
const CASE_PERMS = ["case.create", "case.comment", "case.status", "case.reopen_close", "case.assign", "case.phone"];
const OTHER_PERMS = ["receives_cases", "dashboard.view", "team.manage", "roles.manage", "settings.manage"];
const pk = (p: string) => "pm_" + p.replace(".", "_");

export function Roles() {
  const { t, lang } = useT(); const { refs, reloadRefs } = useAuth(); const toast = useToast();
  const [editor, setEditor] = useState<null | { base?: RoleDef; mode: "new" | "edit" | "copy" }>(null);
  const count = (id: string) => refs.people.filter((p) => p.role_id === id).length;
  const order = ["tenant_admin", "supervisor", "officer", "viewer"];
  const ordered = [...refs.roles].sort((a, b) => (a.key ? order.indexOf(a.key) : 99) - (b.key ? order.indexOf(b.key) : 99));
  const nm = (r: RoleDef) => (lang === "hi" ? r.name_hi : r.name_en);

  async function del(r: RoleDef) {
    if (!confirm(`${t("rl_confirm_del")} ${nm(r)}`)) return;
    try { await adminApi("delete_role", { role_id: r.id }); await reloadRefs(); toast(t("saved")); } catch (e) { toast(`${t("failed")} ${errText(e)}`, "err"); }
  }
  return (
    <>
      <div className="page-head"><h1>{t("rl_title")}</h1><button className="btn" onClick={() => setEditor({ mode: "new" })}><Plus size={20} />{t("rl_new")}</button></div>
      <p className="hint" style={{ marginTop: 0 }}>{t("rl_help")}</p>
      <div className="role-grid">
        {ordered.map((r) => (
          <section className="panel role-card" key={r.id}>
            <h2>{nm(r)} {r.is_preset && <span className="tag"><Lock size={12} /> {t("rl_preset")}</span>}</h2>
            <p className="hint">{summary(r, t)}</p>
            <p className="hint">{t("rl_people")}: <strong>{count(r.id)}</strong></p>
            <div className="act-row">
              <button className="btn ghost sm" onClick={() => setEditor({ mode: "copy", base: r })}><Copy size={16} />{t("rl_copy")}</button>
              {!r.is_preset && <button className="btn ghost sm" onClick={() => setEditor({ mode: "edit", base: r })}><Pencil size={16} />{t("t_edit")}</button>}
              {!r.is_preset && <button className="btn ghost sm" disabled={count(r.id) > 0} title={count(r.id) > 0 ? t("rl_in_use") : ""} onClick={() => del(r)}><Trash2 size={16} />{t("rl_delete")}</button>}
            </div>
          </section>
        ))}
      </div>
      {editor && <RoleEditor {...editor} onClose={() => setEditor(null)} onDone={async () => { setEditor(null); await reloadRefs(); toast(t("saved")); }} />}
    </>
  );
}

function summary(r: Pick<RoleDef, "permissions" | "case_scope" | "status_scope">, t: (k: string) => string) {
  const parts = [t("sc_" + r.case_scope)];
  if (r.permissions.includes("case.status")) parts.push(t("st_" + r.status_scope));
  parts.push(...[...CASE_PERMS, ...OTHER_PERMS].filter((p) => p !== "case.status" && r.permissions.includes(p)).map((p) => t(pk(p))));
  return parts.join(" · ");
}

function RoleEditor({ base, mode, onClose, onDone }: { base?: RoleDef; mode: "new" | "edit" | "copy"; onClose: () => void; onDone: () => void }) {
  const { t, lang } = useT(); const { me } = useAuth();
  const mine = me!.member!;
  const [nameHi, setNameHi] = useState(base ? (mode === "copy" ? `${base.name_hi} (2)` : base.name_hi) : "");
  const [nameEn, setNameEn] = useState(base ? (mode === "copy" ? `${base.name_en} (2)` : base.name_en) : "");
  const [perms, setPerms] = useState<string[]>(base?.permissions ?? ["case.comment", "dashboard.view"]);
  const [scope, setScope] = useState<CaseScope>(base?.case_scope ?? "all");
  const [sscope, setSscope] = useState<StatusScope>(base?.status_scope ?? "own");
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const RANK: Record<string, number> = { assigned: 1, department: 2, all: 3 };
  const held = (p: string) => p === "receives_cases" || mine.perms.includes(p);
  const toggle = (p: string) => setPerms((x) => (x.includes(p) ? x.filter((i) => i !== p) : [...x, p]));
  const scopeOk = (s: CaseScope) => RANK[s] <= RANK[mine.case_scope];
  const statusOk = (s: StatusScope) => s === "own" || mine.status_scope === "any";
  const cur = { permissions: perms, case_scope: scope, status_scope: sscope };

  async function submit() {
    setErr(""); setBusy(true);
    const body = { name_hi: nameHi, name_en: nameEn || nameHi, permissions: perms, case_scope: scope, status_scope: sscope };
    try { await adminApi(mode === "edit" ? "update_role" : "create_role", mode === "edit" ? { ...body, role_id: base!.id } : body); onDone(); } catch (x) { setErr(errText(x)); setBusy(false); }
  }
  const box = (p: string) => (
    <label className="toggle" key={p} title={held(p) ? "" : t("rl_no_more")} style={held(p) ? undefined : { opacity: 0.5 }}>
      <input type="checkbox" checked={perms.includes(p)} disabled={!held(p) && !perms.includes(p)} onChange={() => toggle(p)} />{t(pk(p))}
    </label>
  );
  return (
    <Modal title={mode === "edit" ? `${t("t_edit")}: ${lang === "hi" ? base!.name_hi : base!.name_en}` : t("rl_new")} onClose={onClose}>
      <label className="f"><span>{t("rl_name_hi")}</span><input type="text" value={nameHi} onChange={(e) => setNameHi(e.target.value)} required autoFocus /></label>
      <label className="f"><span>{t("rl_name_en")}</span><input type="text" value={nameEn} onChange={(e) => setNameEn(e.target.value)} /></label>
      <fieldset className="f"><legend>{t("rl_sees")}</legend>
        {(["all", "department", "assigned"] as CaseScope[]).map((s) => (
          <label className="toggle" key={s} style={scopeOk(s) ? undefined : { opacity: 0.5 }}><input type="radio" name="scope" checked={scope === s} disabled={!scopeOk(s)} onChange={() => setScope(s)} />{t("sc_" + s)}</label>
        ))}
      </fieldset>
      <fieldset className="f"><legend>{t("rl_can")}</legend>
        {CASE_PERMS.map(box)}
        {perms.includes("case.status") && (
          <div className="indent">
            {(["any", "own"] as StatusScope[]).map((s) => (
              <label className="toggle" key={s} style={statusOk(s) ? undefined : { opacity: 0.5 }}><input type="radio" name="sscope" checked={sscope === s} disabled={!statusOk(s)} onChange={() => setSscope(s)} />{t("st_" + s)}</label>
            ))}
          </div>
        )}
        {OTHER_PERMS.map(box)}
      </fieldset>
      <div className="note-info"><strong>{t("rl_summary")}:</strong> {summary(cur, t)}</div>
      {err && <div className="errbox" role="alert" style={{ margin: ".8rem 0" }}>{err}</div>}
      <div className="act-row"><button className="btn" disabled={busy || !(nameHi.trim() || nameEn.trim())} onClick={submit}>{t("save")}</button><button className="btn ghost" onClick={onClose}>{t("cancel")}</button></div>
    </Modal>
  );
}
