import { createClient } from "@supabase/supabase-js";

export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;
const KEY = import.meta.env.VITE_SUPABASE_KEY as string;

export const sb = createClient(SUPABASE_URL, KEY, {
  auth: { persistSession: true, autoRefreshToken: true, storage: window.localStorage },
});

export const AGENT_API_URL = `${SUPABASE_URL}/functions/v1/agent-api`;

/** Calls the admin edge function with the signed-in user's token. */
export async function adminApi<T = any>(action: string, body: Record<string, unknown> = {}): Promise<T> {
  const { data } = await sb.auth.getSession();
  const token = data.session?.access_token;
  const r = await fetch(`${SUPABASE_URL}/functions/v1/admin-api`, {
    method: "POST",
    headers: { "content-type": "application/json", apikey: KEY, authorization: `Bearer ${token ?? ""}` },
    body: JSON.stringify({ action, ...body }),
  });
  const j = await r.json().catch(() => ({ ok: false, error: "network_error" }));
  if (!j.ok) throw new Error(j.error ?? "server_error");
  return j as T;
}

export type Role = "tenant_admin" | "supervisor" | "officer" | "viewer";
export type CaseScope = "all" | "department" | "assigned";
export type StatusScope = "any" | "own";
export interface RoleDef { id: string; key: string | null; name_en: string; name_hi: string; is_preset: boolean; legacy_key: Role; case_scope: CaseScope; status_scope: StatusScope; permissions: string[] }
export const PERMS = ["case.create", "case.comment", "case.status", "case.reopen_close", "case.assign", "case.phone", "assignable", "receives_cases", "dashboard.view", "team.manage", "roles.manage", "settings.manage"] as const;
export type Status = "new" | "assigned" | "in_progress" | "resolved" | "closed";
export const STATUSES: Status[] = ["new", "assigned", "in_progress", "resolved", "closed"];

export interface Me {
  user_id: string;
  is_platform_admin: boolean;
  blocked: boolean;
  member: null | { user_id: string; tenant_id: string; role: Role; role_id: string; department_id: string | null; full_name: string; phone: string | null; active: boolean; must_change_password: boolean;
    perms: string[]; case_scope: CaseScope; status_scope: StatusScope; role_name_en: string; role_name_hi: string };
  tenant: null | { id: string; slug: string; name: string; name_hi: string | null; state: string | null; district: string | null; block: string | null; status: string; is_demo: boolean; settings: Record<string, any> };
}

export interface CaseRow {
  id: string; case_no: number; title: string; description: string | null; status: Status; priority: "urgent" | "high" | "normal" | "low";
  department_id: string | null; category_id: string | null; ward_id: string | null; assignee_id: string | null;
  reporter_name: string | null; reporter_phone_masked: string | null; location_text: string | null; sla_due_at: string | null;
  created_at: string; updated_at: string; source: string; escalation_level: number; resolution_note: string | null; reopened_count: number;
  resolved_at: string | null;
}
export const CASE_COLS =
  "id,case_no,title,description,status,priority,department_id,category_id,ward_id,assignee_id,reporter_name,reporter_phone_masked,location_text,sla_due_at,created_at,updated_at,source,escalation_level,resolution_note,reopened_count,resolved_at";

export const isOpen = (s: Status) => s === "new" || s === "assigned" || s === "in_progress";
export const isOverdue = (c: Pick<CaseRow, "status" | "sla_due_at">) => isOpen(c.status) && !!c.sla_due_at && new Date(c.sla_due_at).getTime() < Date.now();
