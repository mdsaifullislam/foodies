/**
 * Permission registry — the single source of truth for granular permissions.
 * Key format: "module.resource.action" (resource may equal the module for
 * module-level keys such as dashboard.view / pos.access).
 * This registry is DATA: it is seeded into the Permission table and the admin
 * matrix UI is generated from it. No component hardcodes role permissions.
 */
export interface PermissionDef {
  key: string;
  module: string;
  resource: string;
  action: string;
  description: string;
}

function def(key: string, description: string): PermissionDef {
  const parts = key.split('.');
  const module = parts[0];
  const action = parts[parts.length - 1];
  const resource = parts.length > 2 ? parts.slice(1, -1).join('.') : parts[0];
  return { key, module, resource, action, description };
}

export const PERMISSIONS: PermissionDef[] = [
  def('dashboard.view', 'View the dashboard'),
  // POS
  def('pos.access', 'Access the POS terminal'),
  def('pos.create_order', 'Create orders at the POS'),
  def('pos.edit_order', 'Edit orders at the POS'),
  def('pos.cancel_order', 'Cancel orders at the POS'),
  def('pos.apply_discount', 'Apply discounts at the POS'),
  def('pos.override_price', 'Manually override prices at the POS'),
  def('pos.view', 'View the POS screen'),
  def('pos.process_payment', 'Process payments at the POS'),
  def('pos.open_drawer', 'Open / adjust the cash drawer'),
  def('pos.adjust_drawer', 'Adjust cash drawer amounts (approval-gated)'),
  // Orders
  def('orders.view', 'View orders'),
  def('orders.create', 'Create orders'),
  def('orders.edit', 'Edit orders'),
  def('orders.delete', 'Delete orders'),
  def('orders.refund', 'Issue order refunds'),
  def('orders.cancel', 'Cancel orders'),
  def('orders.approve', 'Approve order-related requests'),
  // Kitchen
  def('kitchen.view', 'View kitchen display'),
  def('kitchen.update_status', 'Update kitchen order status'),
  def('kitchen.create', 'Create kitchen items'),
  def('kitchen.edit', 'Edit kitchen items / stations'),
  def('kitchen.delete', 'Delete kitchen items'),
  def('kitchen.approve', 'Approve kitchen operations'),
  // Products
  def('products.view', 'View products / menu items'),
  def('products.create', 'Create products'),
  def('products.edit', 'Edit products'),
  def('products.delete', 'Delete products'),
  def('products.change_price', 'Change product prices'),
  def('products.approve', 'Approve product changes'),
  // Inventory
  def('inventory.view', 'View inventory'),
  def('inventory.create', 'Create inventory items'),
  def('inventory.edit', 'Edit inventory items'),
  def('inventory.delete', 'Delete inventory items'),
  def('inventory.adjust_stock', 'Adjust stock levels (approval-gated)'),
  def('inventory.manage_wastage', 'Record / manage wastage'),
  def('inventory.approve', 'Approve inventory adjustments'),
  // Purchases
  def('purchases.view', 'View purchases'),
  def('purchases.create', 'Create purchases'),
  def('purchases.edit', 'Edit purchases'),
  def('purchases.delete', 'Delete purchases'),
  def('purchases.approve', 'Approve purchases'),
  // Customers
  def('customers.view', 'View customers'),
  def('customers.create', 'Create customers'),
  def('customers.edit', 'Edit customers'),
  def('customers.delete', 'Delete customers'),
  // Employees / HR
  def('employees.view', 'View employees'),
  def('employees.create', 'Create employees'),
  def('employees.edit', 'Edit employees'),
  def('employees.delete', 'Delete employees'),
  def('employees.manage', 'Manage employees (full)'),
  // Roles & permissions
  def('roles.view', 'View roles'),
  def('roles.create', 'Create roles'),
  def('roles.edit', 'Edit roles'),
  def('roles.delete', 'Delete unused custom roles'),
  def('roles.duplicate', 'Duplicate roles'),
  def('roles.assign_permissions', 'Assign / remove permissions on roles'),
  def('roles.assign_users', 'Assign roles to employees / users'),
  // Reports
  def('reports.view', 'View reports'),
  def('reports.create', 'Create reports'),
  def('reports.export', 'Export reports'),
  def('reports.finance_view', 'View financial reports'),
  // Finance & expenses
  def('finance.view', 'View finance'),
  def('finance.create', 'Create financial records'),
  def('finance.edit', 'Edit financial records'),
  def('finance.delete', 'Delete financial records (approval-gated)'),
  def('finance.approve', 'Approve financial operations'),
  def('expenses.view', 'View expenses'),
  def('expenses.create', 'Create expenses'),
  def('expenses.edit', 'Edit expenses'),
  def('expenses.delete', 'Delete expenses'),
  def('expenses.manage', 'Manage expenses (full)'),
  // Settings / system
  def('settings.view', 'View settings'),
  def('settings.manage', 'Manage settings'),
  def('backups.view', 'View backups'),
  def('backups.create', 'Create backups'),
  def('backups.restore', 'Restore backups (technical admin)'),
  def('audit_logs.view', 'View audit logs'),
  def('audit_logs.export', 'Export audit logs'),
  // Approvals
  def('approvals.view', 'View approval requests'),
  def('approvals.decide', 'Approve / reject approval requests'),
  def('approvals.create', 'Create approval requests'),
  // Branches & tables
  def('branches.view', 'View branches'),
  def('branches.create', 'Create branches'),
  def('branches.edit', 'Edit branches'),
  def('branches.delete', 'Delete branches'),
  def('branches.manage', 'Manage branches (full)'),
  def('tables.view', 'View tables'),
  def('tables.create', 'Create tables'),
  def('tables.edit', 'Edit tables / assign tables'),
  def('tables.delete', 'Delete tables'),
  def('payments.view', 'View payments'),
  def('payments.create', 'Record payments'),
  def('payments.refund', 'Refund payments'),
  def('attendance.view', 'View attendance'),
  def('attendance.manage', 'Manage attendance'),
];

export const PERMISSION_KEYS: string[] = PERMISSIONS.map((x) => x.key);
export const MODULES: string[] = [...new Set(PERMISSIONS.map((x) => x.module))];
export function permissionsByModule(): Record<string, PermissionDef[]> {
  const out: Record<string, PermissionDef[]> = {};
  for (const perm of PERMISSIONS) (out[perm.module] ??= []).push(perm);
  return out;
}
