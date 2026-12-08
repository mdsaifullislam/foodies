import { ProtectedRoute } from '@/components/rbac/CanAccess';
import { PermissionGuard } from '@/components/rbac/PermissionGuard';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const access = await ProtectedRoute('dashboard.view');
  return (
    <div>
      <h1>Dashboard</h1>
      <div className="card">
        <p>Signed in as user #{access.userId}. You hold <strong>{access.permissions.size}</strong> effective permissions across {access.allBranches ? 'all branches' : `${access.branchIds.length} branch(es)`}.</p>
        <p className="muted">Permissions are enforced on the server for every API route and mutation — hiding a button is never the security boundary.</p>
      </div>
      <div className="grid">
        <div className="card"><h3>POS</h3><PermissionGuard permission="pos.access" fallback={<p className="muted">No POS access.</p>}><a className="btn" href="/api/pos/orders">POS API (POST orders)</a></PermissionGuard></div>
        <div className="card"><h3>Reports</h3><PermissionGuard permission="reports.view" fallback={<p className="muted">Financial reports are hidden for your role.</p>}><p>Reports available to your role.</p></PermissionGuard></div>
        <div className="card"><h3>Roles</h3><PermissionGuard permission="roles.view" fallback={<p className="muted">No role access.</p>}><a className="btn" href="/admin/roles">Open permission matrix</a></PermissionGuard></div>
      </div>
    </div>
  );
}
