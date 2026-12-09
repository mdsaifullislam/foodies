import { ProtectedRoute } from '@/components/rbac/CanAccess';
import { PermissionGuard } from '@/components/rbac/PermissionGuard';
import { prisma } from '@/lib/prisma';
import { branchScopeWhere } from '@/lib/rbac/engine';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const access = await ProtectedRoute('dashboard.view');
  const s = branchScopeWhere(access);
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const [todayOrders, pendingKitchen, inv, recent, expenseToday] = await Promise.all([
    prisma.order.findMany({ where: { ...s, createdAt: { gte: start }, status: { notIn: ['CANCELLED', 'PENDING_APPROVAL'] } }, select: { total: true, paymentStatus: true } }),
    prisma.order.count({ where: { ...s, status: { in: ['CONFIRMED', 'PREPARING'] } } }),
    prisma.inventoryItem.findMany({ where: s }),
    prisma.order.findMany({ where: s, include: { items: true }, orderBy: { createdAt: 'desc' }, take: 8 }),
    prisma.expense.aggregate({ where: { ...s, spentAt: { gte: start } }, _sum: { amount: true } }),
  ]);
  const lowStock = inv.filter((i) => i.quantity <= i.reorderLevel);
  const todaySales = todayOrders.filter((o) => o.paymentStatus === 'PAID').reduce((sum, o) => sum + Number(o.total), 0);
  const modules: [string, string, string][] = [
    ['pos.access', '/pos', 'POS Terminal'], ['orders.view', '/orders', 'Orders'], ['kitchen.view', '/kitchen', 'Kitchen Display'],
    ['products.view', '/products', 'Products & Menu'], ['inventory.view', '/inventory', 'Inventory & Purchases'], ['customers.view', '/customers', 'Customers'],
    ['tables.view', '/tables', 'Tables'], ['finance.view', '/finance', 'Finance & Expenses'], ['reports.view', '/reports', 'Reports'],
    ['settings.view', '/settings', 'Settings & Backups'], ['roles.view', '/admin/roles', 'Roles & Matrix'], ['employees.view', '/admin/employees', 'Employees'],
    ['approvals.view', '/admin/approvals', 'Approvals'], ['audit_logs.view', '/admin/audit-logs', 'Audit Logs'],
  ];
  return (
    <div>
      <h1>Dashboard</h1>
      <div className="grid">
        <div className="card stat"><span>Today&apos;s sales (BDT)</span><strong>{todaySales.toLocaleString()}</strong></div>
        <div className="card stat"><span>Today&apos;s orders</span><strong>{todayOrders.length}</strong></div>
        <div className="card stat"><span>Pending in kitchen</span><strong>{pendingKitchen}</strong></div>
        <div className="card stat"><span>Today&apos;s expenses (BDT)</span><strong>{Number(expenseToday._sum.amount ?? 0).toLocaleString()}</strong></div>
        <div className="card stat"><span>Low-stock items</span><strong>{lowStock.length}</strong></div>
      </div>
      {lowStock.length > 0 && <div className="card"><h3>Low stock <span className="badge warn">Action needed</span></h3><ul>{lowStock.map((i) => <li key={i.id}>{i.name} — {i.quantity} {i.unit} left (reorder at {i.reorderLevel})</li>)}</ul></div>}
      <div className="card"><h3>Recent orders</h3><table><thead><tr><th>#</th><th>Type</th><th>Items</th><th>Total (BDT)</th><th>Status</th><th>Payment</th><th>When</th></tr></thead>
        <tbody>{recent.map((o) => <tr key={o.id}><td>{o.id}</td><td>{o.type}</td><td>{o.items.length}</td><td>{Number(o.total).toLocaleString()}</td><td><span className={`badge ${o.status}`}>{o.status}</span></td><td><span className={`badge ${o.paymentStatus}`}>{o.paymentStatus}</span></td><td>{o.createdAt.toLocaleString()}</td></tr>)}</tbody></table></div>
      <div className="grid">
        {modules.map(([perm, href, label]) => (
          <PermissionGuard key={href} permission={perm} fallback={null}><div className="card"><a className="btn" href={href}>{label}</a></div></PermissionGuard>
        ))}
      </div>
      <p className="muted">Signed in as user #{access.userId} · {access.permissions.size} effective permissions · {access.allBranches ? 'all branches' : `${access.branchIds.length} branch(es)`}. All figures are scoped to your branches and enforced on the server.</p>
    </div>
  );
}
