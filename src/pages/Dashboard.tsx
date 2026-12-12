import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from "recharts";
import { sb } from "../lib/supabase";
import { useT } from "../lib/i18n";
import { useAutoRefresh } from "../lib/useAutoRefresh";
import { Spinner, ErrorBox, Empty, PriorityMark } from "../components/ui";

export function Dashboard() {
  const { t, lang } = useT();
  const [days, setDays] = useState(30); const [d, setD] = useState<any>(null); const [err, setErr] = useState("");
  const load = useCallback(async () => {
    setErr("");
    const { data, error } = await sb.rpc("dashboard_stats", { p_days: days });
    if (error) setErr(error.message); else setD(data);
  }, [days]);
  useEffect(() => { load(); }, [load]);
  useAutoRefresh(async () => { const { data, error } = await sb.rpc("dashboard_stats", { p_days: days }); if (!error) setD(data); });
  if (err) return <ErrorBox msg={err} onRetry={load} />;
  if (!d) return <Spinner />;
  const nm = (o: any) => (lang === "hi" ? o.name_hi || o.name_en : o.name_en);
  const maxDept = Math.max(1, ...d.by_department.map((x: any) => x.open));
  const maxWard = Math.max(1, ...d.by_ward.map((x: any) => x.open));
  const daily = d.daily.map((x: any) => ({ ...x, label: x.day.slice(5) }));
  return (
    <>
      <div className="page-head">
        <div><h1>{t("nav_dashboard")}</h1></div>
        <label className="toggle" style={{ gap: ".5rem" }}><span>{t("d_days")}</span>
          <select style={{ width: "auto", minWidth: 90 }} value={days} onChange={(e) => setDays(Number(e.target.value))}>{[7, 30, 60].map((n) => <option key={n} value={n}>{n}</option>)}</select>
        </label>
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
        <h2>{t("d_trend")}</h2>
        <div style={{ height: 220 }} aria-label={t("d_trend")}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={daily} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
              <CartesianGrid stroke="#E4E7EC" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 12, fill: "#5B6472" }} interval="preserveStartEnd" minTickGap={24} />
              <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "#5B6472" }} />
              <Tooltip contentStyle={{ border: "1px solid #DDE1E7", borderRadius: 8, fontFamily: "Mukta" }} formatter={(v: any, n: any) => [v, n === "created" ? t("d_created") : t("s_resolved")]} />
              <Area type="monotone" dataKey="created" stroke="#2F4A8A" strokeWidth={2} fill="#E8EDF8" />
              <Area type="monotone" dataKey="resolved" stroke="#276749" strokeWidth={2} fill="#E3F1E8" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>

      <div className="two">
        <section className="panel">
          <h2>{t("d_attention")}</h2>
          {d.attention.length === 0 ? <Empty>{t("d_none_attention")}</Empty> : (
            <ul className="cases">{d.attention.map((c: any) => (
              <li key={c.id}><Link className="case late" to={`/cases/${c.id}`}><div className="case-top"><span className="case-no">#{c.case_no}</span><PriorityMark p={c.priority} /></div><div className="case-title" style={{ marginBottom: 0 }}>{c.title}</div></Link></li>
            ))}</ul>
          )}
        </section>
        <section className="panel">
          <h2>{t("d_by_dept")}</h2>
          <ul className="bars">{d.by_department.map((x: any) => (
            <li key={x.id}><span>{nm(x)}</span>
              <span className="track"><span className="fill" style={{ width: `${(x.open / maxDept) * 100}%` }} /></span>
              <span className="num" style={x.overdue > 0 ? { color: "var(--madder)" } : undefined}>{x.open}</span></li>
          ))}</ul>
          <h2 style={{ marginTop: "1.2rem" }}>{t("d_by_ward")}</h2>
          <ul className="bars">{d.by_ward.filter((x: any) => x.total > 0).map((x: any) => (
            <li key={x.id}><span>{nm(x)}</span>
              <span className="track"><span className="fill" style={{ width: `${(x.open / maxWard) * 100}%` }} /></span>
              <span className="num">{x.open}</span></li>
          ))}</ul>
        </section>
      </div>
    </>
  );
}
