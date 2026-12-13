import { FormEvent, useEffect, useState } from "react";
import { sb } from "../lib/supabase";
import { useT } from "../lib/i18n";
import { useAuth } from "../lib/auth";
import { Logo } from "../components/Shell";

const DEMO_ON = import.meta.env.VITE_DEMO_LOGIN === "1";
const DEMO_DOMAIN = (import.meta.env.VITE_DEMO_DOMAIN as string) || "jawas-gp.demo";
const DEMO_PW = "Samadhan@2026";
const DEMO_USERS: [string, string, string][] = [
  ["gvo", "सुपरवाइज़र (सब देखता है)", "Supervisor (sees all)"],
  ["sarpanch", "सरपंच (सिर्फ़ देखें)", "Sarpanch (view only)"],
  ["electrician", "बिजली मिस्त्री", "Electrician"],
  ["water", "जल सहायक", "Water assistant"],
];

export function Login() {
  const { t, lang, setLang } = useT();
  const [email, setEmail] = useState(""); const [pw, setPw] = useState("");
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false); const [sent, setSent] = useState(false);

  // An expired or already-used invite/reset link comes back as #error_code=otp_expired in the address.
  useEffect(() => {
    const h = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const code = h.get("error_code") ?? h.get("error");
    if (code) { setErr(code === "otp_expired" || code === "access_denied" ? t("link_expired") : t("link_error")); history.replaceState(null, "", window.location.pathname); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function sendReset(ev: FormEvent) {
    ev.preventDefault(); setBusy(true); setErr("");
    await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin });
    setBusy(false); setSent(true); // same answer whether or not the email exists
  }

  async function go(e: string, p: string) {
    setBusy(true); setErr("");
    const { error } = await sb.auth.signInWithPassword({ email: e.trim(), password: p });
    if (error) setErr(t("bad_login"));
    setBusy(false);
  }
  const submit = (ev: FormEvent) => { ev.preventDefault(); go(email, pw); };

  return (
    <div className="login">
      <section className="login-art" aria-hidden="false">
        <div className="bigband" aria-hidden="true"><i /><i /><i /><i /><i /></div>
        <h1>{t("app")}</h1>
        <p>{lang === "hi" ? "गाँव की हर शिकायत का नंबर, ज़िम्मेदार और समय-सीमा। फ़ोन पर बोली गई बात सीधे यहाँ दर्ज होती है।" : "Every village complaint gets a number, an owner and a deadline. What people say on the phone lands here directly."}</p>
      </section>
      <section className="login-form">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.2rem" }}>
          <Logo dark />
          <button className="btn ghost sm" onClick={() => setLang(lang === "hi" ? "en" : "hi")}>{lang === "hi" ? "English" : "हिन्दी"}</button>
        </div>
        {forgot ? (<>
          <h2 style={{ marginBottom: ".4rem" }}>{t("forgot_title")}</h2>
          <p className="hint" style={{ marginBottom: "1rem" }}>{t("forgot_help")}</p>
          {sent ? <div className="note-info" role="status" style={{ marginBottom: "1rem" }}>{t("forgot_done")}</div> : (
            <form onSubmit={sendReset}>
              <label className="f"><span>{t("email")}</span><input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus /></label>
              <button className="btn block" disabled={busy}>{t("forgot_send")}</button>
            </form>)}
          <button type="button" className="btn ghost block" style={{ marginTop: ".8rem" }} onClick={() => { setForgot(false); setSent(false); setErr(""); }}>{t("back_signin")}</button>
        </>) : (<>
        <h2 style={{ marginBottom: ".4rem" }}>{t("signin")}</h2>
        <p className="hint" style={{ marginBottom: "1rem" }}>{t("signin_help")}</p>
        {err && <div className="errbox" role="alert" style={{ marginBottom: "1rem" }}>{err}</div>}
        <form onSubmit={submit}>
          <label className="f"><span>{t("email")}</span><input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
          <label className="f"><span>{t("password")}</span><input type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} required /></label>
          <button className="btn block" disabled={busy}>{t("signin")}</button>
          <button type="button" className="btn ghost block" style={{ marginTop: ".6rem" }} onClick={() => { setForgot(true); setErr(""); }}>{t("forgot")}</button>
        </form></>)}
        {DEMO_ON && (
          <div className="demo-box">
            <p className="hint" style={{ marginTop: 0 }}>{t("demo_login")}</p>
            <div className="seg">
              {DEMO_USERS.map(([u, hi, en]) => (<button key={u} disabled={busy} onClick={() => go(`${u}@${DEMO_DOMAIN}`, DEMO_PW)}>{lang === "hi" ? hi : en}</button>))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

export function ChangePassword() {
  const { t } = useT(); const { refresh, signOut, recovery, endRecovery } = useAuth();
  const [pw, setPw] = useState(""); const [pw2, setPw2] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr("");
    if (pw.length < 8) { setErr(t("pw_short")); return; }
    if (pw !== pw2) { setErr(t("pw_mismatch")); return; }
    setBusy(true);
    const { error } = await sb.auth.updateUser({ password: pw });
    if (error) { setErr(error.message); setBusy(false); return; }
    const r = await sb.rpc("member_password_changed");
    if (r.error && !recovery) { setErr(r.error.message); setBusy(false); return; }
    endRecovery(); await refresh(); setBusy(false);
  }
  return (
    <div className="login">
      <section className="login-form">
        <Logo dark />
        <h2 style={{ margin: "1.4rem 0 .4rem" }}>{t("set_password")}</h2>
        <p className="hint" style={{ marginBottom: "1rem" }}>{t("set_password_help")}</p>
        <form onSubmit={submit}>
          <label className="f"><span>{t("new_password")}</span><input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} minLength={8} required autoFocus /></label>
          <label className="f"><span>{t("confirm_password")}</span><input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} minLength={8} required /></label>
          {err && <div className="errbox" role="alert" style={{ marginBottom: "1rem" }}>{err}</div>}
          <div className="act-row"><button className="btn" disabled={busy}>{t("save_password")}</button><button type="button" className="btn ghost" onClick={signOut}>{t("signout")}</button></div>
        </form>
      </section>
    </div>
  );
}
