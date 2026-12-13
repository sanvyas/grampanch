import { CaseRow, isOverdue } from "./supabase";

export interface ReportCtx { lang: "hi" | "en"; dept: (id?: string | null) => string; cat: (id?: string | null) => string; ward: (id?: string | null) => string; person: (id?: string | null) => string; status: (s: string) => string; prio: (p: string) => string; source: (s: string) => string; yes: string; no: string }
export interface ReportCol { key: string; hi: string; en: string; width: number; kind?: "date" | "num"; def: boolean; get: (c: CaseRow, x: ReportCtx) => string | number | Date | null }

const d = (v?: string | null) => (v ? new Date(v) : null);
export const REPORT_COLS: ReportCol[] = [
  { key: "case_no", hi: "केस नंबर", en: "Case no.", width: 11, kind: "num", def: true, get: (c) => c.case_no },
  { key: "title", hi: "शिकायत", en: "Complaint", width: 38, def: true, get: (c) => c.title },
  { key: "description", hi: "विवरण", en: "Details", width: 50, def: false, get: (c) => c.description ?? "" },
  { key: "status", hi: "स्थिति", en: "Status", width: 16, def: true, get: (c, x) => x.status(c.status) },
  { key: "priority", hi: "प्राथमिकता", en: "Priority", width: 13, def: true, get: (c, x) => x.prio(c.priority) },
  { key: "department", hi: "विभाग", en: "Department", width: 20, def: true, get: (c, x) => x.dept(c.department_id) },
  { key: "category", hi: "प्रकार", en: "Type", width: 24, def: false, get: (c, x) => x.cat(c.category_id) },
  { key: "ward", hi: "वार्ड", en: "Ward", width: 14, def: true, get: (c, x) => x.ward(c.ward_id) },
  { key: "location", hi: "जगह", en: "Location", width: 28, def: false, get: (c) => c.location_text ?? "" },
  { key: "assignee", hi: "ज़िम्मेदार", en: "Assigned to", width: 22, def: true, get: (c, x) => x.person(c.assignee_id) },
  { key: "reporter", hi: "शिकायतकर्ता", en: "Complainant", width: 22, def: false, get: (c) => c.reporter_name ?? "" },
  { key: "phone", hi: "फ़ोन (छुपा हुआ)", en: "Phone (masked)", width: 16, def: false, get: (c) => c.reporter_phone_masked ?? "" },
  { key: "source", hi: "कहाँ से आया", en: "Source", width: 16, def: false, get: (c, x) => x.source(c.source) },
  { key: "created", hi: "दर्ज हुआ", en: "Registered on", width: 18, kind: "date", def: true, get: (c) => d(c.created_at) },
  { key: "due", hi: "समय-सीमा", en: "Due by", width: 18, kind: "date", def: true, get: (c) => d(c.sla_due_at) },
  { key: "overdue", hi: "समय निकला?", en: "Overdue?", width: 12, def: false, get: (c, x) => (isOverdue(c) ? x.yes : x.no) },
  { key: "resolved", hi: "हल हुआ", en: "Resolved on", width: 18, kind: "date", def: false, get: (c) => d(c.resolved_at) },
  { key: "hours", hi: "हल होने में घंटे", en: "Hours to resolve", width: 14, kind: "num", def: false, get: (c) => (c.resolved_at ? Math.round(((new Date(c.resolved_at).getTime() - new Date(c.created_at).getTime()) / 3600000) * 10) / 10 : null) },
  { key: "note", hi: "समाधान का विवरण", en: "Resolution note", width: 40, def: false, get: (c) => c.resolution_note ?? "" },
  { key: "reopened", hi: "कितनी बार फिर खुला", en: "Times reopened", width: 12, kind: "num", def: false, get: (c) => c.reopened_count },
  { key: "escalation", hi: "बढ़ाया गया स्तर", en: "Escalation level", width: 12, kind: "num", def: false, get: (c) => c.escalation_level },
];

const pad = (n: number) => String(n).padStart(2, "0");
export const fmtCell = (v: string | number | Date | null, lang: "hi" | "en") =>
  v == null ? "" : v instanceof Date ? `${pad(v.getDate())}-${pad(v.getMonth() + 1)}-${v.getFullYear()} ${pad(v.getHours())}:${pad(v.getMinutes())}` : String(v);

export const toCsv = (head: string[], rows: (string | number | Date | null)[][], lang: "hi" | "en") => {
  const esc = (s: string) => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  return "﻿" + [head, ...rows.map((r) => r.map((v) => fmtCell(v, lang)))].map((r) => r.map(esc).join(",")).join("\r\n");
};

export const download = (blob: Blob, name: string) => {
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
};
