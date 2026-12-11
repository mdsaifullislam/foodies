import { prisma } from '../prisma';
import type { EffectiveAccess } from '../rbac/engine';
import { branchScopeWhere, branchOrWhere, canAccessBranch, AuthError } from '../rbac/engine';
import { computeStockDeductions, type RecipeLine } from './logic';

/**
 * Resolve the branch for a write: explicit branchId must be accessible;
 * otherwise the user's lowest-id branch (branchIds is loaded ordered, and
 * Math.min keeps this deterministic even for unordered callers).
 * Residual: a multi-branch user whose client omits branchId still writes
 * to that default branch silently — now predictably rather than
 * arbitrarily. Requiring an explicit branchId for multi-branch users is
 * the proper fix but needs the UI to send one (it currently never does),
 * so it is left as a follow-up rather than breaking those flows here.
 */
export function resolveBranchId(access: EffectiveAccess, requested?: number | null): number {
  if (requested) {
    if (!canAccessBranch(access, requested)) throw new AuthError(403, `Forbidden: no access to branch ${requested}`);
    return requested;
  }
  if (access.branchIds.length > 0) return Math.min(...access.branchIds);
  throw new AuthError(400, 'No branch available for this user');
}

export function scope(access: EffectiveAccess) {
  return branchScopeWhere(access);
}

/** Where fragment for nullable-branchId models (global + own-branch rows). */
export function branchOr(access: EffectiveAccess) {
  return branchOrWhere(access);
}

/** Read a setting: branch-specific value wins, then global, then default. */
export async function getSetting(key: string, branchId?: number | null, fallback = ''): Promise<string> {
  if (branchId) {
    const b = await prisma.setting.findFirst({ where: { key, branchId } });
    if (b) return b.value;
  }
  const g = await prisma.setting.findFirst({ where: { key, branchId: null } });
  return g?.value ?? fallback;
}

export async function getTaxPercent(branchId: number): Promise<number> {
  const v = Number(await getSetting('tax_percent', branchId, '5'));
  return Number.isFinite(v) ? v : 5;
}

/** Deduct recipe stock for a paid order and record SALE movements. Idempotent-ish: caller must only invoke once per order (guarded by payment transition). */
export async function deductStockForOrder(orderId: number, userId: number) {
  const items = await prisma.orderItem.findMany({ where: { orderId }, include: { product: true } });
  const deductions = computeStockDeductions(items.map((i) => ({ quantity: i.quantity, recipe: (i.product.recipe as RecipeLine[] | null) ?? null })));
  for (const [inventoryItemId, qty] of deductions) {
    const item = await prisma.inventoryItem.findUnique({ where: { id: inventoryItemId } });
    if (!item) continue;
    await prisma.inventoryItem.update({ where: { id: item.id }, data: { quantity: Math.max(0, item.quantity - qty) } });
    await prisma.stockMovement.create({ data: { inventoryItemId: item.id, type: 'SALE', quantity: -qty, note: `Order #${orderId}`, createdById: userId } });
  }
  return deductions.size;
}

/** Serialize a Prisma Decimal-bearing object to plain JSON numbers/strings. */
export function dec<T>(value: T): T {
  return JSON.parse(JSON.stringify(value, (_k, v) => (v && typeof v === 'object' && typeof v.toString === 'function' && v.constructor?.name === 'Decimal' ? Number(v) : v)));
}
