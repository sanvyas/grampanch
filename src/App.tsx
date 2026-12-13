import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./lib/auth";
import { useT } from "./lib/i18n";
import { Spinner } from "./components/ui";
import { Shell } from "./components/Shell";
import { Login, ChangePassword } from "./pages/Auth";
import { CaseList, CaseDetail, NewCase } from "./pages/Cases";
import { Dashboard } from "./pages/Dashboard";
import { Team } from "./pages/Team";
import { Reports } from "./pages/Reports";
import { Roles } from "./pages/Roles";
import { SettingsPage, AgentPage } from "./pages/Settings";
import { PlatformOverview, PlatformTenants, PlatformUsage, PlatformHealth, PlatformSettings, PlatformAudit } from "./pages/Platform";

function Notice({ msg }: { msg: string }) {
  const { signOut } = useAuth(); const { t } = useT();
  return (<div className="login"><section className="login-form"><div className="errbox" role="alert">{msg}</div><div className="act-row"><button className="btn" onClick={signOut}>{t("signout")}</button></div></section></div>);
}

export default function App() {
  const { ready, session, me, can, recovery } = useAuth(); const { t } = useT();
  if (!ready) return <div style={{ padding: "3rem 1rem" }}><Spinner /></div>;
  if (!session) return <Login />;
  if (!me) return <Notice msg={t("no_access")} />;
  if (recovery) return <ChangePassword />;
  if (me.is_platform_admin) {
    return (
      <Routes>
        <Route element={<Shell platform />}>
          <Route path="/platform" element={<PlatformOverview />} />
          <Route path="/platform/tenants" element={<PlatformTenants />} />
          <Route path="/platform/usage" element={<PlatformUsage />} />
          <Route path="/platform/health" element={<PlatformHealth />} />
          <Route path="/platform/settings" element={<PlatformSettings />} />
          <Route path="/platform/audit" element={<PlatformAudit />} />
        </Route>
        <Route path="*" element={<Navigate to="/platform" replace />} />
      </Routes>
    );
  }
  if (!me.member) return <Notice msg={t("no_access")} />;
  if (me.blocked) return <Notice msg={t("blocked")} />;
  if (me.member.must_change_password) return <ChangePassword />;
  const wholeTown = me.member.case_scope === "all" && can("dashboard.view");
  return (
    <Routes>
      <Route element={<Shell />}>
        <Route index element={wholeTown ? <Dashboard /> : <CaseList mine />} />
        <Route path="/cases" element={<CaseList />} />
        <Route path="/cases/:id" element={<CaseDetail />} />
        {can("case.create") && <Route path="/new" element={<NewCase />} />}
        {can("team.manage") && <Route path="/team" element={<Team />} />}
        {can("roles.manage") && <Route path="/roles" element={<Roles />} />}
        {can("dashboard.view") && <Route path="/reports" element={<Reports />} />}
        {can("settings.manage") && <Route path="/agent" element={<AgentPage />} />}
        {can("settings.manage") && <Route path="/settings" element={<SettingsPage />} />}
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
