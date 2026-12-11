import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aggregatePermissions, hasPermission, hasAnyPermission, hasAllPermissions, requirePermissionFrom, canAccessBranch, branchScopeWhere, branchOrWhere, requiresApproval, canDecideApproval, excessGrantedPermissions, potentialPermissions, hasFullAccess, AuthError, type EffectiveAccess } from '../src/lib/rbac/engine';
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

test('escalation cap: HR cannot grant Super Admin permissions they do not hold', () => {
  const hr = access(ROLE_TEMPLATES.find((r) => r.slug === 'hr-manager')!.permissions);
  const excess = excessGrantedPermissions(hr, new Set(), new Set(PERMISSION_KEYS));
  assert.ok(excess.includes('backups.restore'));
  assert.ok(excess.includes('settings.manage'));
  assert.ok(!excess.includes('employees.view')); // HR holds this one
});

test('escalation cap: granting only held permissions is allowed; retained access is not excess', () => {
  const hr = access(['employees.view', 'roles.assign_users']);
  assert.deepEqual(excessGrantedPermissions(hr, new Set(), new Set(['employees.view'])), []);
  // Target already had finance.view before the edit: retaining it is not a grant.
  assert.deepEqual(excessGrantedPermissions(hr, new Set(['finance.view']), new Set(['finance.view', 'employees.view'])), []);
  // But adding it fresh is.
  assert.deepEqual(excessGrantedPermissions(hr, new Set(), new Set(['finance.view'])), ['finance.view']);
});

test('escalation cap: self-escalation via DENY-override removal is excess', () => {
  // Actor == target. Role grants finance.view but a DENY override removes it,
  // so effective before lacks it; removing the DENY would gain it net-new.
  const before = aggregatePermissions([['finance.view', 'employees.view']], [{ key: 'finance.view', effect: 'DENY' }]);
  const actor = access([...before]);
  const after = aggregatePermissions([['finance.view', 'employees.view']], []);
  assert.deepEqual(excessGrantedPermissions(actor, before, after), ['finance.view']);
});

test('escalation cap: inactive-role assignment counts toward the cap (two-step bypass)', () => {
  // Actor holds roles.assign_users + roles.edit but not finance.view.
  const actor = access(['roles.assign_users', 'roles.edit', 'employees.view']);
  // Assigning an INACTIVE role carrying finance.view: potentialPermissions
  // counts it regardless of the role's isActive, so the cap rejects it
  // instead of passing on an empty after-set.
  const before = potentialPermissions([['employees.view']]);
  const after = potentialPermissions([['employees.view'], ['finance.view', 'settings.manage']]);
  assert.deepEqual(excessGrantedPermissions(actor, before, after), ['finance.view', 'settings.manage']);
  // Retained inactive role on an unrelated edit is not a fresh grant.
  assert.deepEqual(excessGrantedPermissions(actor, after, after), []);
  // DENY override still wins in the potential set.
  const denied = potentialPermissions([['finance.view']], [{ key: 'finance.view', effect: 'DENY' }]);
  assert.equal(denied.has('finance.view'), false);
});

test('escalation cap: reactivating a role requires holding all its permissions', () => {
  const actor = access(['roles.edit', 'employees.view']);
  // Role reactivation is capped against an empty before-set.
  assert.deepEqual(
    excessGrantedPermissions(actor, new Set(), new Set(['employees.view', 'finance.view'])),
    ['finance.view'],
  );
  assert.deepEqual(excessGrantedPermissions(actor, new Set(), new Set(['employees.view'])), []);
});

test('escalation cap: full-access actor (Super Admin) can grant anything', () => {
  const superAdmin = access(PERMISSION_KEYS, [], true);
  assert.equal(hasFullAccess(superAdmin, PERMISSION_KEYS), true);
  assert.deepEqual(excessGrantedPermissions(superAdmin, new Set(), new Set(PERMISSION_KEYS)), []);
  const owner = access(PERMISSION_KEYS.filter((k) => k !== 'backups.restore'), [], true);
  assert.equal(hasFullAccess(owner, PERMISSION_KEYS), false);
  assert.equal(hasFullAccess(null, PERMISSION_KEYS), false);
});
