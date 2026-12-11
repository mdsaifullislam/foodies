import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeTotals, changeDue, paymentStatusFor, isCountableSale, netPaidTotal, reversalPayments, canTransition, computeStockDeductions, stockAfter, isLowStock, wastageValue } from '../src/lib/pos/logic';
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
  assert.equal(stockAfter(10, -12), -2); // raw helper reports overdraw; API clamps at 0
  assert.equal(isLowStock(3, 10), true);
  assert.equal(isLowStock(11, 10), false);
  assert.equal(wastageValue(2.5, 210), 525);
});

test('countable sale excludes cancelled/refunded paid orders', () => {
  assert.equal(isCountableSale('PAID', 'PAID'), true);
  assert.equal(isCountableSale('SERVED', 'PAID'), true);
  assert.equal(isCountableSale('CANCELLED', 'PAID'), false);
  assert.equal(isCountableSale('REFUNDED', 'REFUNDED'), false);
  assert.equal(isCountableSale('CONFIRMED', 'UNPAID'), false);
  assert.equal(isCountableSale('CONFIRMED', 'PARTIAL'), false);
});

test('net paid total nets out reversing payments', () => {
  assert.equal(netPaidTotal([500, 300]), 800);
  assert.equal(netPaidTotal([800, -800]), 0);
  assert.equal(netPaidTotal([]), 0);
  assert.equal(netPaidTotal([100.1, 0.2]), 100.3);
  // Split payment reverses per method so each drawer nets to zero.
  assert.deepEqual(
    reversalPayments([{ method: 'CASH', amount: 300 }, { method: 'CARD', amount: 200 }], 500).sort((a, b) => a.method.localeCompare(b.method)),
    [{ method: 'CARD', amount: -200 }, { method: 'CASH', amount: -300 }],
  );
  // Tendered overpayment/change is not refunded again (cap at total).
  assert.deepEqual(reversalPayments([{ method: 'CASH', amount: 1000 }], 800), [{ method: 'CASH', amount: -800 }]);
  assert.deepEqual(reversalPayments([{ method: 'CASH', amount: 300 }], 800), [{ method: 'CASH', amount: -300 }]);
  assert.deepEqual(reversalPayments([], 800), []);
});
