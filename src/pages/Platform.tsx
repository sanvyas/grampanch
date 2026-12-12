import { FormEvent, useCallback, useEffect, useState } from "react";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from "recharts";
import { sb, adminApi } from "../lib/supabase";
import { useT, fmtDateTime, ago } from "../lib/i18n";
import { Spinner, ErrorBox, Modal, Secret, useToast, errText, Empty } from "../components/ui";
import { Plus, RefreshCw } from "lucide-react";

function useRpc<T = any>(fn: string, args?: Record<string, unknown>) {
  const [d, setD] = useState<T | null>(null); const [err, setErr] = useState("");
  const key = JSON.stringify(args ?? {});
  const load = useCallback(async () => { setErr(""); const { data, error } = await sb.rpc(fn, args); if (error) setErr(error.message); else setD(data as T); }, [fn, key]); // eslint-disable-line
  useEffect(() => { load(); }, [load]);
  return { d, err, load };
}
const inr = (n: number) => `₹${Number(n ?? 0).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

/* ---------- overview ---------- */
export function PlatformOverview() {
  const { t } = useT(); const { d, err, load } = useRpc("admin_overview"); const h = useRpc("admin_health");
  if (err) return <ErrorBox msg={err} onRetry={load} />; if (!d) return <Spinner />;
  const bad = (h.d?.checks ?? []).filter((c: any) => c.status !== "ok");
  return (
    <>
      <div className="page-head"><h1>{t("pl_overview")}</h1></div>
      {bad.length > 0 && <div className="errbox" style={{ marginBottom: "1rem" }}>{bad.map((c: any) => `${c.check_name}: ${c.detail ?? c.status}`).join(" · ")}</div>}
      <div className="kpis">
        <div className="kpi"><b>{d.tenants_active}</b><span>Active panchayats{d.tenants_suspended ? ` (+${d.tenants_suspended} suspended)` : ""}</span></div>
        <div className="kpi"><b>{d.users}</b><span>Officers and admins</span></div>
        <div className="kpi gold"><b>{d.cases_open}</b><span>Open cases of {d.cases_total}</span></div>
        <div className={`kpi ${d.cases_overdue ? "warn" : "good"}`}><b>{d.cases_overdue}</b><span>Overdue cases</span></div>
        <div className="kpi"><b>{d.calls_30d}</b><span>Calls, last 30 days</span></div>
        <div className="kpi"><b>{Math.round(d.minutes_30d)}</b><span>Call minutes, 30 days</span></div>
        <div className="kpi"><b>{inr(d.cost_30d)}</b><span>Estimated cost, 30 days (ex GST)</span></div>
        <div className={`kpi ${d.api_errors_24h ? "warn" : "good"}`}><b>{d.api_24h}</b><span>Agent API calls today, {d.api_errors_24h} failed{d.p95_ms_24h ? ` · p95 ${d.p95_ms_24h} ms` : ""}</span></div>
      </div>
      <p className="hint">Case contents of panchayats are not visible on this portal. Only counts, usage and health are.</p>
    </>
  );
}

/* ---------- tenants ---------- */
export function PlatformTenants() {
  const { t } = useT(); const toast = useToast(); const { d, err, load } = useRpc<any[]>("admin_tenants");
  const [wiz, setWiz] = useState(false); const [done, setDone] = useState<any>(null); const [busy, setBusy] = useState("");
  async function act(id: string, fn: () => PromiseLike<{ error: { message: string } | null }>) { setBusy(id); const { error } = await fn(); setBusy(""); if (error) toast(`${t("failed")} ${errText(error)}`, "err"); else { toast(t("saved")); load(); } }
  if (err) return <ErrorBox msg={err} onRetry={load} />; if (!d) return <Spinner />;
  return (
    <>
      <div className="page-head"><h1>{t("pl_tenants")}</h1><button className="btn" onClick={() => setWiz(true)}><Plus size={20} />New panchayat</button></div>
      {d.length === 0 ? <Empty>No panchayat yet. Add the first one.</Empty> : (
        <div className="scroll-x"><table className="tbl">
          <thead><tr><th>Panchayat</th><th className="r">Staff</th><th className="r">Cases (open)</th><th className="r">Minutes 30d</th><th className="r" title="Call cost + number rental + GST">Est. cost 30d (with GST)</th><th>API key</th><th></th></tr></thead>
          <tbody>{d.map((x) => (
            <tr key={x.id} style={x.status !== "active" ? { opacity: 0.6 } : undefined}>
              <td><strong>{x.name}</strong> {x.is_demo && <span className="tag">demo</span>} {x.status !== "active" && <span className="tag">suspended</span>}<br /><small className="hint">{[x.block, x.district, x.state].filter(Boolean).join(", ")} · {x.slug}</small></td>
              <td className="r">{x.members}</td><td className="r">{x.cases_total} ({x.cases_open})</td><td className="r">{Math.round(x.minutes_30d)}</td><td className="r">{inr(x.total_30d_gst ?? x.cost_30d)}<br /><small className="hint">calls {inr(x.cost_30d)} + rental {inr(x.rental_30d ?? 0)}</small></td>
              <td><code>{x.key_prefix ?? "—"}</code></td>
              <td className="act">
                <button className="btn ghost sm" disabled={busy === x.id} onClick={() => act(x.id, () => sb.rpc("admin_set_tenant_status", { p_tenant: x.id, p_status: x.status === "active" ? "suspended" : "active" }))}>{x.status === "active" ? "Suspend" : "Reactivate"}</button>{" "}
                {x.is_demo && <button className="btn ghost sm" disabled={busy === x.id} onClick={() => { if (confirm("Delete all demo cases and load fresh ones?")) act(x.id, () => sb.rpc("admin_reset_demo", { p_tenant: x.id })); }}>Reset demo</button>}
              </td>
            </tr>))}
          </tbody>
        </table></div>
      )}
      {wiz && <Provision onClose={() => setWiz(false)} onDone={(r) => { setWiz(false); setDone(r); load(); }} />}
      {done && (<Modal title={`${done.tenant.name} is ready`} onClose={() => setDone(null)}>
        <p>Share these with the panchayat admin. They are shown only once.</p>
        <Secret label="Admin email" value={done.admin.email} />
        <Secret label="Temporary password (must be changed at first sign-in)" value={done.admin.temp_password} />
        <Secret label="Voice agent API key (paste into Sarvam tools)" value={done.api_key} />
        {done.demo && <p className="hint">Demo users: {done.demo.users.length} accounts, password {done.demo.password}, {done.demo.cases} sample cases loaded.</p>}
        <div className="act-row"><button className="btn" onClick={() => setDone(null)}>{t("done")}</button></div>
      </Modal>)}
    </>
  );
}
const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
function Provision({ onClose, onDone }: { onClose: () => void; onDone: (r: any) => void }) {
  const { t } = useT();
  const [f, setF] = useState({ name: "", name_hi: "", slug: "", state: "Rajasthan", district: "", block: "", admin_name: "", admin_email: "", agent_name: "", office_hours: "", demo: false });
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  async function submit(e: FormEvent) { e.preventDefault(); setBusy(true); setErr(""); try { onDone(await adminApi("provision_tenant", { ...f, slug: f.slug || slugify(f.name) })); } catch (x) { setErr(errText(x)); setBusy(false); } }
  return (
    <Modal title="New panchayat" onClose={onClose}>
      <form onSubmit={submit}>
        <div className="row2">
          <label className="f"><span>Name (English)</span><input type="text" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value, slug: slugify(e.target.value) })} required autoFocus /></label>
          <label className="f"><span>Name in Hindi</span><input type="text" value={f.name_hi} onChange={set("name_hi")} /></label>
          <label className="f"><span>State</span><input type="text" value={f.state} onChange={set("state")} /></label>
          <label className="f"><span>District</span><input type="text" value={f.district} onChange={set("district")} /></label>
          <label className="f"><span>Block</span><input type="text" value={f.block} onChange={set("block")} /></label>
          <label className="f"><span>Short name (a-z, 0-9, -)</span><input type="text" value={f.slug} onChange={set("slug")} required /></label>
          <label className="f"><span>Agent name</span><input type="text" value={f.agent_name} onChange={set("agent_name")} /></label>
          <label className="f"><span>Office hours</span><input type="text" value={f.office_hours} onChange={set("office_hours")} /></label>
          <label className="f"><span>Admin name</span><input type="text" value={f.admin_name} onChange={set("admin_name")} /></label>
          <label className="f"><span>Admin email</span><input type="email" value={f.admin_email} onChange={set("admin_email")} required /></label>
        </div>
        <label className="toggle"><input type="checkbox" checked={f.demo} onChange={set("demo")} />Demo panchayat (adds fictional users and cases)</label>
        {err && <div className="errbox" role="alert" style={{ margin: ".6rem 0" }}>{err}</div>}
        <div className="act-row"><button className="btn" disabled={busy}>{busy ? t("loading") : "Create panchayat"}</button><button type="button" className="btn ghost" onClick={onClose}>{t("cancel")}</button></div>
      </form>
    </Modal>
  );
}

/* ---------- usage ---------- */
export function PlatformUsage() {
  const { d, err, load } = useRpc("admin_usage", { p_days: 30 });
  if (err) return <ErrorBox msg={err} onRetry={load} />; if (!d) return <Spinner />;
  const rows = d.daily.map((x: any) => ({ ...x, label: x.day.slice(5), cost: Number(x.cost) }));
  const tot = rows.reduce((a: any, x: any) => ({ cost: a.cost + x.cost, min: a.min + Number(x.minutes), calls: a.calls + Number(x.calls) }), { cost: 0, min: 0, calls: 0 });
  const r = d.rates ?? {};
  return (
    <>
      <div className="page-head"><h1>Usage and cost</h1></div>
      <div className="kpis">
        <div className="kpi"><b>{inr(tot.cost)}</b><span>Estimated cost, 30 days (ex GST)</span></div>
        <div className="kpi"><b>{inr(tot.cost * (1 + (r.gst_percent ?? 18) / 100))}</b><span>With {r.gst_percent ?? 18}% GST</span></div>
        <div className="kpi"><b>{tot.calls}</b><span>Calls</span></div>
        <div className="kpi"><b>{Math.round(tot.min)}</b><span>Minutes</span></div>
      </div>
      <section className="panel"><h2>Daily cost (₹)</h2>
        <div style={{ height: 220 }}><ResponsiveContainer width="100%" height="100%"><BarChart data={rows} margin={{ left: -10, right: 8, top: 8 }}><CartesianGrid stroke="#E4E7EC" strokeDasharray="3 3" vertical={false} /><XAxis dataKey="label" tick={{ fontSize: 12 }} interval="preserveStartEnd" minTickGap={20} /><YAxis tick={{ fontSize: 12 }} /><Tooltip contentStyle={{ border: "1px solid #DDE1E7", borderRadius: 8 }} /><Bar dataKey="cost" fill="#2F4A8A" radius={[2, 2, 0, 0]} /></BarChart></ResponsiveContainer></div>
      </section>
      <section className="panel" style={{ marginTop: "1rem" }}><h2>By panchayat</h2>
        <div className="scroll-x"><table className="tbl"><thead><tr><th>Panchayat</th><th className="r">Calls</th><th className="r">Minutes</th><th className="r">Cost</th></tr></thead>
          <tbody>{d.by_tenant.map((x: any) => (<tr key={x.id}><td>{x.name} {x.is_demo && <span className="tag">demo</span>}</td><td className="r">{x.calls}</td><td className="r">{Math.round(x.minutes)}</td><td className="r">{inr(x.cost)}</td></tr>))}</tbody></table></div>
        <p className="hint">Costs are estimates from call minutes and the rates in Platform settings. Check them against your Sarvam invoice every month.</p>
      </section>
    </>
  );
}

/* ---------- health ---------- */
export function PlatformHealth() {
  const { t } = useT(); const toast = useToast(); const { d, err, load } = useRpc("admin_health"); const [busy, setBusy] = useState(false);
  async function run() { setBusy(true); try { await adminApi("health_run"); await load(); } catch (e) { toast(`${t("failed")} ${errText(e)}`, "err"); } setBusy(false); }
  useEffect(() => { if (d && d.checks.length === 0) run(); }, [d?.checks?.length]); // eslint-disable-line
  if (err) return <ErrorBox msg={err} onRetry={load} />; if (!d) return <Spinner />;
  const label: Record<string, string> = { database: "Database", auth: "Sign-in service", storage: "Photo storage", agent_api: "Voice agent API", scheduler: "Automatic escalation job", unassigned_backlog: "Unassigned cases" };
  return (
    <>
      <div className="page-head"><h1>{t("pl_health")}</h1><button className="btn" disabled={busy} onClick={run}><RefreshCw size={18} />{busy ? t("loading") : "Check now"}</button></div>
      <ul className="health">{d.checks.map((c: any) => (
        <li key={c.check_name} className={c.status === "ok" ? "" : c.status}><span className="nm">{label[c.check_name] ?? c.check_name}</span><span className="dt">{c.detail ?? (c.status === "ok" ? "Working" : c.status)}</span><span className="ms">{c.latency_ms} ms · {ago(c.checked_at, "en")}</span></li>))}
      </ul>
      <section className="panel" style={{ marginTop: "1rem" }}><h2>Voice agent API, last 24 hours</h2>
        <dl className="kv"><dt>Requests</dt><dd>{d.api.requests_24h}</dd><dt>Failed</dt><dd>{d.api.errors_24h}</dd><dt>Average speed</dt><dd>{d.api.avg_ms_24h ?? "—"} ms</dd><dt>Slowest 5%</dt><dd>{d.api.p95_ms_24h ?? "—"} ms</dd></dl>
        <p className="hint">Sarvam waits at most 30 seconds. Ours should answer in well under 2 seconds.</p>
      </section>
    </>
  );
}

/* ---------- settings ---------- */
export function PlatformSettings() {
  const { t } = useT(); const toast = useToast(); const { d, err, load } = useRpc("admin_get_settings");
  const [llm, setLlm] = useState<any>(null); const [rates, setRates] = useState<any>(null); const [busy, setBusy] = useState(false);
  useEffect(() => { if (d) { const m = Array.isArray(d) ? Object.fromEntries(d.map((r: any) => [r.key, r.value])) : d; setLlm(m.llm ?? {}); setRates(m.rates ?? {}); } }, [d]);
  if (err) return <ErrorBox msg={err} onRetry={load} />; if (!d || !llm || !rates) return <Spinner />;
  async function save(key: string, value: any) { setBusy(true); const { error } = await sb.rpc("admin_set_setting", { p_key: key, p_value: value }); setBusy(false); if (error) toast(`${t("failed")} ${errText(error)}`, "err"); else { toast(t("saved")); load(); } }
  const num = (k: string) => (e: any) => setRates({ ...rates, [k]: Number(e.target.value) });
  return (
    <>
      <div className="page-head"><h1>{t("pl_settings")}</h1></div>
      <section className="panel" style={{ maxWidth: 720 }}>
        <h2>AI helper (optional)</h2>
        <p className="hint">Used only to suggest the problem type when the caller's words do not match any keyword. The system works fully without it. The key is stored as a secret on the server, never here.</p>
        <label className="toggle"><input type="checkbox" checked={!!llm.enabled} onChange={(e) => setLlm({ ...llm, enabled: e.target.checked })} />Switched on for the platform</label>
        <div className="row2"><label className="f"><span>Provider</span><input type="text" value={llm.provider ?? "anthropic"} onChange={(e) => setLlm({ ...llm, provider: e.target.value })} /></label>
          <label className="f"><span>Model</span><input type="text" value={llm.model ?? ""} onChange={(e) => setLlm({ ...llm, model: e.target.value })} /></label></div>
        <div className="act-row"><button className="btn" disabled={busy} onClick={() => save("llm", llm)}>{t("save")}</button></div>
      </section>
      <section className="panel" style={{ maxWidth: 720, marginTop: "1rem" }}>
        <h2>Rates used for cost estimates (₹)</h2>
        <div className="row2">
          <label className="f"><span>Voice agent, per minute</span><input type="number" step="0.05" value={rates.agent_per_min_inr ?? 3.5} onChange={num("agent_per_min_inr")} /></label>
          <label className="f"><span>Telephony, per 30-second pulse</span><input type="number" step="0.05" value={rates.telephony_per_pulse_inr ?? 0.2} onChange={num("telephony_per_pulse_inr")} /></label>
          <label className="f"><span>Number rental, per 30 days</span><input type="number" step="1" value={rates.number_rental_inr ?? 59} onChange={num("number_rental_inr")} /></label>
          <label className="f"><span>GST %</span><input type="number" step="1" value={rates.gst_percent ?? 18} onChange={num("gst_percent")} /></label>
        </div>
        <div className="act-row"><button className="btn" disabled={busy} onClick={() => save("rates", rates)}>{t("save")}</button></div>
      </section>
    </>
  );
}

/* ---------- audit ---------- */
export function PlatformAudit() {
  const { lang } = useT(); const { d, err, load } = useRpc<any[]>("admin_audit", { p_limit: 200 });
  if (err) return <ErrorBox msg={err} onRetry={load} />; if (!d) return <Spinner />;
  return (
    <>
      <div className="page-head"><h1>Activity log</h1></div>
      {d.length === 0 ? <Empty>No activity yet.</Empty> : <div className="scroll-x"><table className="tbl"><thead><tr><th>When</th><th>Who</th><th>What</th><th>On</th></tr></thead>
        <tbody>{d.map((x: any) => (<tr key={x.id}><td>{fmtDateTime(x.created_at, lang)}</td><td>{x.actor_label}</td><td>{String(x.action).replace(/_/g, " ")}</td><td>{x.target ?? ""}</td></tr>))}</tbody></table></div>}
      <p className="hint">The log cannot be edited or deleted.</p>
    </>
  );
}
