import { CaseRow, isOpen, isOverdue } from "./supabase";

export interface CaseFilters { dept: string; prio: string; who: string; ward: string; src: string; from: string; to: string }
export const EMPTY_FILTERS: CaseFilters = { dept: "", prio: "", who: "", ward: "", src: "", from: "", to: "" };
export type SortKey = "default" | "newest" | "oldest" | "due" | "priority" | "number";

const PRIO: Record<string, number> = { urgent: 0, high: 1, normal: 2, low: 3 };
/** Date strings are yyyy-mm-dd in the user's local time; compare on the local calendar day of created_at. */
const day = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

export function applyFilters(rows: CaseRow[], f: CaseFilters): CaseRow[] {
  return rows.filter((c) =>
    (!f.dept || c.department_id === f.dept) &&
    (!f.prio || c.priority === f.prio) &&
    (!f.who || (f.who === "none" ? !c.assignee_id : c.assignee_id === f.who)) &&
    (!f.ward || c.ward_id === f.ward) &&
    (!f.src || c.source === f.src) &&
    (!f.from || day(c.created_at) >= f.from) &&
    (!f.to || day(c.created_at) <= f.to));
}

export function sortCases(rows: CaseRow[], key: SortKey, tab: string): CaseRow[] {
  const byNew = (a: CaseRow, b: CaseRow) => b.created_at.localeCompare(a.created_at);
  const out = [...rows];
  switch (key) {
    case "newest": return out.sort(byNew);
    case "oldest": return out.sort((a, b) => a.created_at.localeCompare(b.created_at));
    case "number": return out.sort((a, b) => b.case_no - a.case_no);
    case "priority": return out.sort((a, b) => (PRIO[a.priority] ?? 9) - (PRIO[b.priority] ?? 9) || byNew(a, b));
    case "due": return out.sort((a, b) => {
      const ao = isOpen(a.status) ? 0 : 1, bo = isOpen(b.status) ? 0 : 1; if (ao !== bo) return ao - bo;
      return (a.sla_due_at ?? "9").localeCompare(b.sla_due_at ?? "9");
    });
    default: return out.sort((a, b) => {
      if (tab === "open" || tab === "overdue") { const ao = isOverdue(a) ? 0 : 1, bo = isOverdue(b) ? 0 : 1; if (ao !== bo) return ao - bo; }
      return byNew(a, b);
    });
  }
}
