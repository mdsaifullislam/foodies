/**
 * Pure POS business logic — no DB, no Next.js. Unit-tested in tests/pos.test.ts.
 * Money is handled in BDT with 2-decimal rounding at each step.
 */
export interface CartLine {
  productId: number;
  unitPrice: number;
  quantity: number;
}

export interface OrderTotals {
  subtotal: number;
  discountAmount: number;
  taxableAmount: number;
  taxAmount: number;
  total: number;
}

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function computeTotals(lines: CartLine[], discountPercent = 0, taxPercent = 0): OrderTotals {
  const subtotal = round2(lines.reduce((s, l) => s + round2(l.unitPrice * l.quantity), 0));
  const discountAmount = round2((subtotal * Math.min(Math.max(discountPercent, 0), 100)) / 100);
  const taxableAmount = round2(subtotal - discountAmount);
  const taxAmount = round2((taxableAmount * Math.max(taxPercent, 0)) / 100);
  const total = round2(taxableAmount + taxAmount);
  return { subtotal, discountAmount, taxableAmount, taxAmount, total };
}

/** Change to return for a cash payment. */
export function changeDue(total: number, paid: number): number {
  return round2(Math.max(paid - total, 0));
}

/** Payment status from total paid vs order total. */
export function paymentStatusFor(total: number, paid: number): 'UNPAID' | 'PARTIAL' | 'PAID' {
  if (paid <= 0) return 'UNPAID';
  if (round2(paid) >= round2(total)) return 'PAID';
  return 'PARTIAL';
}

export type OrderStatusLike =
  | 'PENDING' | 'CONFIRMED' | 'PREPARING' | 'READY' | 'SERVED' | 'PAID'
  | 'CANCELLED' | 'REFUNDED' | 'PENDING_APPROVAL';

/**
 * Allowed generic order status transitions. Kitchen flow: CONFIRMED →
 * PREPARING → READY → SERVED. Moves into PAID or REFUNDED, and any exit from
 * PENDING_APPROVAL, are deliberately absent: those must go through their
 * gated endpoints (payment, refund, and approval decision respectively),
 * never through the generic status PATCH.
 */
export const ORDER_TRANSITIONS: Record<OrderStatusLike, OrderStatusLike[]> = {
  PENDING: ['CONFIRMED', 'CANCELLED'],
  PENDING_APPROVAL: [],
  CONFIRMED: ['PREPARING', 'CANCELLED'],
  PREPARING: ['READY', 'CANCELLED'],
  READY: ['SERVED', 'CANCELLED'],
  SERVED: [],
  PAID: [],
  CANCELLED: [],
  REFUNDED: [],
};

export function canTransition(from: OrderStatusLike, to: OrderStatusLike): boolean {
  return (ORDER_TRANSITIONS[from] ?? []).includes(to);
}

/** Kitchen-display statuses, in board order. */
export const KITCHEN_STATUSES: OrderStatusLike[] = ['CONFIRMED', 'PREPARING', 'READY', 'SERVED'];

export interface RecipeLine { inventoryItemId: number; qtyPerUnit: number }
export interface OrderLineWithRecipe { quantity: number; recipe?: RecipeLine[] | null }

/**
 * Stock deductions for an order: sum over lines of recipe qtyPerUnit ×
 * ordered quantity, grouped by inventory item. Returns positive quantities
 * to subtract from stock.
 */
export function computeStockDeductions(lines: OrderLineWithRecipe[]): Map<number, number> {
  const out = new Map<number, number>();
  for (const line of lines) {
    if (!line.recipe) continue;
    for (const r of line.recipe) {
      out.set(r.inventoryItemId, (out.get(r.inventoryItemId) ?? 0) + r.qtyPerUnit * line.quantity);
    }
  }
  return out;
}

/** Remaining stock after a deduction (never below 0 in reporting). */
export function stockAfter(current: number, delta: number): number {
  return Math.round((current + delta) * 1000) / 1000;
}

export function isLowStock(quantity: number, reorderLevel: number): boolean {
  return quantity <= reorderLevel;
}

/** Value of wasted stock at cost. */
export function wastageValue(quantity: number, costPerUnit: number): number {
  return round2(quantity * costPerUnit);
}
