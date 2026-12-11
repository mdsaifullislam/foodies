'use client';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';

export interface Me { userId: number; username: string; name: string; roles: string[]; permissions: string[]; branchIds: number[]; allBranches: boolean }
const Ctx = createContext<Me | null>(null);
export const useMe = () => useContext(Ctx);

export function PermissionsProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [me, setMe] = useState<Me | null>(null);
  // Refetch on navigation (mirroring AppShell): this provider lives in the
  // root layout, so a fetch-once-on-mount keeps the null result from /login
  // after client-side login navigation and permission-gated UI stays hidden
  // until a full reload. One fetch per pathname change; the receipt slip
  // has no guarded UI, so it is skipped. A non-OK response (e.g. back on
  // /login after logout) clears the stale identity.
  useEffect(() => {
    if (pathname.startsWith('/pos/receipt/')) return;
    let cancelled = false;
    fetch('/api/auth/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!cancelled) setMe(d); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [pathname]);
  return <Ctx.Provider value={me}>{children}</Ctx.Provider>;
}

/** Client guard: hides children unless the user holds the permission. UX only — server checks are mandatory. */
export function PermissionGuard({ permission, children, fallback = null }: { permission: string; children: ReactNode; fallback?: ReactNode }) {
  const me = useMe();
  if (!me || !me.permissions.includes(permission)) return <>{fallback}</>;
  return <>{children}</>;
}

export function ProtectedAction({ permission, children, fallback = null }: { permission: string; children: ReactNode; fallback?: ReactNode }) {
  return <PermissionGuard permission={permission} fallback={fallback}>{children}</PermissionGuard>;
}
