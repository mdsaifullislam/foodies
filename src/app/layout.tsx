import type { ReactNode } from 'react';
import './globals.css';
import { PermissionsProvider } from '@/components/rbac/PermissionGuard';
import AppShell from '@/components/AppShell';

export const metadata = { title: 'Foodies — Restaurant POS & Management', description: 'Restaurant POS & Management System with database-driven RBAC', icons: { icon: '/images/logo1.png' } };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en"><body>
      <AppShell><PermissionsProvider>{children}</PermissionsProvider></AppShell>
    </body></html>
  );
}
