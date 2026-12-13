import { useEffect, useMemo, useState } from "react";
import { FileSpreadsheet, FileText, Printer } from "lucide-react";
import { sb, CASE_COLS, CaseRow, isOpen, isOverdue } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { useT } from "../lib/i18n";
import { Spinner, ErrorBox, Empty, useToast, errText } from "../components/ui";
import { REPORT_COLS, ReportCtx, fmtCell, toCsv, download } from "../lib/reportColumns";
import { buildXlsx } from "../lib/exportXlsx";

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
type Range = "today" | "7" | "30" | "month" | "lastmonth" | "fy" | "custom";
const MAX_ROWS = 10000;

function rangeDates(r: Range): [string, string] {
  const now = new Date(); const today = ymd(now);
  switch (r) {
    case "today": return [today, today];
    case "7": return [ymd(new Date(now.getTime() - 6 * 86400000)), today];
    case "30": return [ymd(new Date(now.getTime() - 29 * 86400000)), today];
    case "month": return [ymd(new Date(now.getFullYear(), now.getMonth(), 1)), today];
    case "lastmonth": return [ymd(new Date(now.getFullYear(), now.getMonth() - 1, 1)), ymd(new Date(now.getFullYear(), now.getMonth(), 0))];
    case "fy": { const y = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1; return [`${y}-04-01`, today]; } // Indian financial year starts 1 April
    default: return [today, today];
  }
}
const COLKEY = "sd_report_cols_v1";

