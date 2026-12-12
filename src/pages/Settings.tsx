import { FormEvent, useCallback, useEffect, useState } from "react";
import { sb, adminApi, AGENT_API_URL } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { useT } from "../lib/i18n";
import { Secret, Spinner, useToast, errText, Modal } from "../components/ui";

export function SettingsPage() {
  const { t, lang } = useT(); const { me, refs, refresh, reloadRefs } = useAuth(); const toast = useToast();
  const s = me?.tenant?.settings ?? {};
  const [f, setF] = useState({ agent_name: s.agent_name ?? "", office_hours: s.office_hours ?? "", helpline: s.helpline ?? "", panchayat_phone: s.panchayat_phone ?? "", ai_triage: !!s.ai_triage });
  const [sla, setSla] = useState<Record<string, number>>(() => Object.fromEntries(refs.cats.map((c) => [c.id, c.sla_hours])));
  const [busy, setBusy] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault(); setBusy(true);
    const { error } = await sb.rpc("tenant_update_settings", { p: f });
    if (error) toast(`${t("failed")} ${errText(error)}`, "err"); else { toast(t("saved")); await refresh(); }
    setBusy(false);
  }
  async function saveSla() {
    setBusy(true);
    const changed = refs.cats.filter((c) => sla[c.id] && sla[c.id] !== c.sla_hours);
    for (const c of changed) {
      const h = Math.max(1, Math.min(720, Math.round(sla[c.id])));
      const { error } = await sb.from("categories").update({ sla_hours: h }).eq("id", c.id);
      if (error) { toast(`${t("failed")} ${error.message}`, "err"); setBusy(false); return; }
    }
    await reloadRefs(); toast(t("saved")); setBusy(false);
  }
  return (
    <>
      <div className="page-head"><h1>{t("set_title")}</h1></div>
      <form className="panel" onSubmit={save} style={{ maxWidth: 720 }}>
        <h2>{t("set_agent")}</h2>
        <div className="row2">
          <label className="f"><span>{t("agent_name")}</span><input type="text" value={f.agent_name} onChange={(e) => setF({ ...f, agent_name: e.target.value })} /></label>
          <label className="f"><span>{t("office_hours")}</span><input type="text" value={f.office_hours} onChange={(e) => setF({ ...f, office_hours: e.target.value })} placeholder={lang === "hi" ? "सोम–शनि, सुबह 10 से शाम 5" : "Mon–Sat, 10am–5pm"} /></label>
          <label className="f"><span>{t("helpline")}</span><input type="tel" value={f.helpline} onChange={(e) => setF({ ...f, helpline: e.target.value })} /></label>
          <label className="f"><span>{t("panchayat_phone")}</span><input type="tel" value={f.panchayat_phone} onChange={(e) => setF({ ...f, panchayat_phone: e.target.value })} /></label>
        </div>
        <label className="toggle"><input type="checkbox" checked={f.ai_triage} onChange={(e) => setF({ ...f, ai_triage: e.target.checked })} />{t("ai_triage")}</label>
        <p className="hint">{lang === "hi" ? "यह तभी चलेगा जब प्लेटफ़ॉर्म प्रशासक ने AI चालू किया हो। बंद होने पर शब्दों के नियम से प्रकार चुना जाता है।" : "Works only if the platform admin has switched AI on. Otherwise a keyword rule picks the type."}</p>
        <div className="act-row"><button className="btn" disabled={busy}>{t("save")}</button></div>
      </form>

      <section className="panel" style={{ maxWidth: 720, marginTop: "1rem" }}>
        <h2>{t("set_sla")}</h2>
        <p className="hint">{t("sla_help")}</p>
        <div className="scroll-x"><table className="tbl"><tbody>
          {refs.cats.map((c) => (<tr key={c.id}><td>{lang === "hi" ? c.name_hi : c.name_en}</td><td style={{ width: 120 }}><input type="number" min={1} max={720} aria-label={c.name_en} value={sla[c.id] ?? c.sla_hours} onChange={(e) => setSla({ ...sla, [c.id]: Number(e.target.value) })} /></td></tr>))}
        </tbody></table></div>
        <div className="act-row"><button className="btn" disabled={busy} onClick={saveSla}>{t("save")}</button></div>
      </section>
    </>
  );
}

