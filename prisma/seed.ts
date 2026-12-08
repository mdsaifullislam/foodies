import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { PERMISSIONS } from '../src/lib/rbac/permissions';
import { ROLE_TEMPLATES, APPROVAL_POLICIES } from '../src/lib/rbac/defaults';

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
    const role = await prisma.role.upsert({
      where: { slug: tpl.slug },
      update: { name: tpl.name, description: tpl.description, isBuiltIn: true, isActive: true },
      create: { name: tpl.name, slug: tpl.slug, description: tpl.description, isBuiltIn: true },
    });
    roleIds.set(tpl.slug, role.id);
    await prisma.rolePermission.deleteMany({ where: { roleId: role.id } });
    await prisma.rolePermission.createMany({
      data: tpl.permissions.filter((k) => byKey.has(k)).map((k) => ({ roleId: role.id, permissionId: byKey.get(k)! })),
      skipDuplicates: true,
    });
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

  // One demo user per role. Username = role slug without dashes (superadmin, branchmanager, ...)
  // Password for every demo account: "password" (bcrypt-hashed, never stored in plain text).
  const passwordHash = await bcrypt.hash('password', 10);
  for (const tpl of ROLE_TEMPLATES) {
    const username = tpl.slug.replace(/-/g, '');
    const user = await prisma.user.upsert({
      where: { username },
      update: { passwordHash, isActive: true, allBranches: tpl.slug === 'super-admin' || tpl.slug === 'restaurant-owner' || tpl.slug === 'general-manager' },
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

  // Demo products
  await prisma.product.upsert({ where: { id: 1 }, update: {}, create: { name: 'Grilled Chicken Salad', price: 450, branchId: main.id } }).catch(() => undefined);
  console.log(`Seeded ${PERMISSIONS.length} permissions, ${ROLE_TEMPLATES.length} roles, 2 branches (${main.code}, ${branchB.code}), ${APPROVAL_POLICIES.length} approval policies.`);
}

main().finally(() => prisma.$disconnect());
