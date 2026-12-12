import { useEffect, useRef } from "react";

/** Calls `fn` every `ms` while the tab is visible, and again when the tab regains focus. Keeps lists fresh without a manual reload. */
export function useAutoRefresh(fn: () => void | Promise<unknown>, ms = 30000) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    const run = () => { if (document.visibilityState === "visible") void ref.current(); };
    const id = window.setInterval(run, ms);
    document.addEventListener("visibilitychange", run);
    window.addEventListener("focus", run);
    return () => { window.clearInterval(id); document.removeEventListener("visibilitychange", run); window.removeEventListener("focus", run); };
  }, [ms]);
}
