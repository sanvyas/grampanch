import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ResponsiveContainer, AreaChart, Area, LineChart, Line, BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, Tooltip, CartesianGrid } from "recharts";
import { Plus, X } from "lucide-react";
import { sb } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { useT } from "../lib/i18n";
import { useAutoRefresh } from "../lib/useAutoRefresh";
import { Spinner, ErrorBox, Empty, PriorityMark } from "../components/ui";

type Dim = "status" | "priority" | "source" | "department" | "ward" | "category" | "assignee";
type Measure = "open" | "overdue" | "created" | "resolved" | "total";
type Chart = "bars" | "column" | "pie" | "donut";
type SortK = "desc" | "asc" | "name";
interface Widget { id: string; dim: Dim; measure: Measure; chart: Chart; sort: SortK }
type TrendChart = "area" | "line" | "column";
interface Prefs { days: number; dept: string; trend: TrendChart; widgets: Widget[] }

const DIMS: Dim[] = ["department", "status", "priority", "ward", "category", "assignee", "source"];
const MEASURES: Measure[] = ["open", "overdue", "created", "resolved", "total"];
const CHARTS: Chart[] = ["bars", "column", "pie", "donut"];
const STATUS_COLOR: Record<string, string> = { new: "#B7791F", assigned: "#2F4A8A", in_progress: "#5B4B8A", resolved: "#276749", closed: "#6B7280" };
const PALETTE = ["#2F4A8A", "#B7791F", "#276749", "#5B4B8A", "#3B82A0", "#9A6B3A", "#7A8FC7", "#6B7280", "#4C8C6B", "#8A5A9E"];
const TOP_N = 10;
const DEFAULTS: Prefs = {
  days: 30, dept: "", trend: "area",
  widgets: [{ id: "w1", dim: "department", measure: "open", chart: "bars", sort: "desc" }, { id: "w2", dim: "status", measure: "total", chart: "donut", sort: "desc" }],
};
const KEY = "sd_dashboard_prefs_v1";
const loadPrefs = (): Prefs => { try { const p = JSON.parse(localStorage.getItem(KEY) ?? ""); return { ...DEFAULTS, ...p, widgets: Array.isArray(p.widgets) && p.widgets.length ? p.widgets : DEFAULTS.widgets }; } catch { return DEFAULTS; } };

