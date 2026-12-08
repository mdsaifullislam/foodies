'use client';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export interface Me { userId: number; username: string; name: string; roles: string[]; permissions: string[]; branchIds: number[]; allBranches: boolean }
const Ctx = createContext<Me | null>(null);
export const useMe = () => useContext(Ctx);

export function PermissionsProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => { fetch('/api/auth/me').then((r) => (r.ok ? r.json() : null)).then(setMe).catch(() => setMe(null)); }, []);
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
