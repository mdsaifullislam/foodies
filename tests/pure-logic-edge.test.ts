import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { PERMISSIONS, PERMISSION_KEYS, MODULES, permissionsByModule } from '../src/lib/rbac/permissions';
import { ROLE_TEMPLATES, APPROVAL_POLICIES } from '../src/lib/rbac/defaults';
import { verifySessionToken } from '../src/lib/rbac/session';
import {
  computeTotals, paymentStatusFor, canTransition, KITCHEN_STATUSES,
  computeStockDeductions, isLowStock, ORDER_TRANSITIONS, type OrderStatusLike,
} from '../src/lib/pos/logic';
import { slugifyMenuName, menuPhotoFor, productPhoto } from '../src/lib/menu-photos';
import { center, row, formatReceiptText, THERMAL_WIDTH } from '../src/lib/pos/receipt';

// --- Permission registry integrity (seed + admin matrix are generated from it) ---

test('registry: keys are unique and module prefix matches the key', () => {
  assert.equal(new Set(PERMISSION_KEYS).size, PERMISSION_KEYS.length, 'duplicate permission keys');
  for (const p of PERMISSIONS) {
    assert.equal(p.module, p.key.split('.')[0], `${p.key} module mismatch`);
    assert.ok(p.action.length > 0 && p.description.length > 0, `${p.key} missing action/description`);
  }
});

test('registry: permissionsByModule partitions every key exactly once', () => {
  const grouped = permissionsByModule();
  assert.deepEqual(Object.keys(grouped).sort(), [...MODULES].sort());
  const flat = Object.values(grouped).flat().map((p) => p.key);
  assert.equal(flat.length, PERMISSION_KEYS.length);
  assert.deepEqual(new Set(flat), new Set(PERMISSION_KEYS));
  for (const [mod, perms] of Object.entries(grouped)) {
    for (const p of perms) assert.equal(p.module, mod);
  }
});

// --- Default role templates ---

test('role templates: unique slugs, only registry keys, no duplicate grants', () => {
  const slugs = ROLE_TEMPLATES.map((r) => r.slug);
  assert.equal(new Set(slugs).size, slugs.length, 'duplicate role slug');
  const valid = new Set(PERMISSION_KEYS);
  for (const role of ROLE_TEMPLATES) {
    assert.equal(new Set(role.permissions).size, role.permissions.length, `${role.slug} duplicate grant`);
    for (const key of role.permissions) assert.ok(valid.has(key), `${role.slug} grants unknown key ${key}`);
  }
});

test('role templates: owner/GM exclusions hold, only Super Admin can restore backups', () => {
  const bySlug = new Map(ROLE_TEMPLATES.map((r) => [r.slug, new Set(r.permissions)]));
  assert.ok(!bySlug.get('restaurant-owner')!.has('backups.restore'));
  for (const key of ['backups.restore', 'backups.create', 'roles.delete', 'settings.manage']) {
    assert.ok(!bySlug.get('general-manager')!.has(key), `GM must not have ${key}`);
  }
  const restorers = ROLE_TEMPLATES.filter((r) => r.permissions.includes('backups.restore')).map((r) => r.slug);
  assert.deepEqual(restorers, ['super-admin']);
  // HR can assign users but must not be able to grant permissions or decide approvals.
  const hr = bySlug.get('hr-manager')!;
  assert.ok(hr.has('roles.assign_users'));
  assert.ok(!hr.has('roles.assign_permissions') && !hr.has('approvals.decide'));
});

test('approval policies: unique actions, approver permission exists in registry', () => {
  const actions = APPROVAL_POLICIES.map((p) => p.action);
  assert.equal(new Set(actions).size, actions.length, 'duplicate approval action');
  for (const p of APPROVAL_POLICIES) {
    assert.ok(PERMISSION_KEYS.includes(p.approverPermission), `${p.action} approver ${p.approverPermission} not in registry`);
    assert.ok(p.threshold === null || p.threshold > 0, `${p.action} threshold must be null or positive`);
  }
});

// --- POS totals clamping / boundaries ---

test('totals: discount clamps to 0-100%, negative tax ignored, empty cart is zero', () => {
  const line = [{ productId: 1, unitPrice: 200, quantity: 1 }];
  assert.equal(computeTotals(line, 150, 5).total, 0, 'over-100% discount must not go negative');
  assert.equal(computeTotals(line, -20, 0).discountAmount, 0);
  assert.equal(computeTotals(line, 0, -5).taxAmount, 0);
  assert.deepEqual(computeTotals([], 10, 5), { subtotal: 0, discountAmount: 0, taxableAmount: 0, taxAmount: 0, total: 0 });
  const full = computeTotals(line, 100, 5);
  assert.equal(full.taxableAmount, 0);
  assert.equal(full.taxAmount, 0, 'no tax on a fully discounted order');
});

test('payment status: exact-total and rounding boundaries', () => {
  assert.equal(paymentStatusFor(100, 100), 'PAID');
  assert.equal(paymentStatusFor(100, 99.999), 'PAID', 'rounds to total');
  assert.equal(paymentStatusFor(100, 99.99), 'PARTIAL');
  assert.equal(paymentStatusFor(100, 0), 'UNPAID');
  assert.equal(paymentStatusFor(0, 0), 'UNPAID');
});