export function Dashboard() {
  const { t, lang } = useT(); const { refs } = useAuth();
  const [prefs, setPrefs] = useState<Prefs>(loadPrefs);
  const [d, setD] = useState<any>(null); const [bd, setBd] = useState<any>(null); const [err, setErr] = useState("");
  const save = (p: Prefs) => { setPrefs(p); try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* private mode */ } };
  const fetchAll = useCallback(async () => {
    const args = { p_days: prefs.days, p_dept: prefs.dept || null };
    const [a, b] = await Promise.all([sb.rpc("dashboard_stats", args), sb.rpc("dashboard_breakdown", args)]);
    return { a, b };
  }, [prefs.days, prefs.dept]);
  const load = useCallback(async () => {
    setErr("");
    const { a, b } = await fetchAll();
    if (a.error) setErr(a.error.message); else { setD(a.data); if (!b.error) setBd(b.data); }
  }, [fetchAll]);
  useEffect(() => { load(); }, [load]);
  useAutoRefresh(async () => { const { a, b } = await fetchAll(); if (!a.error) setD(a.data); if (!b.error) setBd(b.data); });

  const label = useCallback((dim: Dim, r: any) => {
    if (dim === "status") return t(`s_${r.k}`);
    if (dim === "priority") return t(`p_${r.k}`);
    if (dim === "source") return r.k === "voice" ? t("src_agent") : t("src_manual");
    return lang === "hi" ? r.hi || r.en : r.en || r.hi;
  }, [t, lang]);

  if (err) return <ErrorBox msg={err} onRetry={load} />;
  if (!d) return <Spinner />;
  const daily = d.daily.map((x: any) => ({ ...x, label: x.day.slice(5) }));
  const days = prefs.days;
  const upd = (patch: Partial<Prefs>) => save({ ...prefs, ...patch });
  const updW = (id: string, patch: Partial<Widget>) => upd({ widgets: prefs.widgets.map((w) => (w.id === id ? { ...w, ...patch } : w)) });
  const addW = () => upd({ widgets: [...prefs.widgets, { id: `w${Date.now()}`, dim: "priority", measure: "open", chart: "pie", sort: "desc" }] });
  const tip = { contentStyle: { border: "1px solid #DDE1E7", borderRadius: 8, fontFamily: "Mukta" } };

  return (
    <>
      <div className="page-head">
        <div><h1>{t("nav_dashboard")}</h1></div>
        <div className="filters" style={{ margin: 0 }}>
          {refs.depts.length > 1 && (
            <select aria-label={t("department")} value={prefs.dept} onChange={(e) => upd({ dept: e.target.value })}>
              <option value="">{t("d_all_depts")}</option>
              {refs.depts.map((x) => <option key={x.id} value={x.id}>{lang === "hi" ? x.name_hi || x.name_en : x.name_en}</option>)}
            </select>
          )}
          <label className="toggle" style={{ gap: ".5rem" }}><span>{t("d_days")}</span>
            <select style={{ width: "auto", minWidth: 90 }} value={days} onChange={(e) => upd({ days: Number(e.target.value) })}>{[7, 30, 60, 90, 180, 365].map((n) => <option key={n} value={n}>{n}</option>)}</select>
          </label>
        </div>
      </div>
      <div className="kpis">
        <Link to="/cases?tab=open" className="kpi" style={{ textDecoration: "none" }}><b>{d.open_total}</b><span>{t("d_open")}</span></Link>
        <Link to="/cases?tab=overdue" className={`kpi ${d.overdue > 0 ? "warn" : "good"}`} style={{ textDecoration: "none" }}><b>{d.overdue}</b><span>{t("d_overdue")}</span></Link>
        <Link to="/cases?tab=new" className={`kpi ${d.unassigned > 0 ? "gold" : ""}`} style={{ textDecoration: "none" }}><b>{d.unassigned}</b><span>{t("d_unassigned")}</span></Link>
        <div className="kpi good"><b>{d.resolved}</b><span>{t("d_resolved")} ({days})</span></div>
        <div className="kpi"><b>{d.created}</b><span>{t("d_created")} ({days})</span></div>
        <div className="kpi"><b>{d.sla_met_pct == null ? "—" : `${d.sla_met_pct}%`}</b><span>{t("d_sla")}</span></div>
        <div className="kpi"><b>{d.avg_resolution_hours == null ? "—" : d.avg_resolution_hours}</b><span>{t("d_avg")}</span></div>
      </div>

      <section className="panel" style={{ marginBottom: "1rem" }}>
        <div className="w-head">
          <h2>{t("d_trend")}</h2>
          <select className="w-pick" aria-label={t("w_chart")} value={prefs.trend} onChange={(e) => upd({ trend: e.target.value as TrendChart })}>
            {(["area", "line", "column"] as TrendChart[]).map((c) => <option key={c} value={c}>{t(`ch_${c}`)}</option>)}
          </select>
        </div>
        <div style={{ height: 220 }} aria-label={t("d_trend")}>
          <ResponsiveContainer width="100%" height="100%">
            {prefs.trend === "column" ? (
              <BarChart data={daily} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid stroke="#E4E7EC" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: "#5B6472" }} interval="preserveStartEnd" minTickGap={24} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "#5B6472" }} />
                <Tooltip {...tip} formatter={(v: any, n: any) => [v, n === "created" ? t("d_created") : t("s_resolved")]} />
                <Bar dataKey="created" fill="#2F4A8A" radius={[3, 3, 0, 0]} /><Bar dataKey="resolved" fill="#276749" radius={[3, 3, 0, 0]} />
              </BarChart>
            ) : prefs.trend === "line" ? (
              <LineChart data={daily} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid stroke="#E4E7EC" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: "#5B6472" }} interval="preserveStartEnd" minTickGap={24} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "#5B6472" }} />
                <Tooltip {...tip} formatter={(v: any, n: any) => [v, n === "created" ? t("d_created") : t("s_resolved")]} />
                <Line type="monotone" dataKey="created" stroke="#2F4A8A" strokeWidth={2} dot={false} /><Line type="monotone" dataKey="resolved" stroke="#276749" strokeWidth={2} dot={false} />
              </LineChart>
            ) : (
              <AreaChart data={daily} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid stroke="#E4E7EC" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: "#5B6472" }} interval="preserveStartEnd" minTickGap={24} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "#5B6472" }} />
                <Tooltip {...tip} formatter={(v: any, n: any) => [v, n === "created" ? t("d_created") : t("s_resolved")]} />
                <Area type="monotone" dataKey="created" stroke="#2F4A8A" strokeWidth={2} fill="#E8EDF8" /><Area type="monotone" dataKey="resolved" stroke="#276749" strokeWidth={2} fill="#E3F1E8" />
              </AreaChart>
            )}
          </ResponsiveContainer>
        </div>
        <p className="legend-line"><i style={{ background: "#2F4A8A" }} />{t("d_created")} <i style={{ background: "#276749" }} />{t("s_resolved")}</p>
      </section>

      <div className="two" style={{ alignItems: "start" }}>
        <section className="panel">
          <h2>{t("d_attention")}</h2>
          {d.attention.length === 0 ? <Empty>{t("d_none_attention")}</Empty> : (
            <ul className="cases">{d.attention.map((c: any) => (
              <li key={c.id}><Link className="case late" to={`/cases/${c.id}`}><div className="case-top"><span className="case-no">#{c.case_no}</span><PriorityMark p={c.priority} /></div><div className="case-title" style={{ marginBottom: 0 }}>{c.title}</div></Link></li>
            ))}</ul>
          )}
        </section>
        {prefs.widgets.map((w) => <BreakdownWidget key={w.id} w={w} data={bd?.[w.dim]} label={label} onChange={(p) => updW(w.id, p)} onRemove={prefs.widgets.length > 1 ? () => upd({ widgets: prefs.widgets.filter((x) => x.id !== w.id) }) : undefined} />)}
      </div>
      <div className="act-row" style={{ marginTop: "1rem" }}>
        {prefs.widgets.length < 6 && <button className="btn ghost" onClick={addW}><Plus size={16} /> {t("w_add")}</button>}
        <button className="btn ghost" onClick={() => save({ ...DEFAULTS, days: prefs.days, dept: prefs.dept })}>{t("w_reset")}</button>
      </div>
    </>
  );
}

