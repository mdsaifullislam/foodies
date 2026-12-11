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

/**
 * Known approval-gated actions with their default policy. Mirrors
 * APPROVAL_POLICIES in defaults.ts (a unit test asserts they stay in sync).
 * Used to fail closed: if the ApprovalPolicy row for a known action is
 * missing (deleted / never seeded), approval is still required under the
 * default instead of silently not required.
 */
export const APPROVAL_ACTION_DEFAULTS: ApprovalPolicyLike[] = [
  { action: 'pos.apply_discount', requiresApproval: true, threshold: 10, approverPermission: 'approvals.decide' },
  { action: 'pos.override_price', requiresApproval: true, threshold: null, approverPermission: 'approvals.decide' },
  { action: 'orders.refund', requiresApproval: true, threshold: null, approverPermission: 'approvals.decide' },
  { action: 'pos.cancel_order', requiresApproval: true, threshold: null, approverPermission: 'approvals.decide' },
  { action: 'inventory.adjust_stock', requiresApproval: true, threshold: null, approverPermission: 'approvals.decide' },
  { action: 'pos.adjust_drawer', requiresApproval: true, threshold: null, approverPermission: 'approvals.decide' },
  { action: 'finance.delete', requiresApproval: true, threshold: null, approverPermission: 'approvals.decide' },
];

/**
 * Policy for `action` when approval is needed, else null. A stored policy
 * with requiresApproval=false is an explicit admin opt-out and is respected;
 * a MISSING policy row for a known action fails closed to the default above.
 */
export function requiresApproval(policies: ApprovalPolicyLike[], action: string, value?: number): ApprovalPolicyLike | null {
  const policy = policies.find((x) => x.action === action)
    ?? APPROVAL_ACTION_DEFAULTS.find((x) => x.action === action);
  if (!policy || !policy.requiresApproval) return null;
  if (policy.threshold === null || policy.threshold === undefined) return policy;
  if (value === undefined) return policy;
  return value > policy.threshold ? policy : null;
}

/**
 * An approver must hold the policy's approver permission and not be the
 * requester. Holding the generic 'approvals.decide' is NOT a bypass: it only
 * satisfies policies whose approverPermission is 'approvals.decide' (which is
 * every default policy, so legitimate flows are unchanged).
 */
export function canDecideApproval(access: EffectiveAccess | null, policy: ApprovalPolicyLike, requestedById: number): boolean {
  if (!access) return false;
  if (access.userId === requestedById) return false; // no self-approval
  return hasPermission(access, policy.approverPermission);
}

/**
 * Actions that may be requested through the generic approvals endpoint —
 * only those with a decidable business effect. Other known policy actions
 * (pos.override_price, pos.adjust_drawer, finance.delete) have no effect
 * handler yet and must be created by their own gated flow when one exists.
 */
export const APPROVAL_REQUEST_ACTIONS = [
  'pos.apply_discount',
  'orders.refund',
  'pos.cancel_order',
  'inventory.adjust_stock',
] as const;

/** The record an approval request acts on (duplicate detection, decide-time checks). */
export function approvalRecordRef(action: string, payload: unknown): { field: 'orderId' | 'inventoryItemId'; id: number } | null {
  const p = (payload ?? {}) as Record<string, unknown>;
  if (action === 'inventory.adjust_stock') {
    const id = Number(p.inventoryItemId);
    return Number.isInteger(id) && id > 0 ? { field: 'inventoryItemId', id } : null;
  }
  if (action === 'pos.apply_discount' || action === 'orders.refund' || action === 'pos.cancel_order') {
    const id = Number(p.orderId);
    return Number.isInteger(id) && id > 0 ? { field: 'orderId', id } : null;
  }
  return null;
}