test('transitions: terminal states have no exits, kitchen board order is the flow order', () => {
  for (const terminal of ['CANCELLED', 'REFUNDED'] as OrderStatusLike[]) {
    assert.deepEqual(ORDER_TRANSITIONS[terminal], []);
    for (const to of Object.keys(ORDER_TRANSITIONS) as OrderStatusLike[]) {
      assert.equal(canTransition(terminal, to), false, `${terminal} -> ${to} must be blocked`);
    }
  }
  assert.equal(canTransition('PAID', 'CANCELLED'), false, 'paid orders cancel via approval endpoint only');
  assert.deepEqual(KITCHEN_STATUSES, ['CONFIRMED', 'PREPARING', 'READY', 'SERVED']);
  for (let i = 0; i < KITCHEN_STATUSES.length - 1; i++) {
    assert.ok(canTransition(KITCHEN_STATUSES[i], KITCHEN_STATUSES[i + 1]));
  }
});

test('stock deductions: null/empty recipes contribute nothing, low-stock is inclusive', () => {
  const out = computeStockDeductions([
    { quantity: 3, recipe: null },
    { quantity: 2 },
    { quantity: 2, recipe: [{ inventoryItemId: 7, qtyPerUnit: 0.5 }] },
  ]);
  assert.deepEqual([...out.entries()], [[7, 1]]);
  assert.equal(isLowStock(5, 5), true, 'at reorder level counts as low');
  assert.equal(isLowStock(5.001, 5), false);
});

// --- Session token malformed input ---

test('session: malformed tokens rejected, wrong secret rejected, forged payload rejected', () => {
  const secret = 'test-secret-at-least-32-characters-long';
  assert.equal(verifySessionToken(undefined, secret), null);
  assert.equal(verifySessionToken('', secret), null);
  assert.equal(verifySessionToken('no-dot-here', secret), null);
  assert.equal(verifySessionToken('.onlysig', secret), null);
  assert.equal(verifySessionToken('onlybody.', secret), null);
  // Correctly signed but payload uid is a string -> must not authenticate.
  const body = Buffer.from(JSON.stringify({ uid: '1', iat: 0, exp: 9999999999 })).toString('base64url');
  const sig = createHmac('sha256', secret).update(body).digest('base64url');
  assert.equal(verifySessionToken(`${body}.${sig}`, secret), null);
  // Signed with a different secret.
  const body2 = Buffer.from(JSON.stringify({ uid: 1, iat: 0, exp: 9999999999 })).toString('base64url');
  const sig2 = createHmac('sha256', 'a-different-secret-value-32-chars!!').update(body2).digest('base64url');
  assert.equal(verifySessionToken(`${body2}.${sig2}`, secret), null);
});

// --- Menu photo slug fallback ---

test('menu photos: slugify strips parentheticals/punctuation, lookup survives case drift', () => {
  assert.equal(slugifyMenuName('Soft Drink (Can)'), 'soft-drink');
  assert.equal(slugifyMenuName('  Beef   Tehari! '), 'beef-tehari');
  assert.equal(menuPhotoFor('CHICKEN BIRYANI'), '/images/menu/chicken-biryani.jpg');
  assert.equal(menuPhotoFor('Unknown Dish'), undefined);
  assert.equal(productPhoto({ name: 'Chicken Biryani', imageUrl: null }), '/images/menu/chicken-biryani.jpg');
  assert.equal(productPhoto({ name: 'Unknown Dish', imageUrl: '/custom.jpg' }), '/custom.jpg');
});

// --- Receipt overflow behaviour ---

test('receipt: center/row truncate instead of overflowing the paper width', () => {
  assert.equal(center('x'.repeat(100)).length, THERMAL_WIDTH);
  const r = row('y'.repeat(100), '1,234.00');
  assert.equal(r.length, THERMAL_WIDTH);
  assert.ok(r.endsWith('1,234.00'), 'value stays flush right');
});

test('receipt: no discount line when discount is zero, payments listed per method', () => {
  const text = formatReceiptText({
    id: 9, type: 'DINE_IN', createdAt: '2026-12-11T12:00:00Z',
    subtotal: 500, discountPercent: 0, discountAmount: 0,
    taxPercent: 5, taxAmount: 25, total: 525,
    paymentStatus: 'PAID', branchName: 'Main',
    items: [{ name: 'Chicken Biryani', quantity: 1, unitPrice: 500, lineTotal: 500 }],
    payments: [{ method: 'CASH', amount: 300 }, { method: 'CARD', amount: 225 }],
  }, 'Foodies');
  assert.ok(!text.includes('Discount ('), 'zero discount must not print a discount line');
  assert.ok(text.includes('Paid (CASH)') && text.includes('Paid (CARD)'));
  assert.ok(text.includes('DINE-IN'));
  for (const line of text.split('\n')) assert.ok(line.length <= THERMAL_WIDTH, line);
});
