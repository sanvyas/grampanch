import { useCallback, useEffect, useMemo, useRef, useState, FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Camera, Phone, MapPin, Eye } from "lucide-react";
import { sb, CASE_COLS, CaseRow, Status, isOpen, isOverdue } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { useT, fmtDateTime, ago } from "../lib/i18n";
import { useAutoRefresh } from "../lib/useAutoRefresh";
import { applyFilters, sortCases, CaseFilters, SortKey } from "../lib/caseFilters";
import { Spinner, Empty, ErrorBox, StatusBand, StatusChip, PriorityMark, DueMark, useToast, errText, Modal } from "../components/ui";

function useNames() {
  const { refs } = useAuth(); const { lang } = useT();
  return useMemo(() => {
    const pick = (o?: { name_hi: string; name_en: string }) => (o ? (lang === "hi" ? o.name_hi || o.name_en : o.name_en) : "");
    return {
      dept: (id?: string | null) => pick(refs.depts.find((d) => d.id === id)),
      cat: (id?: string | null) => pick(refs.cats.find((d) => d.id === id)),
      ward: (id?: string | null) => pick(refs.wards.find((d) => d.id === id)),
      person: (id?: string | null) => refs.people.find((p) => p.user_id === id)?.full_name ?? "",
    };
  }, [refs, lang]);
}

