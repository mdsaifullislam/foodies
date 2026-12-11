import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeTotals, changeDue, paymentStatusFor, canTransition, computeStockDeductions, stockAfter, actualDeduction, isLowStock, wastageValue } from '../src/lib/pos/logic';
import { requiresApproval } from '../src/lib/rbac/engine';
import { APPROVAL_POLICIES } from '../src/lib/rbac/defaults';

test('order totals: subtotal, tax, total without discount', () => {
  const t = computeTotals([{ productId: 1, unitPrice: 349, quantity: 2 }, { productId: 2, unitPrice: 60, quantity: 2 }], 0, 5);
  assert.equal(t.subtotal, 818);
  assert.equal(t.discountAmount, 0);
  assert.equal(t.taxAmount, 40.9);
  assert.equal(t.total, 858.9);
});

test('order totals: discount applied before tax', () => {
  const t = computeTotals([{ productId: 1, unitPrice: 1000, quantity: 1 }], 10, 5);
  assert.equal(t.discountAmount, 100);
  assert.equal(t.taxableAmount, 900);
  assert.equal(t.taxAmount, 45);
  assert.equal(t.total, 945);
});

test('order totals: rounding to 2 decimals', () => {
  const t = computeTotals([{ productId: 1, unitPrice: 33.33, quantity: 3 }], 0, 5);
  assert.equal(t.subtotal, 99.99);
  assert.equal(t.taxAmount, 5);
  assert.equal(t.total, 104.99);
});

test('discount approval trigger: above 10% policy threshold requires approval, at/below does not', () => {
  const policies = APPROVAL_POLICIES.map((p) => ({ ...p, requiresApproval: true })); // seed stores requiresApproval: true
  assert.ok(requiresApproval(policies, 'pos.apply_discount', 15));
  assert.equal(requiresApproval(policies, 'pos.apply_discount', 10), null);
  assert.equal(requiresApproval(policies, 'pos.apply_discount', 5), null);
});

test('payment status + change', () => {
  assert.equal(paymentStatusFor(500, 0), 'UNPAID');
  assert.equal(paymentStatusFor(500, 200), 'PARTIAL');
  assert.equal(paymentStatusFor(500, 500), 'PAID');
  assert.equal(paymentStatusFor(500, 700), 'PAID');
  assert.equal(changeDue(500, 700), 200);
  assert.equal(changeDue(500, 300), 0);
});

test('order status transitions: kitchen flow allowed, invalid jumps blocked', () => {
  assert.equal(canTransition('CONFIRMED', 'PREPARING'), true);
  assert.equal(canTransition('PREPARING', 'READY'), true);
  assert.equal(canTransition('READY', 'SERVED'), true);
  assert.equal(canTransition('SERVED', 'PAID'), true);
  assert.equal(canTransition('CONFIRMED', 'SERVED'), false);
  assert.equal(canTransition('PAID', 'PREPARING'), false);
  assert.equal(canTransition('CANCELLED', 'CONFIRMED'), false);
  assert.equal(canTransition('PENDING_APPROVAL', 'CONFIRMED'), true);
  assert.equal(canTransition('PAID', 'REFUNDED'), true);
});

test('stock deduction: recipe quantities scale with order quantity and group by item', () => {
  const deductions = computeStockDeductions([
    { quantity: 2, recipe: [{ inventoryItemId: 1, qtyPerUnit: 0.15 }, { inventoryItemId: 2, qtyPerUnit: 1 }] },
    { quantity: 1, recipe: [{ inventoryItemId: 1, qtyPerUnit: 0.25 }] },
    { quantity: 3, recipe: null },
  ]);
  assert.equal(deductions.get(1), 0.55);
  assert.equal(deductions.get(2), 2);
  assert.equal(deductions.size, 2);
});

test('stock after deduction / wastage math', () => {
  assert.equal(stockAfter(42, -0.55), 41.45);
  assert.equal(stockAfter(10, -12), -2); // raw helper reports overdraw; deduction is capped by actualDeduction
  assert.equal(isLowStock(3, 10), true);
  assert.equal(isLowStock(11, 10), false);
  assert.equal(wastageValue(2.5, 210), 525);
});

test('actual deduction caps at stock on hand so the ledger reconciles', () => {
  assert.equal(actualDeduction(0.55, 42), 0.55);
  assert.equal(actualDeduction(12, 10), 10);
  assert.equal(actualDeduction(12, 0), 0);
  assert.equal(actualDeduction(12, -3), 0);
  assert.equal(actualDeduction(-1, 10), 0);
  // >3dp quantities floor, never round up past availability (claim would
  // otherwise fail deterministically: 0.124 > 0.1239 on hand).
  assert.equal(actualDeduction(1, 0.1239), 0.123);
  assert.equal(actualDeduction(0.1239, 42), 0.123);
  assert.equal(actualDeduction(0.0009, 42), 0);
});
