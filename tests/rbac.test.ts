import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aggregatePermissions, hasPermission, hasAnyPermission, hasAllPermissions, requirePermissionFrom, canAccessBranch, branchScopeWhere, branchOrWhere, requiresApproval, canDecideApproval, APPROVAL_ACTION_DEFAULTS, APPROVAL_REQUEST_ACTIONS, approvalRecordRef, AuthError, type EffectiveAccess } from '../src/lib/rbac/engine';
import { requirePermissionWith } from '../src/lib/rbac/auth-guard';
import { createSessionToken, verifySessionToken } from '../src/lib/rbac/session';
import { PERMISSION_KEYS } from '../src/lib/rbac/permissions';
import { ROLE_TEMPLATES, APPROVAL_POLICIES } from '../src/lib/rbac/defaults';

function access(perms: string[], branchIds = [1], allBranches = false, userId = 1): EffectiveAccess {
  return { userId, permissions: new Set(perms), branchIds, allBranches };
}

test('registry contains all user-listed permission keys', () => {
  const required = ['dashboard.view','pos.access','pos.create_order','pos.edit_order','pos.cancel_order','pos.apply_discount','pos.override_price','orders.view','orders.edit','orders.delete','orders.refund','kitchen.view','kitchen.update_status','products.view','products.create','products.edit','products.delete','products.change_price','inventory.view','inventory.adjust_stock','inventory.manage_wastage','purchases.create','customers.view','customers.create','employees.manage','roles.view','roles.create','roles.assign_permissions','reports.view','reports.export','finance.view','expenses.manage','settings.manage','backups.create','backups.restore','audit_logs.view'];
  for (const k of required) assert.ok(PERMISSION_KEYS.includes(k), `missing ${k}`);
});

test('authorized access: granted permission passes', () => {
  const a = access(['products.view']);
  assert.equal(hasPermission(a, 'products.view'), true);
  assert.doesNotThrow(() => requirePermissionFrom(a, 'products.view'));
});

test('unauthorized: missing permission throws 403', () => {
  const a = access(['products.view']);
  assert.throws(() => requirePermissionFrom(a, 'products.change_price'), (e: unknown) => e instanceof AuthError && e.status === 403);
});

test('unauthenticated throws 401', () => {
  assert.throws(() => requirePermissionFrom(null, 'dashboard.view'), (e: unknown) => e instanceof AuthError && e.status === 401);
  assert.equal(hasPermission(null, 'dashboard.view'), false);
});

test('hasAny / hasAll', () => {
  const a = access(['a.b', 'c.d']);
  assert.equal(hasAnyPermission(a, ['x.y', 'a.b']), true);
  assert.equal(hasAllPermissions(a, ['a.b', 'c.d']), true);
  assert.equal(hasAllPermissions(a, ['a.b', 'z.z']), false);
});

test('permission changes take effect on re-aggregation', () => {
  const before = aggregatePermissions([['products.view']]);
  assert.equal(before.has('products.edit'), false);
  const after = aggregatePermissions([['products.view', 'products.edit']]);
  assert.equal(after.has('products.edit'), true);
});

test('role change changes effective permissions', () => {
  const cashier = ROLE_TEMPLATES.find((r) => r.slug === 'cashier')!;
  const waiter = ROLE_TEMPLATES.find((r) => r.slug === 'waiter')!;
  const asCashier = aggregatePermissions([cashier.permissions]);
  const asWaiter = aggregatePermissions([waiter.permissions]);
  assert.equal(asCashier.has('pos.process_payment'), true);
  assert.equal(asWaiter.has('pos.process_payment'), false);
});

test('multi-role aggregation is a union', () => {
  const s = aggregatePermissions([['a.b'], ['c.d']]);
  assert.deepEqual([...s].sort(), ['a.b', 'c.d']);
});

test('individual GRANT adds a permission beyond the role', () => {
  const s = aggregatePermissions([['products.view']], [{ key: 'products.change_price', effect: 'GRANT' }]);
  assert.equal(s.has('products.change_price'), true);
});

