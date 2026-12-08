import { PERMISSION_KEYS } from './permissions';

/**
 * Default role templates — DATA, not component logic.
 * Administrators can change any of this at runtime via the role matrix;
 * these are only the starting templates used by the seed.
 * Helpers: `allExcept(...)`, `mods('products','inventory')` (all keys in modules).
 */
const all = PERMISSION_KEYS;
function mods(...modules: string[]): string[] {
  return all.filter((k) => modules.includes(k.split('.')[0]));
}
function only(...keys: string[]): string[] {
  return keys;
}
function union(...lists: string[][]): string[] {
  return [...new Set(lists.flat())];
}
function allExcept(...keys: string[]): string[] {
  return all.filter((k) => !keys.includes(k));
}

export interface RoleTemplate {
  name: string;
  slug: string;
  description: string;
  permissions: string[];
}

export const ROLE_TEMPLATES: RoleTemplate[] = [
  {
    name: 'Super Admin', slug: 'super-admin',
    description: 'Full system access, including technical administration.',
    permissions: all,
  },
  {
    name: 'Restaurant Owner', slug: 'restaurant-owner',
    description: 'Full business access; excludes technical restore unless granted.',
    permissions: allExcept('backups.restore'),
  },
  {
    name: 'General Manager', slug: 'general-manager',
    description: 'Operational and financial management across branches.',
    permissions: allExcept('backups.restore', 'backups.create', 'roles.delete', 'settings.manage'),
  },
  {
    name: 'Branch Manager', slug: 'branch-manager',
    description: 'Full access within assigned branches.',
    permissions: union(
      mods('dashboard', 'pos', 'orders', 'kitchen', 'products', 'inventory', 'purchases', 'customers', 'tables', 'payments', 'approvals'),
      only('employees.view', 'employees.create', 'employees.edit', 'reports.view', 'reports.export', 'finance.view', 'expenses.view', 'expenses.create', 'expenses.edit', 'audit_logs.view', 'attendance.view', 'attendance.manage', 'branches.view'),
    ),
  },
  {
    name: 'Cashier', slug: 'cashier',
    description: 'POS, orders, payments and receipts.',
    permissions: union(mods('pos', 'payments'), only('dashboard.view', 'orders.view', 'orders.create', 'orders.edit', 'customers.view', 'customers.create', 'products.view', 'approvals.create', 'approvals.view')),
  },
  {
    name: 'Waiter', slug: 'waiter',
    description: 'Tables, customers and order creation.',
    permissions: union(mods('tables'), only('dashboard.view', 'orders.view', 'orders.create', 'orders.edit', 'customers.view', 'customers.create', 'products.view', 'pos.access', 'pos.create_order')),
  },
  {
    name: 'Kitchen Manager', slug: 'kitchen-manager',
    description: 'Kitchen orders and kitchen operations.',
    permissions: union(mods('kitchen'), only('dashboard.view', 'orders.view', 'orders.edit', 'inventory.view', 'products.view', 'approvals.create', 'approvals.view')),
  },
  {
    name: 'Kitchen Staff', slug: 'kitchen-staff',
    description: 'Assigned kitchen station and order status updates.',
    permissions: only('dashboard.view', 'kitchen.view', 'kitchen.update_status', 'orders.view'),
  },
  {
    name: 'Inventory Manager', slug: 'inventory-manager',
    description: 'Products, stock, ingredients and purchases.',
    permissions: union(mods('inventory', 'purchases'), only('dashboard.view', 'products.view', 'products.create', 'products.edit', 'products.change_price', 'reports.view', 'approvals.create', 'approvals.view')),
  },
  {
    name: 'Accountant', slug: 'accountant',
    description: 'Finance, expenses and financial reports.',
    permissions: union(mods('finance', 'expenses'), only('dashboard.view', 'reports.view', 'reports.export', 'reports.finance_view', 'orders.view', 'payments.view', 'audit_logs.view', 'approvals.create', 'approvals.view')),
  },
  {
    name: 'HR Manager', slug: 'hr-manager',
    description: 'Employee records, attendance and HR reports.',
    permissions: union(mods('attendance'), only('dashboard.view', 'employees.view', 'employees.create', 'employees.edit', 'employees.delete', 'employees.manage', 'roles.view', 'roles.assign_users', 'reports.view', 'reports.export', 'branches.view')),
  },
];

export interface ApprovalPolicyTemplate {
  action: string;
  description: string;
  threshold: number | null;
  approverPermission: string;
}

export const APPROVAL_POLICIES: ApprovalPolicyTemplate[] = [
  { action: 'pos.apply_discount', description: 'Discount above threshold (%) requires manager approval', threshold: 10, approverPermission: 'approvals.decide' },
  { action: 'pos.override_price', description: 'Manual price override always requires approval', threshold: null, approverPermission: 'approvals.decide' },
  { action: 'orders.refund', description: 'Refunds always require approval', threshold: null, approverPermission: 'approvals.decide' },
  { action: 'pos.cancel_order', description: 'Cancelling a paid order requires approval', threshold: null, approverPermission: 'approvals.decide' },
  { action: 'inventory.adjust_stock', description: 'Stock adjustment always requires approval', threshold: null, approverPermission: 'approvals.decide' },
  { action: 'pos.adjust_drawer', description: 'Cash drawer adjustment always requires approval', threshold: null, approverPermission: 'approvals.decide' },
  { action: 'finance.delete', description: 'Deleting a financial record always requires approval', threshold: null, approverPermission: 'approvals.decide' },
];
