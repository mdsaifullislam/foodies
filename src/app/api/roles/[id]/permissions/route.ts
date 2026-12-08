import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';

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
    await prisma.$transaction([
      prisma.rolePermission.deleteMany({ where: { roleId: id } }),
      prisma.rolePermission.createMany({ data: valid.map((perm) => ({ roleId: id, permissionId: perm.id })), skipDuplicates: true }),
    ]);
    await audit(access, { action: 'roles.assign_permissions', module: 'roles', recordId: id, previousValue: before.map((b) => b.permission.key), newValue: valid.map((v) => v.key) });
    return Response.json({ ok: true, permissions: valid.map((v) => v.key) });
  } catch (e) { return handleError(e); }
}
