import type { ReactNode } from 'react';
import { ProtectedRoute } from '@/components/rbac/CanAccess';
import { PermissionGuard } from '@/components/rbac/PermissionGuard';
import { prisma } from '@/lib/prisma';
import { branchScopeWhere } from '@/lib/rbac/engine';

export const dynamic = 'force-dynamic';

function SIcon({ d, extra }: { d: string; extra?: ReactNode }) {
  return (
    <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />{extra}
    </svg>
  );
}

const MODULES: { perm: string; href: string; label: string; desc: string; icon: ReactNode }[] = [
  { perm: 'pos.access', href: '/pos', label: 'POS Terminal', desc: 'Take orders, payments and print 80mm receipts.', icon: <SIcon d="M2.5 3.5h2.8l2.5 11.2a1.5 1.5 0 0 0 1.5 1.2h7.9a1.5 1.5 0 0 0 1.5-1.2L20.5 7H6" extra={<><circle cx="10" cy="20" r="1.5" /><circle cx="17.5" cy="20" r="1.5" /></>} /> },
  { perm: 'orders.view', href: '/orders', label: 'Orders', desc: 'Track, pay, cancel and refund every order.', icon: <SIcon d="M8.5 6h12M8.5 12h12M8.5 18h12" extra={<><circle cx="4" cy="6" r="1.2" fill="currentColor" /><circle cx="4" cy="12" r="1.2" fill="currentColor" /><circle cx="4" cy="18" r="1.2" fill="currentColor" /></>} /> },
  { perm: 'kitchen.view', href: '/kitchen', label: 'Kitchen Display', desc: 'Live board: confirmed, preparing and ready.', icon: <SIcon d="M12 2.8c.9 3.9-3.9 5.3-3.9 9.1a4.9 4.9 0 0 0 9.8 0c0-1.4-.4-2.5-1-3.6-1.1.9-1.8 1.7-2.1 3.1-.9-2.4-2.3-4.9-2.8-7.6z" /> },
  { perm: 'products.view', href: '/products', label: 'Products & Menu', desc: 'Menu items, categories, prices and photos.', icon: <SIcon d="M20.6 13.4L11 3.8A2 2 0 0 0 9.6 3.2H4.5a1.3 1.3 0 0 0-1.3 1.3v5.1c0 .5.2 1 .6 1.4l9.6 9.6a2 2 0 0 0 2.8 0l4.4-4.4a2 2 0 0 0 0-2.8z" extra={<circle cx="8" cy="8" r="1.6" />} /> },
  { perm: 'inventory.view', href: '/inventory', label: 'Inventory & Purchases', desc: 'Stock levels, adjustments, wastage and buying.', icon: <SIcon d="M21 8L12 3 3 8v8l9 5 9-5V8zM3 8l9 5 9-5M12 13v8" /> },
  { perm: 'customers.view', href: '/customers', label: 'Customers', desc: 'Guest profiles and their order history.', icon: <SIcon d="M2.8 20c.8-3.3 3.3-5.2 6.4-5.2s5.6 1.9 6.4 5.2M15.5 5.6a3.4 3.4 0 0 1 0 6.3M17.8 15.1c2 .6 3.4 2.2 3.9 4.9" extra={<circle cx="9.2" cy="8.2" r="3.4" />} /> },
  { perm: 'tables.view', href: '/tables', label: 'Tables', desc: 'Floor tables and their live status.', icon: <SIcon d="M3.5 3.5h17v17h-17zM3.5 12h17M12 3.5V21" /> },
  { perm: 'finance.view', href: '/finance', label: 'Finance & Expenses', desc: 'Daily expenses against sales, at a glance.', icon: <SIcon d="M3 6.5A1.5 1.5 0 0 1 4.5 5h15A1.5 1.5 0 0 1 21 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5v-11z" extra={<circle cx="16.8" cy="12" r="1.4" fill="currentColor" stroke="none" />} /> },
  { perm: 'reports.view', href: '/reports', label: 'Reports', desc: 'Sales, top products and CSV exports.', icon: <SIcon d="M4 20V11M9.5 20V4M15 20v-6M20.5 20V8" /> },
  { perm: 'settings.view', href: '/settings', label: 'Settings & Backups', desc: 'Restaurant settings and full data backups.', icon: <SIcon d="M4 7h9M17 7h3M4 17h3M11 17h9" extra={<><circle cx="15" cy="7" r="2.2" /><circle cx="9" cy="17" r="2.2" /><path d="M4 12h16" /></>} /> },
  { perm: 'roles.view', href: '/admin/roles', label: 'Roles & Matrix', desc: 'Dynamic roles and the permission matrix.', icon: <SIcon d="M12 2.5l7.5 2.8v6.1c0 4.8-3.2 8.4-7.5 10.1C7.7 19.8 4.5 16.2 4.5 11.4V5.3L12 2.5z" extra={<path d="M8.8 11.8l2.3 2.3 4.2-4.3" />} /> },
  { perm: 'employees.view', href: '/admin/employees', label: 'Employees', desc: 'Staff accounts, roles and branch access.', icon: <SIcon d="M3 5.5A1.5 1.5 0 0 1 4.5 4h15A1.5 1.5 0 0 1 21 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5v-13zM15.5 9.3h3.7M15.5 13h3.7" extra={<><circle cx="8.3" cy="10.6" r="2.1" /><path d="M5.2 17c.6-1.7 1.7-2.6 3.1-2.6s2.5.9 3.1 2.6" /></>} /> },
  { perm: 'approvals.view', href: '/admin/approvals', label: 'Approvals', desc: 'Discounts, refunds and other manager approvals.', icon: <SIcon d="M8.2 12.4l2.6 2.6 5-5.4" extra={<circle cx="12" cy="12" r="9" />} /> },
  { perm: 'audit_logs.view', href: '/admin/audit-logs', label: 'Audit Logs', desc: 'Append-only trail of every sensitive action.', icon: <SIcon d="M12 7v5.2l3.2 2" extra={<circle cx="12" cy="12" r="9" />} /> },
];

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
  const todayLabel = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const stats: { label: string; value: string; cls: string; icon: ReactNode }[] = [
    { label: "Today's sales (BDT)", value: todaySales.toLocaleString(), cls: 'green', icon: <SIcon d="M3 6.5A1.5 1.5 0 0 1 4.5 5h15A1.5 1.5 0 0 1 21 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5v-11z" extra={<circle cx="16.8" cy="12" r="1.4" fill="currentColor" stroke="none" />} /> },
    { label: "Today's orders", value: String(todayOrders.length), cls: '', icon: <SIcon d="M8.5 6h12M8.5 12h12M8.5 18h12" extra={<><circle cx="4" cy="6" r="1.2" fill="currentColor" /><circle cx="4" cy="12" r="1.2" fill="currentColor" /><circle cx="4" cy="18" r="1.2" fill="currentColor" /></>} /> },
    { label: 'Pending in kitchen', value: String(pendingKitchen), cls: 'blue', icon: <SIcon d="M12 2.8c.9 3.9-3.9 5.3-3.9 9.1a4.9 4.9 0 0 0 9.8 0c0-1.4-.4-2.5-1-3.6-1.1.9-1.8 1.7-2.1 3.1-.9-2.4-2.3-4.9-2.8-7.6z" /> },
    { label: "Today's expenses (BDT)", value: Number(expenseToday._sum.amount ?? 0).toLocaleString(), cls: 'violet', icon: <SIcon d="M4 20V11M9.5 20V4M15 20v-6M20.5 20V8" /> },
    { label: 'Low-stock items', value: String(lowStock.length), cls: lowStock.length > 0 ? 'red' : '', icon: <SIcon d="M21 8L12 3 3 8v8l9 5 9-5V8zM3 8l9 5 9-5M12 13v8" /> },
  ];
  return (
    <div>
      <div className="pageHead">
        <div>
          <h1>Dashboard</h1>
          <p className="sub">{todayLabel} · {access.allBranches ? 'All branches' : `${access.branchIds.length} branch(es)`} · figures are scoped to your branches and enforced on the server.</p>
        </div>
        <div className="headActions">
          <PermissionGuard permission="pos.access" fallback={null}><a className="btn" href="/pos">Open POS</a></PermissionGuard>
          <PermissionGuard permission="reports.view" fallback={null}><a className="btn secondary" href="/reports">View reports</a></PermissionGuard>
        </div>
      </div>
      <div className="grid">
        {stats.map((st) => (
          <div key={st.label} className={`card stat ${st.cls}`}><span className="statIcon">{st.icon}</span><span>{st.label}</span><strong>{st.value}</strong></div>
        ))}
      </div>
      {lowStock.length > 0 && <div className="notice" style={{ background: 'var(--warn-soft)', borderColor: '#ecd28f', color: '#6d4700' }}><div><strong>Low stock — action needed.</strong><ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>{lowStock.map((i) => <li key={i.id}>{i.name} — {i.quantity} {i.unit} left (reorder at {i.reorderLevel})</li>)}</ul></div></div>}
      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}><h3 style={{ margin: 0 }}>Recent orders</h3><a href="/orders">View all orders →</a></div>
        {recent.length === 0 ? (
          <div className="emptyState"><div className="big" aria-hidden="true"><svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M6 2.5h12V21l-2-1.4L14 21l-2-1.4L10 21l-2-1.4L6 21zM9 8h6M9 12h6" /></svg></div><strong>No orders yet</strong>Orders you take on the POS will appear here.</div>
        ) : (
          <table style={{ marginTop: 8 }}><thead><tr><th>#</th><th>Type</th><th>Items</th><th>Total (BDT)</th><th>Status</th><th>Payment</th><th>When</th></tr></thead>
            <tbody>{recent.map((o) => <tr key={o.id}><td><strong>#{o.id}</strong></td><td>{o.type}</td><td>{o.items.length}</td><td>{Number(o.total).toLocaleString()}</td><td><span className={`badge ${o.status}`}>{o.status}</span></td><td><span className={`badge ${o.paymentStatus}`}>{o.paymentStatus}</span></td><td>{o.createdAt.toLocaleString()}</td></tr>)}</tbody></table>
        )}
      </div>
      <h2 style={{ margin: '22px 0 12px' }}>Quick access</h2>
      <div className="grid">
        {MODULES.map((m) => (
          <PermissionGuard key={m.href} permission={m.perm} fallback={null}>
            <a className="card moduleCard" href={m.href}>
              <span className="mIcon">{m.icon}</span>
              <span><strong>{m.label}</strong><p>{m.desc}</p></span>
              <span className="mArrow">→</span>
            </a>
          </PermissionGuard>
        ))}
      </div>
      <p className="muted" style={{ marginTop: 18 }}>Signed in as user #{access.userId} · {access.permissions.size} effective permissions · {access.allBranches ? 'all branches' : `${access.branchIds.length} branch(es)`}.</p>
    </div>
  );
}