test('DENY overrides a role grant', () => {
  const s = aggregatePermissions([['products.view', 'reports.view']], [{ key: 'reports.view', effect: 'DENY' }]);
  assert.equal(s.has('reports.view'), false);
  assert.equal(s.has('products.view'), true);
});

test('DENY overrides an individual GRANT of the same key', () => {
  const s = aggregatePermissions([[]], [{ key: 'x.y', effect: 'GRANT' }, { key: 'x.y', effect: 'DENY' }]);
  assert.equal(s.has('x.y'), false);
});

test('branch isolation: Branch A user denied Branch B', () => {
  const a = access(['orders.view'], [1]);
  assert.equal(canAccessBranch(a, 1), true);
  assert.equal(canAccessBranch(a, 2), false);
});

test('branch scope filter excludes other branches', () => {
  const a = access(['orders.view'], [1]);
  assert.deepEqual(branchScopeWhere(a), { branchId: { in: [1] } });
  const all = access(['orders.view'], [], true);
  assert.deepEqual(branchScopeWhere(all), {});
  const none = access(['orders.view'], []);
  assert.deepEqual(branchScopeWhere(none), { branchId: { in: [] } }); // matches nothing
});

test('branchOrWhere: all-branches gets no restriction, branch user gets global + own rows', () => {
  const all = access(['products.view'], [], true);
  assert.deepEqual(branchOrWhere(all), {}); // NOT an OR operand — Prisma OR with {} hid branch rows from Super Admin (live bug, 2026-12-09)
  const a = access(['products.view'], [1]);
  assert.deepEqual(branchOrWhere(a), { OR: [{ branchId: null }, { branchId: { in: [1] } }] });
});

test('all-branches user can access any branch', () => {
  const a = access(['orders.view'], [], true);
  assert.equal(canAccessBranch(a, 99), true);
});

test('approval: discount above 10% threshold requires approval, below does not', () => {
  const policies = APPROVAL_POLICIES.map((p) => ({ ...p, requiresApproval: true }));
  assert.ok(requiresApproval(policies, 'pos.apply_discount', 15));
  assert.equal(requiresApproval(policies, 'pos.apply_discount', 5), null);
  assert.equal(requiresApproval(policies, 'pos.apply_discount', 10), null);
});

test('approval: threshold-less actions always require approval', () => {
  const policies = APPROVAL_POLICIES.map((p) => ({ ...p, requiresApproval: true }));
  assert.ok(requiresApproval(policies, 'orders.refund'));
  assert.ok(requiresApproval(policies, 'pos.override_price'));
});

test('approval: only an approver can decide, and never self-approve', () => {
  const policy = { action: 'orders.refund', requiresApproval: true, threshold: null, approverPermission: 'approvals.decide' };
  const approver = access(['approvals.decide'], [1], false, 2);
  const plain = access(['orders.view'], [1], false, 3);
  assert.equal(canDecideApproval(approver, policy, 1), true);
  assert.equal(canDecideApproval(plain, policy, 1), false);
  assert.equal(canDecideApproval(approver, policy, 2), false); // self-approval blocked
});

test('session: valid token accepted, expired and tampered rejected', () => {
  const secret = 'test-secret';
  const now = 1_700_000_000;
  const token = createSessionToken(42, secret, 3600, now);
  assert.equal(verifySessionToken(token, secret, now + 10)?.uid, 42);
  assert.equal(verifySessionToken(token, secret, now + 3601), null); // expired
  assert.equal(verifySessionToken(token + 'x', secret, now + 10), null); // tampered
  assert.equal(verifySessionToken(token, 'wrong-secret', now + 10), null);
  assert.equal(verifySessionToken(null, secret), null);
});

