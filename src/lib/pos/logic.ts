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
 * Allowed order status transitions. Kitchen flow: CONFIRMED → PREPARING →
 * READY → SERVED; payment can close a SERVED (or earlier confirmed) order to
 * PAID; cancellation is blocked once REFUNDED/PAID (paid orders go through
 * the approval-gated cancel endpoint instead).
 */
export const ORDER_TRANSITIONS: Record<OrderStatusLike, OrderStatusLike[]> = {
  PENDING: ['CONFIRMED', 'CANCELLED'],
  PENDING_APPROVAL: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['PREPARING', 'CANCELLED', 'PAID'],
  PREPARING: ['READY', 'CANCELLED'],
  READY: ['SERVED', 'CANCELLED'],
  SERVED: ['PAID'],
  PAID: ['REFUNDED'],
  CANCELLED: [],
  REFUNDED: [],
};

export function canTransition(from: OrderStatusLike, to: OrderStatusLike): boolean {
  return (ORDER_TRANSITIONS[from] ?? []).includes(to);
}

/**
 * Whether an order counts as a sale in reports/finance: fully paid and not
 * cancelled/refunded. A cancelled order that was paid before cancellation
 * keeps paymentStatus PAID in historical rows, so status must be checked
 * too or cancelled orders inflate revenue.
 */
export function isCountableSale(status: string, paymentStatus: string): boolean {
  return paymentStatus === 'PAID' && status !== 'CANCELLED' && status !== 'REFUNDED';
}

/**
 * Net amount actually collected for an order: payments minus reversing
 * (negative) refund/cancel payments, rounded to 2dp. This is the amount a
 * refund/cancel reversal must pay back.
 */
export function netPaidTotal(amounts: number[]): number {
  return round2(amounts.reduce((s, a) => s + a, 0));
}

export interface PaymentLike { method: string; amount: number }

/**
 * Reversing payments for a refund/cancel: one negative row per payment
 * method for that method's net collected amount, so cash/card/mobile
 * reconciliation each nets to zero (a single row under the last method
 * misallocates split payments). Aggregate is capped at the order total:
 * tendered overpayment/change was already handed back at the till and must
 * not be refunded again. Cap is allocated from the most recent method
 * backwards (change normally comes off the last tender).
 */
export function reversalPayments(payments: PaymentLike[], orderTotal: number): { method: string; amount: number }[] {
  const netByMethod = new Map<string, number>();
  for (const p of payments) netByMethod.set(p.method, round2((netByMethod.get(p.method) ?? 0) + p.amount));
  const positive = [...netByMethod.entries()].filter(([, v]) => v > 0);
  const totalNet = round2(positive.reduce((s, [, v]) => s + v, 0));
  let remaining = Number.isFinite(orderTotal) ? Math.min(totalNet, Math.max(round2(orderTotal), 0)) : totalNet;
  const lastMethod = [...payments].reverse().find((p) => p.amount > 0)?.method;
  positive.sort((a, b) => (a[0] === lastMethod ? -1 : b[0] === lastMethod ? 1 : 0));
  const out: { method: string; amount: number }[] = [];
  for (const [method, net] of positive) {
    if (remaining <= 0) break;
    const amt = round2(Math.min(net, remaining));
    if (amt > 0) out.push({ method, amount: -amt });
    remaining = round2(remaining - amt);
  }
  return out;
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