export function Reports() {
  const { t, lang } = useT(); const { me, refs } = useAuth(); const toast = useToast();
  const [range, setRange] = useState<Range>("30");
  const [[from, to], setDates] = useState<[string, string]>(rangeDates("30"));
  const [field, setField] = useState<"created_at" | "resolved_at">("created_at");
  const [statusSel, setStatusSel] = useState(""); const [dept, setDept] = useState(""); const [prio, setPrio] = useState(""); const [who, setWho] = useState(""); const [src, setSrc] = useState("");
  const [cols, setCols] = useState<string[]>(() => { try { const s = JSON.parse(localStorage.getItem(COLKEY) ?? ""); if (Array.isArray(s) && s.length) return s; } catch { /* default */ } return REPORT_COLS.filter((c) => c.def).map((c) => c.key); });
  const [rows, setRows] = useState<CaseRow[] | null>(null); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false); const [truncated, setTruncated] = useState(false);

  const nm = useMemo(() => {
    const pick = (o?: { name_hi: string; name_en: string }) => (o ? (lang === "hi" ? o.name_hi || o.name_en : o.name_en) : "");
    return { dept: (id?: string | null) => pick(refs.depts.find((d) => d.id === id)), cat: (id?: string | null) => pick(refs.cats.find((d) => d.id === id)), ward: (id?: string | null) => pick(refs.wards.find((d) => d.id === id)), person: (id?: string | null) => refs.people.find((p) => p.user_id === id)?.full_name ?? "" };
  }, [refs, lang]);
  const ctx: ReportCtx = useMemo(() => ({ lang, ...nm, status: (s) => t(`s_${s}`), prio: (p) => t(`p_${p}`), source: (s) => (s === "voice" ? t("src_agent") : t("src_manual")), yes: lang === "hi" ? "हाँ" : "Yes", no: lang === "hi" ? "नहीं" : "No" }), [nm, t, lang]);

  const setR = (r: Range) => { setRange(r); if (r !== "custom") setDates(rangeDates(r)); };
  useEffect(() => { try { localStorage.setItem(COLKEY, JSON.stringify(cols)); } catch { /* ignore */ } }, [cols]);

  // Fetch (server-side date range, then page through 1000 rows at a time). RLS decides what this person may see.
  useEffect(() => {
    let alive = true; setRows(null); setErr("");
    (async () => {
      const start = new Date(`${from}T00:00:00`).toISOString(); const end = new Date(`${to}T23:59:59.999`).toISOString();
      const out: CaseRow[] = []; let cut = false;
      for (let off = 0; off < MAX_ROWS; off += 1000) {
        const { data, error } = await sb.from("cases").select(CASE_COLS).gte(field, start).lte(field, end).order(field, { ascending: false }).range(off, off + 999);
        if (error) { if (alive) setErr(error.message); return; }
        out.push(...(data as CaseRow[])); if ((data?.length ?? 0) < 1000) break; if (off + 1000 >= MAX_ROWS) cut = true;
      }
      if (alive) { setRows(out); setTruncated(cut); }
    })();
    return () => { alive = false; };
  }, [from, to, field]);

  const shown = useMemo(() => (rows ?? []).filter((c) =>
    (!statusSel || (statusSel === "open" ? isOpen(c.status) : statusSel === "overdue" ? isOverdue(c) : c.status === statusSel)) &&
    (!dept || c.department_id === dept) && (!prio || c.priority === prio) && (!src || c.source === src) &&
    (!who || (who === "none" ? !c.assignee_id : c.assignee_id === who))), [rows, statusSel, dept, prio, src, who]);

  const chosen = REPORT_COLS.filter((c) => cols.includes(c.key));
  const head = chosen.map((c) => (lang === "hi" ? c.hi : c.en));
  const table = useMemo(() => shown.map((c) => chosen.map((col) => col.get(c, ctx))), [shown, chosen, ctx]);
  const period = `${from} → ${to} (${field === "created_at" ? (lang === "hi" ? "दर्ज होने की तारीख़ से" : "by date registered") : (lang === "hi" ? "हल होने की तारीख़ से" : "by date resolved")})`;
  const org = (lang === "hi" ? me?.tenant?.name_hi || me?.tenant?.name : me?.tenant?.name) ?? "";
  const title = lang === "hi" ? "केस रिपोर्ट" : "Case report";
  const fname = `samadhan-cases_${from}_${to}`;
  const countBy = (f: (c: CaseRow) => string): [string, number][] => { const m = new Map<string, number>(); for (const c of shown) { const k = f(c) || "—"; m.set(k, (m.get(k) ?? 0) + 1); } return [...m.entries()].sort((a, b) => b[1] - a[1]); };
  const toggle = (k: string) => setCols((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]));
  const canExport = shown.length > 0 && chosen.length > 0;

  const doXlsx = async () => {
    setBusy(true);
    try {
      const blob = await buildXlsx({ title, period, org, lang, cols: chosen, head, rows: table, total: shown.length, totalLabel: lang === "hi" ? "कुल केस" : "Total cases", generatedLabel: `${lang === "hi" ? "बनाया गया" : "Generated"}: ${fmtCell(new Date(), lang)}`,
        summary: [{ label: t("dim_status"), items: countBy((c) => ctx.status(c.status)) }, { label: t("dim_department"), items: countBy((c) => nm.dept(c.department_id)) }, { label: t("dim_priority"), items: countBy((c) => ctx.prio(c.priority)) }] });
      download(blob, `${fname}.xlsx`);
    } catch (e) { toast(errText(e), "err"); } finally { setBusy(false); }
  };
  const doCsv = () => download(new Blob([toCsv(head, table, lang)], { type: "text/csv;charset=utf-8" }), `${fname}.csv`);
  const doPdf = () => { const old = document.title; document.title = fname; window.print(); setTimeout(() => { document.title = old; }, 1500); };

  return (
    <>
      <div className="page-head no-print"><div><h1>{t("nav_reports")}</h1><p className="hint">{t("rp_hint")}</p></div></div>
      <section className="panel no-print">
        <h2>{t("rp_period")}</h2>
        <div className="seg" role="tablist">
          {(["today", "7", "30", "month", "lastmonth", "fy", "custom"] as Range[]).map((r) => <button key={r} role="tab" aria-selected={range === r} className={range === r ? "on" : ""} onClick={() => setR(r)}>{t(`rp_r_${r}`)}</button>)}
        </div>
        <div className="filters" style={{ marginTop: ".7rem" }}>
          <label className="f inline"><span>{t("f_from")}</span><input type="date" value={from} max={to} onChange={(e) => { setRange("custom"); setDates([e.target.value, to]); }} /></label>
          <label className="f inline"><span>{t("f_to")}</span><input type="date" value={to} min={from} onChange={(e) => { setRange("custom"); setDates([from, e.target.value]); }} /></label>
          <select aria-label={t("rp_by")} value={field} onChange={(e) => setField(e.target.value as any)}><option value="created_at">{t("rp_by_created")}</option><option value="resolved_at">{t("rp_by_resolved")}</option></select>
        </div>
        <h2 style={{ marginTop: "1rem" }}>{t("rp_filters")}</h2>
        <div className="filters">
          <select aria-label={t("dim_status")} value={statusSel} onChange={(e) => setStatusSel(e.target.value)}>
            <option value="">{t("dim_status")}: {t("f_any")}</option><option value="open">{t("open")}</option><option value="overdue">{t("overdue")}</option>
            {(["new", "assigned", "in_progress", "resolved", "closed"] as const).map((s) => <option key={s} value={s}>{t(`s_${s}`)}</option>)}
          </select>
          {refs.depts.length > 1 && <select aria-label={t("department")} value={dept} onChange={(e) => setDept(e.target.value)}><option value="">{t("department")}: {t("f_any")}</option>{refs.depts.map((d) => <option key={d.id} value={d.id}>{nm.dept(d.id)}</option>)}</select>}
          <select aria-label={t("f_priority")} value={prio} onChange={(e) => setPrio(e.target.value)}><option value="">{t("f_priority")}: {t("f_any")}</option>{(["urgent", "high", "normal", "low"] as const).map((p) => <option key={p} value={p}>{t(`p_${p}`)}</option>)}</select>
          <select aria-label={t("f_assignee")} value={who} onChange={(e) => setWho(e.target.value)}><option value="">{t("f_assignee")}: {t("f_any")}</option><option value="none">{t("f_nobody")}</option>{refs.people.filter((p) => p.active).map((p) => <option key={p.user_id} value={p.user_id}>{p.full_name}</option>)}</select>
          <select aria-label={t("f_source")} value={src} onChange={(e) => setSrc(e.target.value)}><option value="">{t("f_source")}: {t("f_any")}</option><option value="voice">{t("src_agent")}</option><option value="manual">{t("src_manual")}</option></select>
        </div>
        <h2 style={{ marginTop: "1rem" }}>{t("rp_cols")}</h2>
        <div className="col-pick">
          {REPORT_COLS.map((c) => <label key={c.key} className="toggle"><input type="checkbox" checked={cols.includes(c.key)} onChange={() => toggle(c.key)} />{lang === "hi" ? c.hi : c.en}</label>)}
        </div>
        <div className="act-row">
          <button className="btn ghost sm" onClick={() => setCols(REPORT_COLS.map((c) => c.key))}>{t("rp_all_cols")}</button>
          <button className="btn ghost sm" onClick={() => setCols(REPORT_COLS.filter((c) => c.def).map((c) => c.key))}>{t("rp_default_cols")}</button>
        </div>
      </section>

      <section className="panel no-print" style={{ marginTop: "1rem" }}>
        <div className="w-head"><h2>{rows === null ? t("loading") : `${shown.length} ${t("rp_cases")}`}</h2></div>
        {truncated && <p className="note-warn">{t("rp_truncated")}</p>}
        <div className="act-row">
          <button className="btn" disabled={!canExport || busy} onClick={doXlsx}><FileSpreadsheet size={18} /> {busy ? t("loading") : t("rp_excel")}</button>
          <button className="btn" disabled={!canExport} onClick={doPdf}><FileText size={18} /> {t("rp_pdf")}</button>
          <button className="btn ghost" disabled={!canExport} onClick={doCsv}><Printer size={18} /> CSV</button>
        </div>
        <p className="hint">{t("rp_pdf_hint")}</p>
        {err ? <ErrorBox msg={err} /> : rows === null ? <Spinner /> : shown.length === 0 ? <Empty>{t("rp_none")}</Empty> : chosen.length === 0 ? <Empty>{t("rp_pick_cols")}</Empty> : (
          <div className="table-wrap"><table className="tbl"><thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>{table.slice(0, 8).map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j}>{fmtCell(v, lang)}</td>)}</tr>)}</tbody></table>
            {shown.length > 8 && <p className="hint">{t("rp_preview")} 8 / {shown.length}</p>}</div>
        )}
      </section>

      {/* Print / PDF view. Hidden on screen, shown by the browser when saving as PDF, so Hindi letters are drawn correctly. */}
      <div className="print-only">
        <h1>{title}</h1>
        <p><strong>{org}</strong></p>
        <p>{period}</p>
        <p>{shown.length} {t("rp_cases")} · {t("dim_status")}: {countBy((c) => ctx.status(c.status)).map(([k, v]) => `${k} ${v}`).join(", ")}</p>
        <table className="tbl"><thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>{table.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j}>{fmtCell(v, lang)}</td>)}</tr>)}</tbody></table>
        <p className="print-foot">{lang === "hi" ? "बनाया गया" : "Generated"}: {fmtCell(new Date(), lang)} · Samadhan Desk</p>
      </div>
    </>
  );
}
