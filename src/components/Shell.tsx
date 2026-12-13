import { FormEvent, useState } from "react";
import { NavLink, Outlet, Link } from "react-router-dom";
import { LayoutDashboard, ListChecks, Inbox, PlusCircle, Users, Settings, PhoneCall, LogOut, Activity, Building2, BarChart3, ScrollText, SlidersHorizontal, ShieldCheck, KeyRound, FileSpreadsheet } from "lucide-react";
import { useAuth } from "../lib/auth";
import { useT } from "../lib/i18n";
import { sb } from "../lib/supabase";
import { Modal, useToast } from "./ui";

export function Logo({ dark }: { dark?: boolean }) {
  const { t } = useT();
  return (
    <span className="brand" style={dark ? { color: "var(--ink)", fontFamily: "var(--head)", fontWeight: 700, display: "inline-flex", gap: ".6rem", alignItems: "center", fontSize: "1.1rem" } : undefined}>
      <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="6" fill="#2F4A8A" /><rect x="4" y="21" width="5" height="7" fill="#fff" /><rect x="10" y="17" width="5" height="11" fill="#fff" /><rect x="16" y="13" width="5" height="15" fill="#fff" /><rect x="22" y="8" width="5" height="20" fill="#fff" /></svg>
      {t("app")}
    </span>
  );
}

function ChangeMyPassword({ onClose }: { onClose: () => void }) {
  const { t } = useT(); const toast = useToast();
  const [pw, setPw] = useState(""); const [pw2, setPw2] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr("");
    if (pw.length < 8) { setErr(t("pw_short")); return; }
    if (pw !== pw2) { setErr(t("pw_mismatch")); return; }
    setBusy(true);
    const { error } = await sb.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) { setErr(error.message); return; }
    toast(t("saved")); onClose();
  }
  return (
    <Modal title={t("change_pw")} onClose={onClose}>
      <form onSubmit={submit}>
        <label className="f"><span>{t("new_password")}</span><input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} minLength={8} required autoFocus /></label>
        <label className="f"><span>{t("confirm_password")}</span><input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} minLength={8} required /></label>
        {err && <div className="errbox" role="alert" style={{ marginBottom: "1rem" }}>{err}</div>}
        <div className="act-row"><button className="btn" disabled={busy}>{t("save_password")}</button><button type="button" className="btn ghost" onClick={onClose}>{t("cancel")}</button></div>
      </form>
    </Modal>
  );
}

type NavDef = { to: string; icon: any; label: string; end?: boolean };

export function Shell({ platform }: { platform?: boolean }) {
  const { me, signOut, can } = useAuth(); const { t, lang, setLang } = useT(); const [pwOpen, setPwOpen] = useState(false);
  const wholeTown = me?.member?.case_scope === "all" && can("dashboard.view");
  let items: NavDef[] = [];
  if (platform) {
    items = [
      { to: "/platform", icon: LayoutDashboard, label: t("pl_overview"), end: true },
      { to: "/platform/tenants", icon: Building2, label: t("pl_tenants") },
      { to: "/platform/usage", icon: BarChart3, label: t("pl_usage") },
      { to: "/platform/health", icon: Activity, label: t("pl_health") },
      { to: "/platform/settings", icon: SlidersHorizontal, label: t("pl_settings") },
      { to: "/platform/audit", icon: ScrollText, label: t("pl_audit") },
    ];
  } else {
    if (!wholeTown) items.push({ to: "/", icon: Inbox, label: t("nav_mine"), end: true });
    else items.push({ to: "/", icon: LayoutDashboard, label: t("nav_dashboard"), end: true });
    items.push({ to: "/cases", icon: ListChecks, label: t("nav_all") });
    if (can("case.create")) items.push({ to: "/new", icon: PlusCircle, label: t("nav_new") });
    if (can("dashboard.view")) items.push({ to: "/reports", icon: FileSpreadsheet, label: t("nav_reports") });
    if (can("team.manage")) items.push({ to: "/team", icon: Users, label: t("nav_team") });
    if (can("roles.manage")) items.push({ to: "/roles", icon: ShieldCheck, label: t("nav_roles") });
    if (can("settings.manage")) {
      items.push({ to: "/agent", icon: PhoneCall, label: t("nav_agent") });
      items.push({ to: "/settings", icon: Settings, label: t("nav_settings") });
    }
  }
  const tabItems = items.slice(0, 5);
  const orgName = platform ? "Samadhan Desk · Platform" : (lang === "hi" ? (me?.tenant?.name_hi || me?.tenant?.name) : me?.tenant?.name);
  const roleLabel = platform ? "Platform admin" : (lang === "hi" ? me?.member?.role_name_hi : me?.member?.role_name_en) ?? "";
  return (
    <div className="shell">
      <header className="top">
        <Link to={platform ? "/platform" : "/"} className="brand"><Logo dark /></Link>
        <div className="who"><strong>{orgName}</strong><small>{me?.member?.full_name ?? ""} {roleLabel && `· ${roleLabel}`}</small></div>
        <button className="lang" onClick={() => setLang(lang === "hi" ? "en" : "hi")} aria-label="Language">{lang === "hi" ? "EN" : "हिं"}</button>
        <button className="out" onClick={() => setPwOpen(true)} aria-label={t("change_pw")} title={t("change_pw")}><KeyRound size={20} /></button>
        <button className="out" onClick={signOut} aria-label={t("signout")}><LogOut size={20} /></button>
      </header>
      {pwOpen && <ChangeMyPassword onClose={() => setPwOpen(false)} />}
      {!platform && me?.tenant?.is_demo && <div className="demo-ribbon">{lang === "hi" ? "डेमो — सारी जानकारी काल्पनिक है" : "Demo — all data is fictional"}</div>}
      <div className="body">
        <nav className="side" aria-label="Main">
          {items.map((i) => (<NavLink key={i.to} to={i.to} end={i.end} className={({ isActive }) => `nav-item ${isActive ? "on" : ""}`}><i.icon size={20} />{i.label}</NavLink>))}
        </nav>
        <main><Outlet /></main>
      </div>
      <nav className="tabbar" aria-label="Main">
        {tabItems.map((i) => (<NavLink key={i.to} to={i.to} end={i.end} className={({ isActive }) => (isActive ? "on" : "")}><i.icon size={22} /><span>{i.label}</span></NavLink>))}
      </nav>
    </div>
  );
}