/* ================= LIST ================= */
export function CaseList({ mine }: { mine?: boolean }) {
  const { t } = useT(); const { me, refs } = useAuth(); const nm = useNames();
  const [sp, setSp] = useSearchParams();
  const [rows, setRows] = useState<CaseRow[] | null>(null); const [err, setErr] = useState("");
  const [q, setQ] = useState(sp.get("q") ?? "");
  const tab = sp.get("tab") ?? (mine ? "open" : "open"); const dept = sp.get("dept") ?? ""; const onlyMine = mine || sp.get("mine") === "1";
  const flt: CaseFilters = { dept, prio: sp.get("prio") ?? "", who: sp.get("who") ?? "", ward: sp.get("ward") ?? "", src: sp.get("src") ?? "", from: sp.get("from") ?? "", to: sp.get("to") ?? "" };
  const sortKey = (sp.get("sort") ?? "default") as SortKey;
  const extraCount = (["prio", "who", "ward", "src", "from", "to"] as const).filter((k) => flt[k]).length;
  const [showMore, setShowMore] = useState(extraCount > 0);
  const load = useCallback(async () => {
    setErr("");
    const { data, error } = await sb.from("cases").select(CASE_COLS).order("created_at", { ascending: false }).limit(500);
    if (error) setErr(error.message); else setRows(data as CaseRow[]);
  }, []);
  useEffect(() => { load(); }, [load]);
  useAutoRefresh(async () => { const { data, error } = await sb.from("cases").select(CASE_COLS).order("created_at", { ascending: false }).limit(500); if (!error) setRows(data as CaseRow[]); });

  const base = useMemo(() => applyFilters((rows ?? []).filter((c) => !onlyMine || c.assignee_id === me?.user_id), flt), [rows, onlyMine, me, flt.dept, flt.prio, flt.who, flt.ward, flt.src, flt.from, flt.to]);
  const counts = useMemo(() => ({
    open: base.filter((c) => isOpen(c.status)).length, overdue: base.filter(isOverdue).length, new: base.filter((c) => c.status === "new").length,
    resolved: base.filter((c) => c.status === "resolved").length, closed: base.filter((c) => c.status === "closed").length, all: base.length,
  }), [base]);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return base.filter((c) => {
      if (tab === "open" && !isOpen(c.status)) return false;
      if (tab === "overdue" && !isOverdue(c)) return false;
      if (tab === "new" && c.status !== "new") return false;
      if (tab === "resolved" && c.status !== "resolved") return false;
      if (tab === "closed" && c.status !== "closed") return false;
      if (!s) return true;
      return String(c.case_no).includes(s) || c.title.toLowerCase().includes(s) || (c.description ?? "").toLowerCase().includes(s) || (c.location_text ?? "").toLowerCase().includes(s);
    });
  }, [base, tab, q]);
  const ordered = useMemo(() => sortCases(shown, sortKey, tab), [shown, sortKey, tab]);

  const setParam = (k: string, v: string) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); };
  const tabs: [string, string, number][] = [["open", t("open"), counts.open], ["overdue", t("overdue"), counts.overdue], ["new", t("s_new"), counts.new], ["resolved", t("s_resolved"), counts.resolved], ["closed", t("s_closed"), counts.closed], ["all", t("all"), counts.all]];

  return (
    <>
      <div className="page-head"><h1>{mine ? t("nav_mine") : t("nav_all")}</h1></div>
      <div className="filters">
        <input className="grow" type="search" placeholder={t("search")} aria-label={t("search")} value={q} onChange={(e) => setQ(e.target.value)} />
        {!mine && refs.depts.length > 1 && me?.member?.case_scope === "all" && (
          <select aria-label={t("department")} value={dept} onChange={(e) => setParam("dept", e.target.value)}>
            <option value="">{t("department")}: {t("all")}</option>
            {refs.depts.map((d) => <option key={d.id} value={d.id}>{nm.dept(d.id)}</option>)}
          </select>
        )}
        {!mine && <label className="toggle"><input type="checkbox" checked={onlyMine} onChange={(e) => setParam("mine", e.target.checked ? "1" : "")} />{t("nav_mine")}</label>}
        <select aria-label={t("sort_by")} value={sortKey} onChange={(e) => setParam("sort", e.target.value === "default" ? "" : e.target.value)}>
          {(["default", "newest", "oldest", "due", "priority", "number"] as const).map((k) => <option key={k} value={k}>{t("sort_by")}: {t(`so_${k}`)}</option>)}
        </select>
        <button type="button" className="btn ghost sm" aria-expanded={showMore} onClick={() => setShowMore(!showMore)}>{t("more_filters")}{extraCount > 0 ? ` (${extraCount})` : ""}</button>
        {(extraCount > 0 || dept) && <button type="button" className="btn ghost sm" onClick={() => { const n = new URLSearchParams(sp); ["dept", "prio", "who", "ward", "src", "from", "to"].forEach((k) => n.delete(k)); setSp(n, { replace: true }); }}>{t("clear_filters")}</button>}
      </div>
      {showMore && (
        <div className="filters more">
          <select aria-label={t("f_priority")} value={flt.prio} onChange={(e) => setParam("prio", e.target.value)}>
            <option value="">{t("f_priority")}: {t("f_any")}</option>
            {(["urgent", "high", "normal", "low"] as const).map((p) => <option key={p} value={p}>{t(`p_${p}`)}</option>)}
          </select>
          {!mine && <select aria-label={t("f_assignee")} value={flt.who} onChange={(e) => setParam("who", e.target.value)}>
            <option value="">{t("f_assignee")}: {t("f_any")}</option>
            <option value="none">{t("f_nobody")}</option>
            {refs.people.filter((p) => p.active).map((p) => <option key={p.user_id} value={p.user_id}>{p.full_name}</option>)}
          </select>}
          {refs.wards.length > 0 && <select aria-label={t("ward")} value={flt.ward} onChange={(e) => setParam("ward", e.target.value)}>
            <option value="">{t("ward")}: {t("f_any")}</option>
            {refs.wards.map((w) => <option key={w.id} value={w.id}>{nm.ward(w.id)}</option>)}
          </select>}
          <select aria-label={t("f_source")} value={flt.src} onChange={(e) => setParam("src", e.target.value)}>
            <option value="">{t("f_source")}: {t("f_any")}</option>
            <option value="voice">{t("src_agent")}</option><option value="manual">{t("src_manual")}</option>
          </select>
          <label className="f inline"><span>{t("f_from")}</span><input type="date" value={flt.from} max={flt.to || undefined} onChange={(e) => setParam("from", e.target.value)} /></label>
          <label className="f inline"><span>{t("f_to")}</span><input type="date" value={flt.to} min={flt.from || undefined} onChange={(e) => setParam("to", e.target.value)} /></label>
        </div>
      )}
      <div className="seg" role="tablist">
        {tabs.map(([k, l, n]) => (<button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setParam("tab", k)}>{l}<span className="n">{n}</span></button>))}
      </div>
      {err ? <ErrorBox msg={err} onRetry={load} /> : rows === null ? <Spinner /> : ordered.length === 0 ? <Empty>{mine && tab === "open" && !q ? t("empty_mine") : t("empty_cases")}</Empty> : (
        <ul className="cases">
          {ordered.map((c) => (
            <li key={c.id}>
              <Link to={`/cases/${c.id}`} className={`case ${isOverdue(c) ? "late" : c.priority === "urgent" && isOpen(c.status) ? "pri-urgent-row" : ""}`}>
                <div className="case-top"><span className="case-no">#{c.case_no}{Date.now() - new Date(c.created_at).getTime() < 86400000 && <span className="just-in">{t("just_in")}</span>}</span><span style={{ display: "flex", gap: ".6rem", alignItems: "baseline" }}><PriorityMark p={c.priority} /><StatusChip status={c.status} /></span></div>
                <div className="case-title">{c.title}</div>
                <StatusBand status={c.status} overdue={isOverdue(c)} compact />
                <div className="case-meta">
                  <span>{nm.dept(c.department_id) || nm.cat(c.category_id)}</span>
                  {c.ward_id && <span>{nm.ward(c.ward_id)}</span>}
                  <span>{c.assignee_id ? nm.person(c.assignee_id) : t("unassigned")}</span>
                  <DueMark c={c} />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/* ================= DETAIL ================= */
interface Ev { id: string; actor_name: string | null; event_type: string; from_value: string | null; to_value: string | null; note: string | null; visibility: string; created_at: string }
interface Att { id: string; storage_path: string; caption: string | null; uploaded_by_name: string | null; created_at: string; url?: string }

export function CaseDetail() {
  const { id } = useParams(); const nav = useNavigate();
  const { t, lang } = useT(); const { me, refs, can } = useAuth(); const nm = useNames(); const toast = useToast();
  const [c, setC] = useState<CaseRow | null>(null); const [evs, setEvs] = useState<Ev[]>([]); const [atts, setAtts] = useState<Att[]>([]);
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(""); const [phone, setPhone] = useState(""); const [modal, setModal] = useState<"" | "resolve" | "assign" | "close" | "reopen">("");
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    if (!id) return;
    const [a, b, d] = await Promise.all([
      sb.from("cases").select(CASE_COLS).eq("id", id).maybeSingle(),
      sb.from("case_events").select("id,actor_name,event_type,from_value,to_value,note,visibility,created_at").eq("case_id", id).order("created_at", { ascending: false }),
      sb.from("attachments").select("id,storage_path,caption,uploaded_by_name,created_at").eq("case_id", id).order("created_at", { ascending: false }),
    ]);
    if (a.error) { setErr(a.error.message); return; }
    if (!a.data) { setErr(lang === "hi" ? "यह केस नहीं मिला या आपको दिखाने की अनुमति नहीं है।" : "Case not found, or you are not allowed to see it."); return; }
    setErr(""); setC(a.data as CaseRow); setEvs((b.data ?? []) as Ev[]);
    const list = (d.data ?? []) as Att[];
    const signed = await Promise.all(list.map(async (x) => { const s = await sb.storage.from("proofs").createSignedUrl(x.storage_path, 3600); return { ...x, url: s.data?.signedUrl }; }));
    setAtts(signed);
  }, [id, lang]);
  useEffect(() => { load(); }, [load]);

  async function run(fn: () => PromiseLike<{ error: { message: string } | null }>, ok?: string) {
    setBusy(true);
    const { error } = await fn();
    setBusy(false);
    if (error) { toast(`${t("failed")} ${errText(error)}`, "err"); return false; }
    if (ok) toast(ok); await load(); return true;
  }
  const setStatus = (s: Status, n?: string) => run(() => sb.rpc("case_set_status", { p_case: id, p_status: s, p_note: n ?? null }), t("saved"));
  async function upload(file: File) {
    if (!c || !me?.tenant) return;
    setBusy(true);
    const safe = file.name.replace(/[^\w.\-]+/g, "_").slice(-60);
    const path = `${me.tenant.id}/${c.id}/${Date.now()}-${safe}`;
    const up = await sb.storage.from("proofs").upload(path, file, { contentType: file.type, upsert: false });
    if (up.error) { setBusy(false); toast(`${t("failed")} ${up.error.message}`, "err"); return; }
    setBusy(false);
    await run(() => sb.rpc("case_add_attachment", { p_case: c.id, p_path: path, p_caption: null }), t("saved"));
  }
  async function revealPhone() {
    const { data, error } = await sb.rpc("case_get_phone", { p_case: id });
    if (error) toast(`${t("failed")} ${errText(error)}`, "err"); else setPhone(String(data ?? ""));
  }

  if (err) return <><Link to="/cases">← {t("back")}</Link><div style={{ height: 12 }} /><ErrorBox msg={err} onRetry={load} /></>;
  if (!c) return <Spinner />;
  const mineCase = c.assignee_id === me?.user_id; const write = can("case.comment");
  const mayWork = can("case.status") && (mineCase || me?.member?.status_scope === "any");
  const open = isOpen(c.status);
  const evLabel = (e: Ev) => {
    const s = (v: string | null) => (v && ["new", "assigned", "in_progress", "resolved", "closed"].includes(v) ? t(`s_${v}`) : v ?? "");
    switch (e.event_type) {
      case "created": return lang === "hi" ? "केस दर्ज हुआ" : "Case registered";
      case "assigned": return lang === "hi" ? `सौंपा गया: ${e.to_value ?? ""}` : `Assigned to ${e.to_value ?? ""}`;
      case "status_changed": return `${s(e.from_value)} → ${s(e.to_value)}`;
      case "comment": return lang === "hi" ? "टिप्पणी" : "Note";
      case "attachment_added": return lang === "hi" ? "फ़ोटो जोड़ी गई" : "Photo added";
      case "escalated": return lang === "hi" ? `देरी के कारण ऊपर भेजा गया (स्तर ${e.to_value ?? ""})` : `Escalated for delay (level ${e.to_value ?? ""})`;
      case "reopened": return lang === "hi" ? "फिर से खोला गया" : "Reopened";
      case "call_note": return lang === "hi" ? "फ़ोन कॉल से नोट" : "Note from phone call";
      case "citizen_message": return lang === "hi" ? "शिकायतकर्ता का संदेश" : "Message from complainant";
      case "phone_viewed": return lang === "hi" ? "फ़ोन नंबर देखा गया" : "Phone number viewed";
      default: return e.event_type;
    }
  };

  return (
    <>
      <Link to="/cases" onClick={(e) => { e.preventDefault(); nav(-1); }}>← {t("back")}</Link>
      <div className="page-head" style={{ marginTop: ".6rem" }}>
        <div><h1>#{c.case_no} · {c.title}</h1><p style={{ display: "flex", gap: ".8rem", flexWrap: "wrap", alignItems: "center" }}><StatusChip status={c.status} /><PriorityMark p={c.priority} /><DueMark c={c} /></p></div>
      </div>
      <div className="panel" style={{ marginBottom: "1rem" }}><StatusBand status={c.status} overdue={isOverdue(c)} /></div>

      <div className="detail-grid">
        <div>
          <section className="panel">
            <h2>{t("description")}</h2>
            <p style={{ whiteSpace: "pre-wrap" }}>{c.description || c.title}</p>
            {c.resolution_note && <p><strong>{t("s_resolved")}:</strong> {c.resolution_note}</p>}
            {write && (
              <div className="act-row">
                {(c.status === "assigned" || c.status === "new") && mayWork && <button className="btn" disabled={busy} onClick={() => setStatus("in_progress")}>{t("start_work")}</button>}
                {c.status === "in_progress" && mayWork && <button className="btn ghost" disabled={busy} onClick={() => setStatus("assigned")}>{t("put_back")}</button>}
                {open && mayWork && <button className="btn" disabled={busy} onClick={() => setModal("resolve")}>{t("mark_resolved")}</button>}
                {c.status === "resolved" && can("case.reopen_close") && <button className="btn" disabled={busy} onClick={() => setModal("close")}>{t("close_case")}</button>}
                {(c.status === "resolved" || c.status === "closed") && can("case.reopen_close") && <button className="btn ghost" disabled={busy} onClick={() => setModal("reopen")}>{t("reopen")}</button>}
                {can("case.assign") && open && <button className="btn ghost" disabled={busy} onClick={() => setModal("assign")}>{t("reassign")}</button>}
              </div>
            )}
          </section>

          <section className="panel">
            <h2>{t("proof")}</h2>
            {atts.length === 0 ? <p className="hint">{t("no_proof")}</p> : (
              <div className="photos">
                {atts.map((a) => (<a key={a.id} href={a.url} target="_blank" rel="noreferrer" aria-label={a.caption ?? "photo"}>{/\.pdf($|\?)/i.test(a.storage_path) ? <span className="pdf">PDF</span> : <img src={a.url} alt={a.caption ?? ""} loading="lazy" />}</a>))}
              </div>
            )}
            {write && (
              <div className="act-row">
                <input ref={fileRef} type="file" accept="image/*,application/pdf" capture="environment" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
                <button className="btn ghost" disabled={busy} onClick={() => fileRef.current?.click()}><Camera size={20} />{busy ? t("uploading") : t("add_photo")}</button>
              </div>
            )}
          </section>

          <section className="panel">
            <h2>{t("timeline")}</h2>
            {write && (
              <form onSubmit={async (e: FormEvent) => { e.preventDefault(); if (!note.trim()) return; if (await run(() => sb.rpc("case_add_comment", { p_case: c.id, p_note: note.trim(), p_public: false }), t("saved"))) setNote(""); }} style={{ marginBottom: "1rem" }}>
                <label className="f" style={{ marginBottom: ".5rem" }}><span>{t("add_note")}</span><textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("note_ph")} /></label>
                <button className="btn sm" disabled={busy || !note.trim()}>{t("post_note")}</button>
              </form>
            )}
            <ol className="timeline">
              {evs.map((e) => (
                <li key={e.id} className={e.visibility === "public" ? "pub" : ""}>
                  <div className="tl-h">{evLabel(e)}</div>
                  <div className="tl-m">{e.actor_name ?? ""} · {fmtDateTime(e.created_at, lang)} ({ago(e.created_at, lang)})</div>
                  {e.note && <div className="tl-n">{e.note}</div>}
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside>
          <section className="panel">
            <h2>{t("case")}</h2>
            <dl className="kv">
              <dt>{t("department")}</dt><dd>{nm.dept(c.department_id) || "—"}</dd>
              <dt>{t("category")}</dt><dd>{nm.cat(c.category_id) || "—"}</dd>
              <dt>{t("assigned_to")}</dt><dd>{c.assignee_id ? nm.person(c.assignee_id) : t("unassigned")}</dd>
              <dt>{t("ward")}</dt><dd>{nm.ward(c.ward_id) || "—"}</dd>
              <dt><MapPin size={14} /> {t("location")}</dt><dd>{c.location_text || "—"}</dd>
              <dt>{t("source")}</dt><dd>{c.source === "voice_agent" || c.source === "agent" ? t("src_agent") : t("src_manual")}</dd>
              <dt>{t("nav_new")}</dt><dd>{fmtDateTime(c.created_at, lang)}</dd>
            </dl>
          </section>
          <section className="panel">
            <h2>{t("reporter")}</h2>
            <dl className="kv">
              <dt>{lang === "hi" ? "नाम" : "Name"}</dt><dd>{c.reporter_name || "—"}</dd>
              <dt>{t("phone")}</dt><dd>{phone || c.reporter_phone_masked || "—"}</dd>
            </dl>
            {can("case.phone") && !phone && c.reporter_phone_masked && <div className="act-row"><button className="btn ghost sm" onClick={revealPhone}><Eye size={16} />{t("show_phone")}</button></div>}
            {phone && <div className="act-row"><a className="btn sm" href={`tel:${phone}`}><Phone size={16} />{t("call")}</a></div>}
          </section>
        </aside>
      </div>

      {modal === "resolve" && <NoteModal title={t("mark_resolved")} label={t("resolution_note")} required onClose={() => setModal("")} onOk={async (n) => { if (await setStatus("resolved", n)) setModal(""); }} />}
      {modal === "close" && <NoteModal title={t("close_case")} label={t("add_note")} onClose={() => setModal("")} onOk={async (n) => { if (await setStatus("closed", n || undefined)) setModal(""); }} />}
      {modal === "reopen" && <NoteModal title={t("reopen")} label={t("add_note")} required onClose={() => setModal("")} onOk={async (n) => { if (await setStatus("assigned", n)) setModal(""); }} />}
      {modal === "assign" && <AssignModal c={c} onClose={() => setModal("")} onOk={async (dep, person, n) => { if (await run(() => sb.rpc("case_assign", { p_case: c.id, p_assignee: person || null, p_department: dep || null, p_note: n || null }), t("saved"))) setModal(""); }} />}
      {refs.depts.length === 0 && null}
    </>
  );
}

function NoteModal({ title, label, required, onClose, onOk }: { title: string; label: string; required?: boolean; onClose: () => void; onOk: (n: string) => void }) {
  const { t } = useT(); const [n, setN] = useState(""); const [busy, setBusy] = useState(false);
  return (
    <Modal title={title} onClose={onClose}>
      <label className="f"><span>{label}</span><textarea autoFocus value={n} onChange={(e) => setN(e.target.value)} /></label>
      <div className="act-row"><button className="btn" disabled={busy || (required && !n.trim())} onClick={async () => { setBusy(true); await onOk(n.trim()); setBusy(false); }}>{t("confirm")}</button><button className="btn ghost" onClick={onClose}>{t("cancel")}</button></div>
    </Modal>
  );
}
function AssignModal({ c, onClose, onOk }: { c: CaseRow; onClose: () => void; onOk: (dep: string, person: string, note: string) => void }) {
  const { t } = useT(); const { refs } = useAuth(); const nm = useNames();
  const assignable = (rid: string) => !!refs.roles.find((r) => r.id === rid)?.permissions.includes("assignable");
  const [dep, setDep] = useState(c.department_id ?? ""); const [person, setPerson] = useState(c.assignee_id ?? ""); const [n, setN] = useState("");
  const people = refs.people.filter((p) => p.active && assignable(p.role_id) && (!dep || p.department_id === dep));
  return (
    <Modal title={t("reassign")} onClose={onClose}>
      <label className="f"><span>{t("department")}</span><select value={dep} onChange={(e) => { setDep(e.target.value); setPerson(""); }}><option value="">{t("choose_dept")}</option>{refs.depts.map((d) => <option key={d.id} value={d.id}>{nm.dept(d.id)}</option>)}</select></label>
      <label className="f"><span>{t("assigned_to")}</span><select value={person} onChange={(e) => setPerson(e.target.value)}><option value="">{t("choose_person")}</option>{people.map((p) => <option key={p.user_id} value={p.user_id}>{p.full_name}</option>)}</select></label>
      <label className="f"><span>{t("add_note")}</span><textarea value={n} onChange={(e) => setN(e.target.value)} /></label>
      <div className="act-row"><button className="btn" disabled={!dep && !person} onClick={() => onOk(dep, person, n.trim())}>{t("assign")}</button><button className="btn ghost" onClick={onClose}>{t("cancel")}</button></div>
    </Modal>
  );
}

/* ================= NEW ================= */
export function NewCase() {
  const { t, lang } = useT(); const { refs } = useAuth(); const nm = useNames(); const nav = useNavigate(); const toast = useToast();
  const [f, setF] = useState({ title: "", description: "", name: "", phone: "", location: "", category: "", ward: "", priority: "normal" });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const set = (k: string) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr("");
    if (!f.title.trim()) { setErr(t("title_needed")); return; }
    setBusy(true);
    const { data, error } = await sb.rpc("case_create_manual", { p: { title: f.title.trim(), description: f.description.trim() || f.title.trim(), name: f.name.trim(), phone: f.phone.trim(), location: f.location.trim(), category: f.category || null, ward: f.ward || null, priority: f.priority === "normal" ? null : f.priority, language: lang } });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    const no = (data as any)?.case_no;
    toast(`${t("created_ok")} ${no ?? ""}`);
    let cid = (data as any)?.id ?? (data as any)?.case_id;
    if (!cid && no) { const r = await sb.from("cases").select("id").eq("case_no", no).maybeSingle(); cid = r.data?.id; }
    nav(cid ? `/cases/${cid}` : "/cases");
  }
  return (
    <>
      <div className="page-head"><h1>{t("new_case_title")}</h1></div>
      <form className="panel" onSubmit={submit} style={{ maxWidth: 720 }}>
        <label className="f"><span>{t("f_title")}</span><input type="text" value={f.title} onChange={set("title")} maxLength={160} required /></label>
        <label className="f"><span>{t("f_desc")}</span><textarea value={f.description} onChange={set("description")} /></label>
        <div className="row2">
          <label className="f"><span>{t("f_name")}</span><input type="text" value={f.name} onChange={set("name")} /></label>
          <label className="f"><span>{t("f_phone")}</span><input type="tel" inputMode="numeric" value={f.phone} onChange={set("phone")} /></label>
        </div>
        <label className="f"><span>{t("f_loc")}</span><input type="text" value={f.location} onChange={set("location")} /></label>
        <div className="row2">
          <label className="f"><span>{t("f_cat")}</span><select value={f.category} onChange={set("category")}><option value="">{t("auto_pick")}</option>{refs.cats.map((c) => <option key={c.id} value={c.code}>{nm.cat(c.id)}</option>)}</select></label>
          <label className="f"><span>{t("ward")}</span><select value={f.ward} onChange={set("ward")}><option value="">—</option>{refs.wards.map((w) => <option key={w.id} value={lang === "hi" ? w.name_hi : w.name_en}>{nm.ward(w.id)}</option>)}</select></label>
        </div>
        <label className="f"><span>{t("priority")}</span><select value={f.priority} onChange={set("priority")}>{["normal", "urgent", "high", "low"].map((p) => <option key={p} value={p}>{t(`p_${p}`)}</option>)}</select></label>
        {err && <div className="errbox" role="alert" style={{ marginBottom: "1rem" }}>{err}</div>}
        <button className="btn" disabled={busy}>{t("create_case")}</button>
      </form>
    </>
  );
}
