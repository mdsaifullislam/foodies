import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { PERMISSIONS } from '../src/lib/rbac/permissions';
import { ROLE_TEMPLATES, APPROVAL_POLICIES } from '../src/lib/rbac/defaults';
import { MENU_PHOTO_BY_NAME, menuPhotoFor } from '../src/lib/menu-photos';

const prisma = new PrismaClient();

async function main() {
  // Permissions (registry -> DB)
  for (const perm of PERMISSIONS) {
    await prisma.permission.upsert({
      where: { key: perm.key },
      update: { module: perm.module, resource: perm.resource, action: perm.action, description: perm.description },
      create: perm,
    });
  }
  const allPerms = await prisma.permission.findMany();
  const byKey = new Map(allPerms.map((p) => [p.key, p.id]));

  // Roles + role permissions (templates are data in src/lib/rbac/defaults.ts)
  const roleIds = new Map<string, number>();
  for (const tpl of ROLE_TEMPLATES) {
    const existingRole = await prisma.role.findUnique({ where: { slug: tpl.slug } });
    const role = await prisma.role.upsert({
      where: { slug: tpl.slug },
      // Never reactivate a role an admin deactivated.
      update: { name: tpl.name, description: tpl.description, isBuiltIn: true },
      create: { name: tpl.name, slug: tpl.slug, description: tpl.description, isBuiltIn: true },
    });
    roleIds.set(tpl.slug, role.id);
    // Template permissions are a starting point for new roles only.
    // Re-running the seed must not wipe permission customisations made
    // in the admin UI, so existing roles keep their RolePermission rows.
    if (!existingRole) {
      await prisma.rolePermission.createMany({
        data: tpl.permissions.filter((k) => byKey.has(k)).map((k) => ({ roleId: role.id, permissionId: byKey.get(k)! })),
        skipDuplicates: true,
      });
    }
  }

  // Branches
  const main = await prisma.branch.upsert({ where: { code: 'MAIN' }, update: {}, create: { name: 'Main Branch', code: 'MAIN', address: 'Dhaka' } });
  const branchB = await prisma.branch.upsert({ where: { code: 'CTG' }, update: {}, create: { name: 'Chattogram Branch', code: 'CTG', address: 'Chattogram' } });

  // Approval policies
  for (const policy of APPROVAL_POLICIES) {
    await prisma.approvalPolicy.upsert({
      where: { action: policy.action },
      update: { description: policy.description, threshold: policy.threshold, approverPermission: policy.approverPermission, requiresApproval: true },
      create: { ...policy, requiresApproval: true },
    });
  }

  // Demo users + demo business data are only seeded in demo mode
  // (DEMO_MODE=true, or NEXT_PUBLIC_DEMO_MODE=true to match the login
  // page flag). A production seed creates permissions, roles, branches
  // and approval policies only — no known-password accounts.
  const demoMode = process.env.DEMO_MODE === 'true' || process.env.NEXT_PUBLIC_DEMO_MODE === 'true';
  if (!demoMode) {
    console.log(`Seeded ${PERMISSIONS.length} permissions, ${ROLE_TEMPLATES.length} roles, 2 branches (${main.code}, ${branchB.code}), ${APPROVAL_POLICIES.length} approval policies. Demo mode off: no demo users or demo business data.`);
    return;
  }

  // One demo user per role. Username = role slug without dashes (superadmin, branchmanager, ...)
  // Password for every demo account: "password" (bcrypt-hashed, never stored in plain text).
  const passwordHash = await bcrypt.hash('password', 10);
  for (const tpl of ROLE_TEMPLATES) {
    const username = tpl.slug.replace(/-/g, '');
    const user = await prisma.user.upsert({
      where: { username },
      // Never reset an existing account's password or reactivate it:
      // re-running the seed must not undo an admin's password change
      // or deactivation.
      update: {},
      create: { username, email: `${username}@foodies.local`, passwordHash, allBranches: tpl.slug === 'super-admin' || tpl.slug === 'restaurant-owner' || tpl.slug === 'general-manager' },
    });
    await prisma.employee.upsert({
      where: { userId: user.id },
      update: {},
      create: { userId: user.id, firstName: tpl.name, lastName: 'Demo', branchId: main.id },
    });
    await prisma.userRole.upsert({ where: { userId_roleId: { userId: user.id, roleId: roleIds.get(tpl.slug)! } }, update: {}, create: { userId: user.id, roleId: roleIds.get(tpl.slug)! } });
    if (!user.allBranches) {
      await prisma.userBranch.upsert({ where: { userId_branchId: { userId: user.id, branchId: main.id } }, update: {}, create: { userId: user.id, branchId: main.id } });
    }
  }

  await seedBusinessData(main.id, branchB.id);
  console.log(`Seeded ${PERMISSIONS.length} permissions, ${ROLE_TEMPLATES.length} roles, 2 branches (${main.code}, ${branchB.code}), ${APPROVAL_POLICIES.length} approval policies + demo business data.`);
}

