import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { excessGrantedPermissions, hasFullAccess } from '@/lib/rbac/engine';
import { PERMISSION_KEYS } from '@/lib/rbac/permissions';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requirePermission('roles.view');
    const id = Number((await params).id);
    const perms = await prisma.rolePermission.findMany({ where: { roleId: id }, include: { permission: true } });
    return Response.json({ permissions: perms.map((rp) => rp.permission.key) });
  } catch (e) { return handleError(e); }
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await requirePermission('roles.assign_permissions');
    const id = Number((await params).id);
    const { permissions } = await req.json() as { permissions: string[] };
    const role = await prisma.role.findUnique({ where: { id } });
    if (!role) return Response.json({ error: 'Role not found' }, { status: 404 });
    const before = await prisma.rolePermission.findMany({ where: { roleId: id }, include: { permission: true } });
    const valid = await prisma.permission.findMany({ where: { key: { in: permissions ?? [] } } });
    // Escalation cap (issue #3): net-new permissions on the role must be ones
    // the actor holds (a General Manager cannot grant their own role
    // backups.restore/settings.manage). Built-in roles are stricter: only a
    // full-access actor (Super Admin) may change their permission set at all,
    // so they cannot be stripped by a lesser admin.
    const beforeKeys = new Set(before.map((b) => b.permission.key));
    const afterKeys = new Set(valid.map((v) => v.key));
    const changed = beforeKeys.size !== afterKeys.size || [...afterKeys].some((k) => !beforeKeys.has(k));
    if (role.isBuiltIn && changed && !hasFullAccess(access, PERMISSION_KEYS)) {
      return Response.json({ error: 'Forbidden: only a full-access administrator can change a built-in role\'s permissions' }, { status: 403 });
    }
    const excess = excessGrantedPermissions(access, beforeKeys, afterKeys);
    if (excess.length > 0) {
      return Response.json({ error: `Forbidden: cannot grant permissions you do not hold: ${excess.join(', ')}` }, { status: 403 });
    }
    await prisma.$transaction([
      prisma.rolePermission.deleteMany({ where: { roleId: id } }),
      prisma.rolePermission.createMany({ data: valid.map((perm) => ({ roleId: id, permissionId: perm.id })), skipDuplicates: true }),
    ]);
    await audit(access, { action: 'roles.assign_permissions', module: 'roles', recordId: id, previousValue: before.map((b) => b.permission.key), newValue: valid.map((v) => v.key) });
    return Response.json({ ok: true, permissions: valid.map((v) => v.key) });
  } catch (e) { return handleError(e); }
}