/* ---------------- voice agent connect ---------------- */
export function AgentPage() {
  const { t, lang } = useT(); const toast = useToast();
  const { me } = useAuth();
  const [prefix, setPrefix] = useState<string | null | undefined>(undefined); const [newKey, setNewKey] = useState(""); const [ask, setAsk] = useState(false); const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { const { data } = await sb.from("api_keys").select("prefix,created_at,last_used_at").is("revoked_at", null).order("created_at", { ascending: false }).limit(1); setPrefix(data?.[0]?.prefix ?? null); setLast(data?.[0]?.last_used_at ?? null); }, []);
  const [last, setLast] = useState<string | null>(null);
  useEffect(() => { load(); }, [load]);
  const KEY = newKey || "<YOUR_API_KEY>";
  const hdr = `Authorization: Bearer ${KEY}`;
  const tools = [
    { name: "raise_case", when: lang === "hi" ? "जब कॉलर कोई नई शिकायत दर्ज कराना चाहे" : "When the caller wants to register a new complaint", route: "create-case", body: `{\n  "description": "{{description}}",\n  "title": "{{title}}",\n  "ward": "{{ward}}",\n  "location": "{{location}}",\n  "name": "{{caller_name}}",\n  "phone": "{{user_identifier}}",\n  "language": "hi",\n  "interaction_id": "{{interaction_id}}"\n}`, reads: "say_hi / say_en, case_no_spoken" },
    { name: "case_status", when: lang === "hi" ? "जब कॉलर अपनी शिकायत की स्थिति पूछे" : "When the caller asks about the status of a complaint", route: "case-status", body: `{\n  "case_no": "{{case_no}}",\n  "phone": "{{user_identifier}}",\n  "last4": "{{last4}}"\n}`, reads: "say_hi / say_en, need_last4" },
    { name: "my_cases", when: lang === "hi" ? "जब कॉलर कहे कि मेरी शिकायत का क्या हुआ (नंबर याद नहीं)" : "When the caller does not remember the number", route: "list-cases", body: `{\n  "phone": "{{user_identifier}}"\n}`, reads: "latest_case_no_spoken, latest_status_hi" },
    { name: "add_note", when: lang === "hi" ? "जब कॉलर कोई नई जानकारी जोड़ना चाहे या असंतुष्ट हो" : "When the caller adds information or is not satisfied", route: "add-note", body: `{\n  "case_no": "{{case_no}}",\n  "phone": "{{user_identifier}}",\n  "last4": "{{last4}}",\n  "note": "{{note}}",\n  "reopen": false\n}`, reads: "say_hi / say_en" },
    { name: "on_end hook", when: lang === "hi" ? "कॉल ख़त्म होने पर (उपयोग और खर्च की गिनती के लिए)" : "When the call ends (for usage and cost tracking)", route: "call-ended", body: `{\n  "interaction_id": "{{interaction_id}}",\n  "duration_sec": "{{call_length}}",\n  "transcript": "{{call_transcript}}"\n}`, reads: "—" },
  ];
  return (
    <>
      <div className="page-head"><div><h1>{t("ag_title")}</h1><p>{lang === "hi" ? "ये 3 कदम एक बार करने हैं। इसके बाद कॉल पर बोली गई शिकायतें अपने आप यहाँ दिखेंगी।" : "Do these 3 steps once. After that, complaints spoken on calls appear here automatically."}</p></div></div>

      <section className="panel">
        <h2>1. {t("ag_key")}</h2>
        {prefix === undefined ? <Spinner /> : (<>
          <p>{prefix ? <>{lang === "hi" ? "चालू कुंजी:" : "Active key:"} <code>{prefix}…</code>{last ? ` · ${lang === "hi" ? "आख़िरी इस्तेमाल" : "last used"} ${new Date(last).toLocaleString(lang === "hi" ? "hi-IN" : "en-IN")}` : ` · ${lang === "hi" ? "अभी तक इस्तेमाल नहीं हुई" : "not used yet"}`}</> : (lang === "hi" ? "कोई चालू कुंजी नहीं है।" : "No active key.")}</p>
          {newKey && <Secret label={t("ag_key")} value={newKey} help={t("ag_key_once")} />}
          <button className="btn ghost" onClick={() => setAsk(true)}>{t("ag_rotate")}</button>
        </>)}
        <Secret label={t("ag_url")} value={AGENT_API_URL} />
      </section>

      <section className="panel" style={{ marginTop: "1rem" }}>
        <h2>2. {t("ag_tools")}</h2>
        <p className="hint">{lang === "hi" ? "Sarvam में Agent → Tools → API tool जोड़ें। Method: POST. Header में नीचे दी गई कुंजी लगाएँ। Allowlist में Sarvam के IP 4.213.167.70 और 35.154.84.150 हैं; हमारा API सब जगह से खुला है, कुंजी से सुरक्षित है।" : "In Sarvam: Agent → Tools → add an API tool. Method POST. Use the header below. Sarvam's IPs are 4.213.167.70 and 35.154.84.150; our API is open to all and protected by the key."}</p>
        <pre className="code">{hdr}</pre>
        {tools.map((x) => (
          <details key={x.name} style={{ margin: ".6rem 0" }}>
            <summary style={{ cursor: "pointer", fontWeight: 700, minHeight: 40, display: "flex", alignItems: "center" }}>{x.name} <span className="hint" style={{ margin: "0 0 0 .6rem" }}>— {x.when}</span></summary>
            <pre className="code">POST {AGENT_API_URL}/{x.route}{"\n"}{x.body}</pre>
            <p className="hint">{lang === "hi" ? "एजेंट को यह बोलना है:" : "The agent should speak:"} {x.reads}</p>
          </details>
        ))}
      </section>

      <section className="panel" style={{ marginTop: "1rem" }}>
        <h2>3. {lang === "hi" ? "एजेंट का निर्देश (प्रॉम्प्ट)" : "Agent instructions (prompt)"}</h2>
        <p>{lang === "hi" ? `प्रॉम्प्ट में नाम "${me?.tenant?.settings?.agent_name ?? ""}" और पंचायत "${me?.tenant?.name ?? ""}" रखें। शिकायत दर्ज होने पर एजेंट केस का नंबर अंक-अंक करके बोले और कॉलर से कहे कि नंबर याद रखें या लिख लें।` : `Use agent name "${me?.tenant?.settings?.agent_name ?? ""}" and panchayat "${me?.tenant?.name ?? ""}" in the prompt. After registering, the agent reads the case number digit by digit and asks the caller to note it.`}</p>
      </section>

      {ask && (<Modal title={t("ag_rotate")} onClose={() => setAsk(false)}>
        <p>{t("ag_rotate_warn")}</p>
        <div className="act-row">
          <button className="btn" disabled={busy} onClick={async () => { setBusy(true); try { const r = await adminApi("rotate_api_key"); setNewKey(r.api_key); await load(); setAsk(false); } catch (e) { toast(`${t("failed")} ${errText(e)}`, "err"); } setBusy(false); }}>{t("confirm")}</button>
          <button className="btn ghost" onClick={() => setAsk(false)}>{t("cancel")}</button>
        </div>
      </Modal>)}
    </>
  );
}
