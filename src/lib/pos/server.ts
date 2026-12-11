import { prisma } from '../prisma';
import type { Prisma } from '@prisma/client';
import type { EffectiveAccess } from '../rbac/engine';
import { branchScopeWhere, branchOrWhere, canAccessBranch, AuthError } from '../rbac/engine';
import { computeStockDeductions, reversalPayments, type RecipeLine } from './logic';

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


/**
 * Reverse the money/stock/table effects of an order being refunded or
 * cancelled. Must run inside the caller's transaction, after the caller has
 * atomically claimed the order's transition to REFUNDED/CANCELLED (so this
 * runs exactly once per order):
 * - a reversing Payment with a negative amount for the net amount collected
 *   (Payment.amount is Decimal(10,2) with no check constraint, so negative
 *   rows are representable without a schema change; payment sums and drawer
 *   totals then net to zero for the order);
 * - stock restored by exactly the quantities recorded in the order's SALE
 *   movements (not the recipe, which may have changed or only partially
 *   deducted), via atomic increment + RETURN movements;
 * - the dining table released.
 * Orders that were never paid in full have no SALE movements, so only the
 * reversing payment (if any money was collected) applies.
 */
export async function reverseOrderEffects(
  tx: Prisma.TransactionClient,
  order: { id: number; tableId: number | null; total?: unknown },
  userId: number,
  kind: 'refund' | 'cancel',
) {
  const payments = await tx.payment.findMany({ where: { orderId: order.id }, orderBy: { id: 'asc' } });
  // One reversing row per method, capped at the order total (change already
  // returned at the till is not refunded twice).
  const reversals = reversalPayments(
    payments.map((p) => ({ method: p.method, amount: Number(p.amount) })),
    order.total === undefined ? Number.NaN : Number(order.total),
  );
  let netPaid = 0;
  for (const r of reversals) {
    await tx.payment.create({
      data: { orderId: order.id, method: r.method as 'CASH' | 'CARD' | 'MOBILE', amount: r.amount, recordedById: userId },
    });
    netPaid = Math.round((netPaid - r.amount) * 100) / 100;
  }
  const alreadyReturned = await tx.stockMovement.count({
    where: { type: 'RETURN', note: { in: [`Order #${order.id} refund`, `Order #${order.id} cancel`] } },
  });
  if (alreadyReturned === 0) {
    const saleMovements = await tx.stockMovement.findMany({
      where: { type: 'SALE', OR: [{ note: `Order #${order.id}` }, { note: { startsWith: `Order #${order.id} ` } }] },
    });
    const restore = new Map<number, number>();
    for (const m of saleMovements) restore.set(m.inventoryItemId, (restore.get(m.inventoryItemId) ?? 0) - m.quantity);
    for (const [inventoryItemId, qty] of [...restore.entries()].sort((a, b) => a[0] - b[0])) { // ascending lock order
      if (qty <= 0) continue;
      await tx.inventoryItem.updateMany({ where: { id: inventoryItemId }, data: { quantity: { increment: qty } } });
      await tx.stockMovement.create({
        data: { inventoryItemId, type: 'RETURN', quantity: qty, note: `Order #${order.id} ${kind}`, createdById: userId },
      });
    }
  }
  if (order.tableId) await tx.diningTable.updateMany({ where: { id: order.tableId }, data: { status: 'FREE' } });
  return { reversedAmount: netPaid > 0 ? netPaid : 0 };
}

/** Serialize a Prisma Decimal-bearing object to plain JSON numbers/strings. */
export function dec<T>(value: T): T {
  return JSON.parse(JSON.stringify(value, (_k, v) => (v && typeof v === 'object' && typeof v.toString === 'function' && v.constructor?.name === 'Decimal' ? Number(v) : v)));
}