test('guard wrapper with injected loader: direct API-style access is blocked without permission', async () => {
  const loader = async () => access(['dashboard.view']);
  await assert.rejects(() => requirePermissionWith(loader, 'finance.view'), (e: unknown) => e instanceof AuthError && e.status === 403);
  const ok = await requirePermissionWith(loader, 'dashboard.view');
  assert.equal(ok.userId, 1);
  await assert.rejects(() => requirePermissionWith(async () => null, 'dashboard.view'), (e: unknown) => e instanceof AuthError && e.status === 401);
});

test('default roles: Super Admin has all, Kitchen Staff has no finance/reports, Cashier has no price change', () => {
  const bySlug = (s: string) => ROLE_TEMPLATES.find((r) => r.slug === s)!;
  assert.equal(bySlug('super-admin').permissions.length, PERMISSION_KEYS.length);
  const kitchen = aggregatePermissions([bySlug('kitchen-staff').permissions]);
  assert.equal(kitchen.has('finance.view'), false);
  assert.equal(kitchen.has('reports.view'), false);
  const cashier = aggregatePermissions([bySlug('cashier').permissions]);
  assert.equal(cashier.has('products.change_price'), false);
  const owner = aggregatePermissions([bySlug('restaurant-owner').permissions]);
  assert.equal(owner.has('backups.restore'), false);
});

test('approval: missing policy row fails closed for known actions, explicit opt-out respected', () => {
  // No policies at all (rows deleted / never seeded): known actions still gated.
  assert.ok(requiresApproval([], 'orders.refund'));
  assert.ok(requiresApproval([], 'inventory.adjust_stock'));
  assert.ok(requiresApproval([], 'pos.apply_discount', 15));
  assert.equal(requiresApproval([], 'pos.apply_discount', 5), null); // default 10% threshold still applies
  // Unknown action with no policy: not gated.
  assert.equal(requiresApproval([], 'unknown.action'), null);
  // Stored requiresApproval=false is an explicit admin opt-out.
  const optedOut = [{ action: 'orders.refund', requiresApproval: false, threshold: null, approverPermission: 'approvals.decide' }];
  assert.equal(requiresApproval(optedOut, 'orders.refund'), null);
});

test('approval: engine defaults stay in sync with seeded policy templates', () => {
  assert.deepEqual(
    APPROVAL_ACTION_DEFAULTS.map((p) => [p.action, p.threshold, p.approverPermission]),
    APPROVAL_POLICIES.map((p) => [p.action, p.threshold, p.approverPermission]),
  );
});

test('approval: generic approvals.decide does not bypass a stricter approverPermission', () => {
  const strict = { action: 'orders.refund', requiresApproval: true, threshold: null, approverPermission: 'orders.approve' };
  assert.equal(canDecideApproval(access(['approvals.decide'], [1], false, 2), strict, 1), false);
  assert.equal(canDecideApproval(access(['orders.approve'], [1], false, 2), strict, 1), true);
  // Default policies use approverPermission=approvals.decide, so holders still decide.
  const dflt = APPROVAL_ACTION_DEFAULTS.find((p) => p.action === 'orders.refund')!;
  assert.equal(canDecideApproval(access(['approvals.decide'], [1], false, 2), dflt, 1), true);
});

test('approval: request-action whitelist and record refs', () => {
  assert.deepEqual([...APPROVAL_REQUEST_ACTIONS], ['pos.apply_discount', 'orders.refund', 'pos.cancel_order', 'inventory.adjust_stock']);
  assert.deepEqual(approvalRecordRef('orders.refund', { orderId: 7 }), { field: 'orderId', id: 7 });
  assert.deepEqual(approvalRecordRef('inventory.adjust_stock', { inventoryItemId: 3, delta: -2 }), { field: 'inventoryItemId', id: 3 });
  assert.equal(approvalRecordRef('orders.refund', {}), null);
  assert.equal(approvalRecordRef('orders.refund', { orderId: 'x' }), null);
  assert.equal(approvalRecordRef('finance.delete', { orderId: 7 }), null);
});
