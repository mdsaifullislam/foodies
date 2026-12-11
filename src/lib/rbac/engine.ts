/**
 * Pure RBAC engine — no DB, no Next.js imports. Unit-testable.
 *
 * POLICIES (documented, enforced here):
 * - Multi-role aggregation: effective permissions are the UNION of all
 *   permissions granted by all of the user's active roles.
 * - Individual overrides: a UserPermission GRANT adds a permission;
 *   a UserPermission DENY removes it. DENY always wins over any grant.
 * - Branch access: a user may act on a branch only if they have the required
 *   permission AND branch access (allBranches flag, or an explicit
 *   UserBranch assignment). Effective access = permission ∩ branch.
 */
export type PermissionEffect = 'GRANT' | 'DENY';

export interface UserOverride {
  key: string;
  effect: PermissionEffect;
}

export interface EffectiveAccess {
  userId: number;
  permissions: Set<string>;
  branchIds: number[];
  allBranches: boolean;
}

export class AuthError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = 'AuthError';
  }
}

export function aggregatePermissions(rolePermissions: string[][], overrides: UserOverride[] = []): Set<string> {
  const out = new Set<string>();
  for (const list of rolePermissions) for (const key of list) out.add(key);
  const denied: string[] = [];
  for (const o of overrides) {
    if (o.effect === 'GRANT') out.add(o.key);
    else denied.push(o.key);
  }
  // DENY wins — applied last, after every grant.
  for (const key of denied) out.delete(key);
  return out;
}

export function hasPermission(access: EffectiveAccess | null, key: string): boolean {
  if (!access) return false;
  return access.permissions.has(key);
}
export function hasAnyPermission(access: EffectiveAccess | null, keys: string[]): boolean {
  return keys.some((k) => hasPermission(access, k));
}
export function hasAllPermissions(access: EffectiveAccess | null, keys: string[]): boolean {
  return keys.every((k) => hasPermission(access, k));
}

/** Throws AuthError 401 when unauthenticated, 403 when permission missing. */
export function requirePermissionFrom(access: EffectiveAccess | null, key: string): EffectiveAccess {
  if (!access) throw new AuthError(401, 'Unauthorized');
  if (!hasPermission(access, key)) throw new AuthError(403, `Forbidden: missing permission ${key}`);
  return access;
}

/**
 * Privilege-escalation cap: an actor may never confer access they do not
 * themselves hold. Returns the permissions in `after` that are NEW relative
 * to `before` and that the actor does not hold — a non-empty result means the
 * change must be rejected. Access the target already had is not the actor's
 * to strip via an unrelated edit, so retained permissions never count; for
 * self-edits (actor === target) this reduces to "no net-new permissions",
 * which forbids self-escalation including via DENY-override removal.
 * A full-access actor (e.g. Super Admin) holds every key, so nothing is excess.
 */
/**
 * Potential permissions for escalation-cap checks: every permission the
 * assigned roles carry, REGARDLESS of whether the roles (or the user) are
 * currently active. Counting only active roles let an actor assign an
 * inactive privileged role (after-set empty, cap passed) and reactivate it
 * in a second step. Callers must pass ALL assigned roles' permission lists,
 * unfiltered by isActive. DENY overrides still win, matching effective
 * access once everything is active.
 */
export function potentialPermissions(rolePermissions: string[][], overrides: UserOverride[] = []): Set<string> {
  return aggregatePermissions(rolePermissions, overrides);
}

export function excessGrantedPermissions(actor: EffectiveAccess, before: Set<string>, after: Set<string>): string[] {
  return [...after].filter((key) => !before.has(key) && !actor.permissions.has(key)).sort();
}

/** True when the actor holds every known permission key (full/system access). */
export function hasFullAccess(access: EffectiveAccess | null, allKeys: string[]): boolean {
  if (!access) return false;
  return allKeys.every((key) => access.permissions.has(key));
}

export function canAccessBranch(access: EffectiveAccess | null, branchId: number): boolean {
  if (!access) return false;
  if (access.allBranches) return true;
  return access.branchIds.includes(branchId);
}

export function requireBranchAccessFrom(access: EffectiveAccess | null, branchId: number): EffectiveAccess {
  if (!access) throw new AuthError(401, 'Unauthorized');
  if (!canAccessBranch(access, branchId)) throw new AuthError(403, `Forbidden: no access to branch ${branchId}`);
  return access;
}

/** Prisma `where` fragment that scopes a branchId query to the user's branches. */
export function branchScopeWhere(access: EffectiveAccess): Record<string, unknown> {
  if (access.allBranches) return {};
  return { branchId: { in: access.branchIds } }; // empty list => matches nothing (safe)
}

/**
 * Prisma `where` fragment for models where branchId may be NULL (global rows):
 * global rows plus the user's branch rows. For allBranches users this is {}
 * (no restriction) — do NOT wrap branchScopeWhere in an OR with a null check:
 * Prisma does not match branch rows when an empty {} is an OR operand, which
 * hid every branch-owned product/category/customer/setting from Super Admin.
 */
export function branchOrWhere(access: EffectiveAccess): Record<string, unknown> {
  if (access.allBranches) return {};
  return { OR: [{ branchId: null }, { branchId: { in: access.branchIds } }] };
}

export interface ApprovalPolicyLike {
  action: string;
  requiresApproval: boolean;
  threshold: number | null;
  approverPermission: string;
}

/** True when `value` for `action` needs approval under the given policies. */
export function requiresApproval(policies: ApprovalPolicyLike[], action: string, value?: number): ApprovalPolicyLike | null {
  const policy = policies.find((x) => x.action === action);
  if (!policy || !policy.requiresApproval) return null;
  if (policy.threshold === null || policy.threshold === undefined) return policy;
  if (value === undefined) return policy;
  return value > policy.threshold ? policy : null;
}

/** An approver must hold the policy's approver permission and not be the requester. */
export function canDecideApproval(access: EffectiveAccess | null, policy: ApprovalPolicyLike, requestedById: number): boolean {
  if (!access) return false;
  if (access.userId === requestedById) return false; // no self-approval
  return hasPermission(access, policy.approverPermission) || hasPermission(access, 'approvals.decide');
}
