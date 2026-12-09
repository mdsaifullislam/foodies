import type { ReactNode } from 'react';
import './globals.css';
import { PermissionsProvider } from '@/components/rbac/PermissionGuard';

export const metadata = { title: 'Foodies — Restaurant POS & Management', description: 'Restaurant POS & Management System with database-driven RBAC' };

const NAV: [string, string][] = [
  ['/dashboard', 'Dashboard'], ['/pos', 'POS'], ['/orders', 'Orders'], ['/kitchen', 'Kitchen'],
  ['/products', 'Products'], ['/inventory', 'Inventory'], ['/customers', 'Customers'], ['/tables', 'Tables'],
  ['/finance', 'Finance'], ['/reports', 'Reports'], ['/settings', 'Settings'],
  ['/admin/roles', 'Roles'], ['/admin/employees', 'Employees'], ['/admin/approvals', 'Approvals'], ['/admin/audit-logs', 'Audit Logs'],
];

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en"><body>
      <header className="topbar"><a href="/dashboard" className="brand">🍽️ Foodies</a>
        <nav>{NAV.map(([href, label]) => <a key={href} href={href}>{label}</a>)}</nav>
      </header>
      <main className="container"><PermissionsProvider>{children}</PermissionsProvider></main>
    </body></html>
  );
}