function BreakdownWidget({ w, data, label, onChange, onRemove }: { w: Widget; data?: any[]; label: (d: Dim, r: any) => string; onChange: (p: Partial<Widget>) => void; onRemove?: () => void }) {
  const { t, lang } = useT();
  const rows = useMemo(() => {
    let r = (data ?? []).map((x) => ({ k: x.k, name: label(w.dim, x), value: Number(x[w.measure] ?? 0) })).filter((x) => x.value > 0);
    r.sort(w.sort === "name" ? (a, b) => a.name.localeCompare(b.name) : w.sort === "asc" ? (a, b) => a.value - b.value : (a, b) => b.value - a.value);
    if (r.length > TOP_N) {
      const top = w.sort === "name" ? r : r.slice(0, TOP_N - 1);
      const rest = w.sort === "name" ? [] : r.slice(TOP_N - 1);
      if (rest.length) r = [...top, { k: "_others", name: t("w_others"), value: rest.reduce((s, x) => s + x.value, 0) }];
    }
    return r;
  }, [data, w.dim, w.measure, w.sort, label, t]);
  const color = (r: { k: string }, i: number) => (w.dim === "status" ? STATUS_COLOR[r.k] ?? PALETTE[i % PALETTE.length] : r.k === "_others" ? "#9CA3AF" : PALETTE[i % PALETTE.length]);
  const total = rows.reduce((s, x) => s + x.value, 0);
  const max = Math.max(1, ...rows.map((x) => x.value));
  const title = lang === "hi" ? `${t(`dim_${w.dim}`)} के अनुसार: ${t(`ms_${w.measure}`)}` : `${t(`ms_${w.measure}`)} by ${t(`dim_${w.dim}`).toLowerCase()}`;
  return (
    <section className="panel">
      <div className="w-head">
        <h2>{title}</h2>
        {onRemove && <button className="icon-btn" aria-label={t("w_remove")} title={t("w_remove")} onClick={onRemove}><X size={16} /></button>}
      </div>
      <div className="w-controls">
        <select aria-label={t("dim_department")} value={w.dim} onChange={(e) => onChange({ dim: e.target.value as Dim })}>{DIMS.map((x) => <option key={x} value={x}>{t(`dim_${x}`)}</option>)}</select>
        <select aria-label={t("w_show")} value={w.measure} onChange={(e) => onChange({ measure: e.target.value as Measure })}>{MEASURES.map((x) => <option key={x} value={x}>{t(`ms_${x}`)}</option>)}</select>
        <select aria-label={t("w_chart")} value={w.chart} onChange={(e) => onChange({ chart: e.target.value as Chart })}>{CHARTS.map((x) => <option key={x} value={x}>{t(`ch_${x}`)}</option>)}</select>
        <select aria-label={t("w_sort")} value={w.sort} onChange={(e) => onChange({ sort: e.target.value as SortK })}>
          <option value="desc">{t("w_sort_desc")}</option><option value="asc">{t("w_sort_asc")}</option><option value="name">{t("w_sort_name")}</option>
        </select>
      </div>
      {rows.length === 0 ? <Empty>{t("w_none")}</Empty> : w.chart === "bars" ? (
        <ul className="bars">{rows.map((x, i) => (
          <li key={x.k}><span>{x.name}</span><span className="track"><span className="fill" style={{ width: `${(x.value / max) * 100}%`, background: w.measure === "overdue" ? "var(--madder)" : color(x, i) }} /></span><span className="num">{x.value}</span></li>
        ))}</ul>
      ) : w.chart === "column" ? (
        <div style={{ height: 240 }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
              <CartesianGrid stroke="#E4E7EC" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#5B6472" }} interval={0} angle={rows.length > 4 ? -25 : 0} textAnchor={rows.length > 4 ? "end" : "middle"} height={rows.length > 4 ? 70 : 30} />
              <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "#5B6472" }} />
              <Tooltip contentStyle={{ border: "1px solid #DDE1E7", borderRadius: 8, fontFamily: "Mukta" }} formatter={(v: any) => [v, t(`ms_${w.measure}`)]} />
              <Bar dataKey="value" radius={[3, 3, 0, 0]}>{rows.map((x, i) => <Cell key={x.k} fill={w.measure === "overdue" ? "#B3261E" : color(x, i)} />)}</Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="pie-wrap">
          <div style={{ height: 210, minWidth: 210, flex: "0 0 210px" }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={rows} dataKey="value" nameKey="name" innerRadius={w.chart === "donut" ? 55 : 0} outerRadius={95} paddingAngle={w.chart === "donut" ? 2 : 0} stroke="#fff">
                  {rows.map((x, i) => <Cell key={x.k} fill={color(x, i)} />)}
                </Pie>
                <Tooltip contentStyle={{ border: "1px solid #DDE1E7", borderRadius: 8, fontFamily: "Mukta" }} formatter={(v: any, n: any) => [`${v} (${Math.round((Number(v) / total) * 100)}%)`, n]} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <ul className="legend">{rows.map((x, i) => <li key={x.k}><i style={{ background: color(x, i) }} /><span>{x.name}</span><b>{x.value}</b><small>{Math.round((x.value / total) * 100)}%</small></li>)}</ul>
        </div>
      )}
    </section>
  );
}
