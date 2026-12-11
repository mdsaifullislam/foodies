import { prisma } from '../prisma';
import type { Prisma } from '@prisma/client';
import type { EffectiveAccess } from '../rbac/engine';
import { branchScopeWhere, branchOrWhere, canAccessBranch, AuthError } from '../rbac/engine';
import { computeStockDeductions, actualDeduction, type RecipeLine } from './logic';

/** Resolve the branch for a write: explicit branchId must be accessible; otherwise the user's first branch. */
export function resolveBranchId(access: EffectiveAccess, requested?: number | null): number {
  if (requested) {
    if (!canAccessBranch(access, requested)) throw new AuthError(403, `Forbidden: no access to branch ${requested}`);
    return requested;
  }
  if (access.branchIds.length > 0) return access.branchIds[0];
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

/**
 * Deduct recipe stock for a paid order and record SALE movements.
 * Must run inside the caller's transaction (`tx`) so payment, order status
 * and stock commit or roll back together. Caller must only invoke it on the
 * unpaid -> paid transition (claimed atomically by the payment routes).
 *
 * Each deduction is a conditional atomic decrement (only while enough stock
 * remains), never read-modify-write, so concurrent sales cannot lose each
 * other's updates. If the shelf holds less than the recipe asks for, only
 * the quantity actually taken is recorded in the movement ledger (with the
 * shortfall noted) instead of clamping quantity at 0 while logging the full
 * deduction — stock therefore always reconciles with the movement history.
 */
export async function deductStockForOrder(tx: Prisma.TransactionClient, orderId: number, userId: number) {
  const order = await tx.order.findUnique({ where: { id: orderId }, select: { branchId: true } });
  const items = await tx.orderItem.findMany({ where: { orderId }, include: { product: true } });
  const deductions = computeStockDeductions(items.map((i) => ({ quantity: i.quantity, recipe: (i.product.recipe as RecipeLine[] | null) ?? null })));
  // Deterministic global lock order (ascending inventoryItemId) so concurrent
  // orders/receives cannot deadlock by locking shared rows in opposite order.
  const sorted = [...deductions.entries()].sort((a, b) => a[0] - b[0]);
  for (const [inventoryItemId, qty] of sorted) {
    // Retry loop: a concurrent deduction can shrink availability between the
    // read and the conditional update; re-read and take what is left.
    for (let attempt = 0; attempt < 5; attempt++) {
      const item = await tx.inventoryItem.findUnique({ where: { id: inventoryItemId }, select: { id: true, quantity: true, branchId: true } });
      if (!item) break;
      // Branch isolation: a recipe pointing at another branch's stock must
      // never deduct it for this branch's sale. Skip (and log) rather than
      // roll back a completed payment for a recipe misconfiguration.
      if (order && item.branchId !== order.branchId) {
        console.warn(`deductStockForOrder: skipping cross-branch inventory item ${item.id} (branch ${item.branchId}) for order ${orderId} (branch ${order.branchId})`);
        break;
      }
      const actual = actualDeduction(qty, item.quantity);
      if (actual <= 0) break;
      const claimed = await tx.inventoryItem.updateMany({
        where: { id: item.id, quantity: { gte: actual } },
        data: { quantity: { decrement: actual } },
      });
      if (claimed.count === 0) continue;
      const shortfall = Math.round((qty - actual) * 1000) / 1000;
      await tx.stockMovement.create({
        data: {
          inventoryItemId: item.id, type: 'SALE', quantity: -actual,
          note: shortfall > 0 ? `Order #${orderId} (short ${shortfall})` : `Order #${orderId}`,
          createdById: userId,
        },
      });
      break;
    }
  }
  return deductions.size;
}

/** Serialize a Prisma Decimal-bearing object to plain JSON numbers/strings. */
export function dec<T>(value: T): T {
  return JSON.parse(JSON.stringify(value, (_k, v) => (v && typeof v === 'object' && typeof v.toString === 'function' && v.constructor?.name === 'Decimal' ? Number(v) : v)));
}
