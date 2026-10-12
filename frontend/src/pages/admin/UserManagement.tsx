import AppLayout from "../../components/layout/AppLayout";
import PageContainer from "../../components/layout/PageContainer";
import UsersPage from "./UsersPage";
import RolesPage from "./RolesPage";
import SignInConfigurationPage from "./SignInConfigurationPage";
import { Link, useSearchParams } from "react-router-dom";

export default function UserManagement() {
  const [params] = useSearchParams();
  const view = params.get('view') ?? 'users';
  const tabs = [
    ['users', 'Users', 'Manage accounts', 'Create accounts, assign roles, and review account status.'],
    ['roles', 'Roles & permissions', 'Define access', 'Manage role permissions for each operational responsibility.'],
    ['sign-in', 'Organization sign-in', 'Configure sign-in', 'Connect Microsoft Entra ID, Windows integrated sign-in, or LDAP.'],
  ];
  const selected = tabs.find(tab => tab[0] === view) ?? tabs[0];
  return <AppLayout><PageContainer title="Identity & Access">
    <nav className="admin-local-nav" aria-label="Identity and access sections">
      {tabs.map(tab => <Link key={tab[0]} to={`/admin/users?view=${tab[0]}`} aria-current={selected[0] === tab[0] ? 'page' : undefined}>{tab[1]}</Link>)}
    </nav>
    <section className="admin-panel">
      <h2 className="admin-panel-heading">{selected[2]}</h2>
      <p className="admin-panel-description">{selected[3]}</p>
      {selected[0] === 'sign-in' ? <SignInConfigurationPage /> : selected[0] === 'roles' ? <RolesPage /> : <UsersPage />}
    </section>
  </PageContainer></AppLayout>;
}
