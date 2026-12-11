/**
 * Server-side authorization. The authenticated user is derived ONLY from the
 * verified session cookie — never from client-submitted ids or permissions.
 */
import { cookies } from 'next/headers';
import { prisma } from '../prisma';
import { aggregatePermissions, AuthError, canAccessBranch, hasAllPermissions, hasAnyPermission, hasPermission, requireBranchAccessFrom, requirePermissionFrom, branchScopeWhere, type EffectiveAccess } from './engine';
import { createSessionToken, verifySessionToken, resolveSessionSecret } from './session';

export { AuthError, hasPermission, hasAnyPermission, hasAllPermissions, canAccessBranch, branchScopeWhere };
export const SESSION_COOKIE = 'foodies_session';
// Resolved lazily on first use (not at import) so `next build` does not
// need the secret; in production a missing/short SESSION_SECRET throws
// instead of falling back to a known value anyone could forge with.
let cachedSecret: string | undefined;
function sessionSecret(): string {
  cachedSecret ??= resolveSessionSecret();
  return cachedSecret;
}

export async function setSessionCookie(userId: number) {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, createSessionToken(userId, sessionSecret()), { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 60 * 60 * 8 });
}
export async function clearSessionCookie() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
}

/** Load effective access from DB for a user id (fresh every request => permission changes take effect immediately). */
export async function loadEffectiveAccess(userId: number): Promise<EffectiveAccess | null> {
  const user = await prisma.user.findFirst({ where: { id: userId, isActive: true } });
  if (!user) return null;
  const userRoles = await prisma.userRole.findMany({
    where: { userId, role: { isActive: true } },
    include: { role: { include: { rolePermissions: { include: { permission: true } } } } },
  });
  const rolePerms = userRoles.map((ur) => ur.role.rolePermissions.map((rp) => rp.permission.key));
  const overrides = await prisma.userPermission.findMany({ where: { userId }, include: { permission: true } });
  const permissions = aggregatePermissions(rolePerms, overrides.map((o) => ({ key: o.permission.key, effect: o.effect })));
  const branches = await prisma.userBranch.findMany({ where: { userId } });
  return { userId, permissions, branchIds: branches.map((b) => b.branchId), allBranches: user.allBranches };
}

export async function getSessionAccess(): Promise<EffectiveAccess | null> {
  const jar = await cookies();
  const payload = verifySessionToken(jar.get(SESSION_COOKIE)?.value, sessionSecret());
  if (!payload) return null;
  return loadEffectiveAccess(payload.uid);
}

export async function getUserPermissions(access?: EffectiveAccess | null): Promise<string[]> {
  const a = access === undefined ? await getSessionAccess() : access;
  return a ? [...a.permissions] : [];
}
export async function getUserBranchIds(access?: EffectiveAccess | null): Promise<number[]> {
  const a = access === undefined ? await getSessionAccess() : access;
  return a ? a.branchIds : [];
}

/** Throws AuthError (401/403). Use in Server Actions / server components. */
export async function requirePermission(key: string): Promise<EffectiveAccess> {
  return requirePermissionFrom(await getSessionAccess(), key);
}
export async function requireBranchAccess(branchId: number): Promise<EffectiveAccess> {
  return requireBranchAccessFrom(await getSessionAccess(), branchId);
}

export { requirePermissionWith } from './auth-guard';
export function authErrorResponse(err: unknown): Response | null {
  if (err instanceof AuthError) {
    return Response.json({ error: err.message }, { status: err.status });
  }
  return null;
}
