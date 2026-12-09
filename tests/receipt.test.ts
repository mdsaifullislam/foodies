import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatReceiptText, center, row, THERMAL_WIDTH } from '../src/lib/pos/receipt';

const order = {
  id: 9,
  type: 'DINE_IN',
  createdAt: new Date('2026-12-09T07:58:00'),
  subtotal: 849,
  discountPercent: 0,
  discountAmount: 0,
  taxPercent: 5,
  taxAmount: 42.45,
  total: 891.45,
  paymentStatus: 'PAID',
  branchName: 'Main Branch',
  branchAddress: 'Dhaka',
  tableName: 'T1',
  customerName: null,
  cashierName: 'Cashier Demo',
  items: [{ name: 'Beef Pepperoni Pizza', quantity: 1, unitPrice: 849, lineTotal: 849 }],
  payments: [{ method: 'CASH', amount: 891.45 }],
};

test('thermal receipt: every line fits 42 columns (80mm Font A)', () => {
  const text = formatReceiptText(order, 'Foodies Restaurant');
  for (const line of text.split('\n')) {
    assert.ok(line.length <= THERMAL_WIDTH, `line too long (${line.length}): ${line}`);
  }
});

test('thermal receipt: contains header, separators, totals and payment', () => {
  const text = formatReceiptText(order, 'Foodies Restaurant');
  assert.match(text, /FOODIES RESTAURANT/);
  assert.match(text, /={42}/);
  assert.match(text, /-{42}/);
  assert.match(text, /TOTAL \(BDT\)\s+891\.45/);
  assert.match(text, /Paid \(CASH\)\s+891\.45/);
  assert.match(text, /1 x 849\.00\s+849\.00/);
  assert.match(text, /Thank you for dining with us!/);
});

test('thermal receipt: long item names wrap instead of overflowing', () => {
  const long = { ...order, items: [{ name: 'Extra Special Double Cheese Blast Burger With Fries', quantity: 2, unitPrice: 550, lineTotal: 1100 }] };
  const text = formatReceiptText(long, 'Foodies Restaurant');
  for (const line of text.split('\n')) assert.ok(line.length <= THERMAL_WIDTH, line);
  assert.match(text, /2 x 550\.00\s+1,100\.00/);
});

test('thermal helpers: center and row align to width', () => {
  assert.equal(center('HI', 6), '  HI');
  assert.equal(row('A', '1', 6), 'A    1');
  assert.equal(row('Subtotal', '849.00').length, THERMAL_WIDTH);
});
