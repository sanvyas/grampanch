import { createContext, useContext, useEffect, useState, useCallback, ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { sb, Me, RoleDef } from "./supabase";

interface Dept { id: string; code: string; name_en: string; name_hi: string }
interface Cat { id: string; code: string; department_id: string | null; name_en: string; name_hi: string; sla_hours: number; active: boolean }
interface Ward { id: string; name_en: string; name_hi: string; sort: number }
interface Person { user_id: string; full_name: string; role: string; role_id: string; department_id: string | null; active: boolean; phone: string | null; must_change_password: boolean; invite_pending: boolean }
export interface Refs { depts: Dept[]; cats: Cat[]; wards: Ward[]; people: Person[]; roles: RoleDef[] }

interface AuthCtx {
  session: Session | null; me: Me | null; can: (perm: string) => boolean; ready: boolean; recovery: boolean; endRecovery: () => void; refs: Refs; refresh: () => Promise<void>; reloadRefs: () => Promise<void>;
  signOut: () => Promise<void>;
}
const Ctx = createContext<AuthCtx>(null as unknown as AuthCtx);
const emptyRefs: Refs = { depts: [], cats: [], wards: [], people: [], roles: [] };

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [ready, setReady] = useState(false);
  const [recovery, setRecovery] = useState(false);
  const [refs, setRefs] = useState<Refs>(emptyRefs);

  const reloadRefs = useCallback(async () => {
    const [d, c, w, p, r] = await Promise.all([
      sb.from("departments").select("id,code,name_en,name_hi").eq("active", true).order("name_en"),
      sb.from("categories").select("id,code,department_id,name_en,name_hi,sla_hours,active").eq("active", true).order("name_en"),
      sb.from("wards").select("id,name_en,name_hi,sort").order("sort"),
      sb.from("members").select("user_id,full_name,role,role_id,department_id,active,phone,must_change_password,invite_pending").order("full_name"),
      sb.from("roles").select("id,key,name_en,name_hi,is_preset,legacy_key,case_scope,status_scope,permissions").order("created_at"),
    ]);
    setRefs({ depts: (d.data ?? []) as Dept[], cats: (c.data ?? []) as Cat[], wards: (w.data ?? []) as Ward[], people: (p.data ?? []) as Person[], roles: (r.data ?? []) as RoleDef[] });
  }, []);

  const refresh = useCallback(async () => {
    const { data: s } = await sb.auth.getSession();
    setSession(s.session);
    if (!s.session) { setMe(null); setRefs(emptyRefs); setReady(true); return; }
    const { data, error } = await sb.rpc("me");
    const m = error ? null : (data as Me);
    setMe(m);
    if (m?.member && !m.blocked) await reloadRefs();
    setReady(true);
  }, [reloadRefs]);

  useEffect(() => {
    (async () => {
      // A shared invitation link carries a one-time token in the address. Redeem it, then clean the address.
      const q = new URLSearchParams(window.location.search); const tok = q.get("invite_token");
      if (tok) {
        const { error } = await sb.auth.verifyOtp({ token_hash: tok, type: "invite" });
        history.replaceState(null, "", window.location.pathname + (error ? "#error_code=otp_expired" : ""));
      }
      refresh();
    })();
    const { data: sub } = sb.auth.onAuthStateChange((ev) => { if (ev === "PASSWORD_RECOVERY") setRecovery(true); if (ev === "SIGNED_IN" || ev === "SIGNED_OUT" || ev === "USER_UPDATED") refresh(); });
    return () => sub.subscription.unsubscribe();
  }, [refresh]);

  // Every screen asks "can I?" here. The answer comes from the person's role (server-enforced as well).
  const can = useCallback((perm: string) => {
    const m = me?.member; if (!m || me.blocked) return false;
    return !!m.perms?.includes(perm);
  }, [me]);
  const signOut = async () => { setRecovery(false); await sb.auth.signOut(); setMe(null); setSession(null); };
  return <Ctx.Provider value={{ session, me, can, ready, recovery, endRecovery: () => setRecovery(false), refs, refresh, reloadRefs, signOut }}>{children}</Ctx.Provider>;
}
export const useAuth = () => useContext(Ctx);