main().finally(() => prisma.$disconnect());

/**
 * Demo business data (seed data — plausible Dhaka restaurant menu prices in
 * BDT, for demonstration only). Idempotent: skipped once products exist.
 * Settings are always upserted.
 */
async function seedBusinessData(mainId: number, ctgId: number) {
  const settings: [string, string][] = [
    ['restaurant_name', 'Foodies Restaurant'],
    ['currency', 'BDT'],
    ['tax_percent', '5'],
    ['phone', '+880 1700-000000'],
    ['address', 'Dhaka, Bangladesh'],
  ];
  for (const [key, value] of settings) {
    const existing = await prisma.setting.findFirst({ where: { key, branchId: null } });
    if (existing) await prisma.setting.update({ where: { id: existing.id }, data: { value } });
    else await prisma.setting.create({ data: { key, value, branchId: null } });
  }
  // Backfill menu photos by name on every seed run, so reseeding an existing
  // database updates product photos without recreating the products.
  for (const [name, imageUrl] of Object.entries(MENU_PHOTO_BY_NAME)) {
    await prisma.product.updateMany({ where: { name }, data: { imageUrl } });
  }
  if ((await prisma.product.count()) > 1) return; // business data already seeded

  const cashier = await prisma.user.findUnique({ where: { username: 'cashier' } });
  const createdById = cashier!.id;

  const catNames = ['Burgers', 'Pizza', 'Biryani & Rice', 'Grill & Kebab', 'Drinks', 'Desserts'];
  const cats = new Map<string, number>();
  for (let i = 0; i < catNames.length; i++) {
    const c = await prisma.category.create({ data: { name: catNames[i], branchId: mainId, sortOrder: i } });
    cats.set(catNames[i], c.id);
  }

  // Inventory first so product recipes can reference items.
  const invData: [string, string, number, number, number][] = [
    // name, unit, qty, reorder, cost/unit (BDT)
    ['Chicken (whole)', 'kg', 42, 10, 320], ['Beef', 'kg', 25, 8, 750], ['Basmati Rice', 'kg', 80, 20, 140],
    ['Burger Buns', 'pcs', 120, 40, 25], ['Cheese Slices', 'pcs', 90, 30, 18], ['Pizza Dough', 'pcs', 60, 20, 45],
    ['Mozzarella', 'kg', 12, 4, 680], ['Cooking Oil', 'litre', 30, 10, 210], ['Soft Drink Cans', 'pcs', 140, 48, 35],
    ['Coffee Beans', 'kg', 6, 2, 1450], ['Sugar', 'kg', 18, 5, 110], ['Eggs', 'pcs', 200, 60, 12],
  ];
  const inv = new Map<string, number>();
  for (const [name, unit, qty, reorder, cost] of invData) {
    const item = await prisma.inventoryItem.create({ data: { name, unit, quantity: qty, reorderLevel: reorder, costPerUnit: cost, branchId: mainId } });
    inv.set(name, item.id);
    await prisma.stockMovement.create({ data: { inventoryItemId: item.id, type: 'PURCHASE', quantity: qty, note: 'Opening stock (seed)' } });
  }
  // One deliberately low-stock item for the dashboard/report demos.
  const oil = await prisma.inventoryItem.findFirst({ where: { branchId: ctgId, name: 'Cooking Oil' } });
  if (!oil) await prisma.inventoryItem.create({ data: { name: 'Cooking Oil', unit: 'litre', quantity: 3, reorderLevel: 10, costPerUnit: 210, branchId: ctgId } });

  const menu: [string, string, number, number, [string, number][]][] = [
    // name, category, price BDT, cost BDT, recipe [ingredient, qtyPerUnit]
    ['Classic Beef Burger', 'Burgers', 349, 180, [['Beef', 0.15], ['Burger Buns', 1], ['Cheese Slices', 1]]],
    ['Chicken Cheese Burger', 'Burgers', 299, 150, [['Chicken (whole)', 0.12], ['Burger Buns', 1], ['Cheese Slices', 1]]],
    ['Double Smash Burger', 'Burgers', 449, 240, [['Beef', 0.25], ['Burger Buns', 1], ['Cheese Slices', 2]]],
    ['Margherita Pizza', 'Pizza', 549, 260, [['Pizza Dough', 1], ['Mozzarella', 0.12]]],
    ['BBQ Chicken Pizza', 'Pizza', 749, 380, [['Pizza Dough', 1], ['Mozzarella', 0.15], ['Chicken (whole)', 0.15]]],
    ['Beef Pepperoni Pizza', 'Pizza', 849, 430, [['Pizza Dough', 1], ['Mozzarella', 0.15], ['Beef', 0.1]]],
    ['Chicken Biryani', 'Biryani & Rice', 329, 170, [['Basmati Rice', 0.18], ['Chicken (whole)', 0.2], ['Eggs', 1]]],
    ['Beef Tehari', 'Biryani & Rice', 379, 200, [['Basmati Rice', 0.18], ['Beef', 0.15]]],
    ['Egg Fried Rice', 'Biryani & Rice', 249, 110, [['Basmati Rice', 0.15], ['Eggs', 2]]],
    ['Chicken Tikka Kebab', 'Grill & Kebab', 399, 210, [['Chicken (whole)', 0.25]]],
    ['Beef Seekh Kebab', 'Grill & Kebab', 459, 260, [['Beef', 0.2]]],
    ['Grilled Chicken Salad', 'Grill & Kebab', 450, 220, [['Chicken (whole)', 0.15]]],
    ['Soft Drink (Can)', 'Drinks', 60, 35, [['Soft Drink Cans', 1]]],
    ['Cold Coffee', 'Drinks', 180, 80, [['Coffee Beans', 0.02], ['Sugar', 0.02]]],
    ['Chocolate Brownie', 'Desserts', 149, 60, [['Sugar', 0.03], ['Eggs', 1]]],
    ['Cheesecake Slice', 'Desserts', 229, 110, [['Cheese Slices', 1], ['Sugar', 0.02]]],
  ];
  const productIds = new Map<string, number>();
  for (const [name, cat, price, cost, recipe] of menu) {
    const p = await prisma.product.create({
      data: {
        name, price, cost, categoryId: cats.get(cat), branchId: mainId, imageUrl: menuPhotoFor(name) ?? null,
        recipe: recipe.map(([ing, qty]) => ({ inventoryItemId: inv.get(ing)!, qtyPerUnit: qty })),
      },
    });
    productIds.set(name, p.id);
  }

  const tables: [string, number, number][] = [['T1', 4, mainId], ['T2', 4, mainId], ['T3', 2, mainId], ['T4', 6, mainId], ['T5', 4, mainId], ['T6', 8, mainId], ['C1', 4, ctgId], ['C2', 4, ctgId], ['C3', 6, ctgId]];
  const tableIds = new Map<string, number>();
  for (const [name, seats, branchId] of tables) {
    const t = await prisma.diningTable.create({ data: { name, seats, branchId } });
    tableIds.set(name, t.id);
  }

  const custData: [string, string][] = [['Rahim Uddin', '01711000001'], ['Fatema Akter', '01711000002'], ['Tanvir Hasan', '01711000003'], ['Nusrat Jahan', '01711000004']];
  const custIds: number[] = [];
  for (const [name, phone] of custData) {
    const c = await prisma.customer.create({ data: { name, phone, branchId: mainId } });
    custIds.push(c.id);
  }

  // A few orders across statuses (today), computed with the same 5% tax.
  async function demoOrder(items: [string, number][], status: 'PAID' | 'CONFIRMED' | 'PREPARING' | 'READY' | 'SERVED', opts: { table?: string; customer?: number; type?: 'DINE_IN' | 'TAKEAWAY' | 'DELIVERY' } = {}) {
    const lines = items.map(([name, qty]) => ({ name, qty }));
    let subtotal = 0;
    const creates = [] as { productId: number; name: string; unitPrice: number; quantity: number; lineTotal: number }[];
    for (const [name, qty] of items) {
      const p = await prisma.product.findFirst({ where: { name } });
      if (!p) continue;
      subtotal += Number(p.price) * qty;
      creates.push({ productId: p.id, name: p.name, unitPrice: Number(p.price), quantity: qty, lineTotal: Number(p.price) * qty });
    }
    const taxAmount = Math.round(subtotal * 0.05 * 100) / 100;
    const total = subtotal + taxAmount;
    const order = await prisma.order.create({
      data: {
        branchId: mainId, createdById, type: opts.type ?? 'DINE_IN',
        tableId: opts.table ? tableIds.get(opts.table) : null,
        customerId: opts.customer !== undefined ? custIds[opts.customer] : null,
        subtotal, taxPercent: 5, taxAmount, total, status,
        paymentStatus: status === 'PAID' ? 'PAID' : 'UNPAID',
        items: { create: creates },
      },
    });
    if (status === 'PAID') await prisma.payment.create({ data: { orderId: order.id, method: 'CASH', amount: total, recordedById: createdById } });
    if (opts.table && ['CONFIRMED', 'PREPARING', 'READY'].includes(status)) await prisma.diningTable.update({ where: { id: tableIds.get(opts.table) }, data: { status: 'OCCUPIED' } });
    return order;
  }
  await demoOrder([['Classic Beef Burger', 2], ['Soft Drink (Can)', 2]], 'PAID', { table: 'T1', customer: 0 });
  await demoOrder([['Chicken Biryani', 3]], 'PAID', { table: 'T2', customer: 1 });
  await demoOrder([['BBQ Chicken Pizza', 1], ['Cold Coffee', 2]], 'PREPARING', { table: 'T4', customer: 2 });
  await demoOrder([['Margherita Pizza', 1]], 'CONFIRMED', { type: 'TAKEAWAY' });
  await demoOrder([['Beef Seekh Kebab', 2], ['Egg Fried Rice', 2]], 'READY', { table: 'T5', customer: 3 });
  await demoOrder([['Double Smash Burger', 1], ['Chocolate Brownie', 2]], 'SERVED', { table: 'T3', customer: 0 });

  const expenses: [string, string, number][] = [['Daily vegetables & herbs', 'Kitchen Supplies', 4500], ['Gas cylinder refill', 'Utilities', 1800], ['Staff lunch', 'Staff', 2400], ['Napkins & packaging', 'Supplies', 1250]];
  for (const [title, category, amount] of expenses) await prisma.expense.create({ data: { title, category, amount, branchId: mainId, createdById } });

  const purchase = await prisma.purchase.create({
    data: {
      supplier: 'Dhaka Fresh Wholesale', branchId: mainId, createdById, status: 'RECEIVED', receivedAt: new Date(), total: 320 * 20 + 140 * 25,
      items: { create: [
        { inventoryItemId: inv.get('Chicken (whole)'), name: 'Chicken (whole)', unit: 'kg', quantity: 20, unitCost: 320, lineTotal: 6400 },
        { inventoryItemId: inv.get('Basmati Rice'), name: 'Basmati Rice', unit: 'kg', quantity: 25, unitCost: 140, lineTotal: 3500 },
      ] },
    },
  });
  void purchase;
  await prisma.purchase.create({
    data: {
      supplier: 'Chattogram Dairy & Co', branchId: mainId, createdById, status: 'PENDING', total: 680 * 5,
      items: { create: [{ name: 'Mozzarella', unit: 'kg', quantity: 5, unitCost: 680, lineTotal: 3400 }] },
    },
  });
}
