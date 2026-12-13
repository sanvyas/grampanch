import { createContext, useContext, useState, useCallback, ReactNode, useEffect } from "react";
import { STATUSES, Status, CaseRow, isOverdue } from "../lib/supabase";
import { useT } from "../lib/i18n";
import { Check } from "lucide-react";

/* ---------- toast ---------- */
const ToastCtx = createContext<(msg: string, kind?: "ok" | "err") => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<{ id: number; msg: string; kind: string }[]>([]);
  const push = useCallback((msg: string, kind: "ok" | "err" = "ok") => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, msg, kind }]);
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), kind === "err" ? 7000 : 3500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((i) => (<div key={i.id} className={`toast ${i.kind}`}>{i.msg}</div>))}
      </div>
    </ToastCtx.Provider>
  );
}

/* ---------- status band: five printed blocks, filled up to the current stage ---------- */
export function StatusBand({ status, overdue, compact }: { status: Status; overdue?: boolean; compact?: boolean }) {
  const { t } = useT();
  const idx = STATUSES.indexOf(status);
  return (
    <div className={`band ${compact ? "compact" : ""}`} role="img" aria-label={t(`s_${status}`)}>
      {STATUSES.map((s, i) => (
        <div key={s} className={`blk ${i <= idx ? "on" : ""} ${i === idx ? "now" : ""} st-${s} ${i === idx && overdue ? "late" : ""}`}>
          {!compact && <span className="blk-label">{t(`s_${s}`)}</span>}
        </div>
      ))}
    </div>
  );
}

export function StatusChip({ status }: { status: Status }) {
  const { t } = useT();
  return <span className={`chip st-${status}`}>{t(`s_${status}`)}</span>;
}
export function PriorityMark({ p }: { p: string }) {
  const { t } = useT();
  if (p === "normal") return null;
  return <span className={`pri pri-${p}`}>{t(`p_${p}`)}</span>;
}
export function DueMark({ c }: { c: Pick<CaseRow, "status" | "sla_due_at"> }) {
  const { t, lang } = useT();
  if (!c.sla_due_at || !(c.status === "new" || c.status === "assigned" || c.status === "in_progress")) return null;
  const late = isOverdue(c);
  const d = new Date(c.sla_due_at).toLocaleDateString(lang === "hi" ? "hi-IN" : "en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
  return <span className={late ? "due late" : "due"}>{late ? `${t("overdue")} · ${d}` : `${t("due")} ${d}`}</span>;
}

/* ---------- misc ---------- */
export function Spinner({ label }: { label?: string }) {
  const { t } = useT();
  return <div className="spin" role="status"><span className="spin-dot" /> {label ?? t("loading")}</div>;
}
export function Empty({ children }: { children: ReactNode }) { return <p className="empty">{children}</p>; }
export function ErrorBox({ msg, onRetry }: { msg: string; onRetry?: () => void }) {
  const { t } = useT();
  return <div className="errbox" role="alert"><p>{t("failed")} {msg}</p>{onRetry && <button className="btn ghost" onClick={onRetry}>{t("retry")}</button>}</div>;
}

export function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

export function Secret({ label, value, help }: { label: string; value: string; help?: string }) {
  const { t } = useT(); const [c, setC] = useState(false);
  return (
    <div className="secret">
      <div className="secret-l">{label}</div>
      <code>{value}</code>
      <button className="btn ghost" onClick={async () => { await navigator.clipboard?.writeText(value); setC(true); setTimeout(() => setC(false), 2000); }}>
        {c ? <><Check size={16} /> {t("copied")}</> : t("copy")}
      </button>
      {help && <p className="hint">{help}</p>}
    </div>
  );
}

export const errText = (e: unknown) => {
  const m = (e as any)?.message ?? String(e);
  const map: Record<string, string> = {
    not_allowed: "आपके पास इसकी अनुमति नहीं है / You do not have permission", forbidden: "आपके पास इसकी अनुमति नहीं है / You do not have permission",
    email_exists: "यह ईमेल पहले से इस्तेमाल में है / This email is already in use", invalid_email: "ईमेल सही नहीं है / Email is not valid",
    department_required: "कर्मचारी के लिए विभाग चुनना ज़रूरी है / Staff need a department", slug_taken: "यह छोटा नाम पहले से लिया जा चुका है / This short name is taken",
    role_too_powerful: "यह भूमिका आपसे ज़्यादा अधिकार वाली है / This role has more access than you have", last_admin: "कम से कम एक प्रशासक चालू रहना ज़रूरी है / At least one admin must stay active",
    cannot_change_self: "आप अपनी भूमिका या खाता खुद नहीं बदल सकते / You cannot change your own role or account", role_in_use: "इस भूमिका में अभी लोग हैं / People still have this role",
    preset_locked: "तैयार भूमिका बदली नहीं जा सकती / Built-in roles cannot be changed", role_name_taken: "इस नाम की भूमिका पहले से है / A role with this name already exists",
    members_need_department: "इस भूमिका के कुछ लोगों का विभाग तय नहीं है / Some people in this role have no department", invalid_permission: "अनुमति सही नहीं है / Invalid permission",
    platform_can_reset_admins_only: "प्लेटफ़ॉर्म सिर्फ़ पंचायत प्रशासक का पासवर्ड बदल सकता है / Platform can reset panchayat admins only", department_not_found: "विभाग नहीं मिला / Department not found",
    note_required: "कारण या टिप्पणी लिखना ज़रूरी है / A note is required", invalid_transition: "इस स्थिति में यह बदलाव नहीं हो सकता, पेज ताज़ा करें / This change is not possible from the current status, refresh the page",
    invite_email_failed: "ईमेल नहीं जा सका / The email could not be sent", invite_link_failed: "लिंक नहीं बन सका / Could not make the link", invite_not_pending: "इस व्यक्ति का निमंत्रण बाकी नहीं है / No invitation is pending for this person",
    demo_account_locked: "डेमो खाते बदले नहीं जा सकते / Demo accounts cannot be changed",
    rate_limited: "अभी बहुत अनुरोध हैं, थोड़ी देर बाद कोशिश करें / Too many requests, try again shortly",
    invalid_role: "भूमिका सही नहीं है / Invalid role", invalid_scope: "दायरा सही नहीं है / Invalid scope", not_found: "नहीं मिला / Not found",
    invalid_slug: "छोटा नाम 3-40 अक्षर: a-z, 0-9, - / Short name: 3–40 chars, a-z 0-9 -", name_required: "नाम ज़रूरी है / Name is required",
  };
  return map[m] ?? m;
};
