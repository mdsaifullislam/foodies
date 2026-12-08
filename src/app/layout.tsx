import type { ReactNode } from 'react';
import './globals.css';
import { PermissionsProvider } from '@/components/rbac/PermissionGuard';

export const metadata = { title: 'Foodies — Restaurant POS & Management', description: 'Restaurant POS & Management System with database-driven RBAC' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en"><body>
      <header className="topbar"><a href="/dashboard" className="brand">🍽️ Foodies</a>
        <nav><a href="/dashboard">Dashboard</a><a href="/admin/roles">Roles &amp; Matrix</a><a href="/admin/roles/compare">Compare Roles</a><a href="/admin/employees">Employees</a><a href="/admin/approvals">Approvals</a><a href="/admin/audit-logs">Audit Logs</a></nav>
      </header>
      <main className="container"><PermissionsProvider>{children}</PermissionsProvider></main>
    </body></html>
  );
}
