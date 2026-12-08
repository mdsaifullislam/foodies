import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { getSessionAccess, hasPermission } from '@/lib/rbac/auth';

/** Server component guard: use in pages/layouts. Redirects to /login when unauthenticated, shows 403 text when permission missing. */
export async function CanAccess({ permission, children }: { permission: string; children: ReactNode }) {
  const access = await getSessionAccess();
  if (!access) redirect('/login');
  if (!hasPermission(access, permission)) return <div className="card"><h2>403 — Forbidden</h2><p>You do not have the <code>{permission}</code> permission.</p></div>;
  return <>{children}</>;
}

/** Helper for pages: returns access or redirects to /login; throws-style 403 via CanAccess is preferred for permission-specific pages. */
export async function ProtectedRoute(permission?: string) {
  const access = await getSessionAccess();
  if (!access) redirect('/login');
  if (permission && !hasPermission(access, permission)) redirect('/dashboard?forbidden=' + encodeURIComponent(permission));
  return access;
}
