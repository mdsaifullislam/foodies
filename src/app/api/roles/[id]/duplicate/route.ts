import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await requirePermission('roles.duplicate');
    const id = Number((await params).id);
    const source = await prisma.role.findUnique({ where: { id }, include: { rolePermissions: true } });
    if (!source) return Response.json({ error: 'Role not found' }, { status: 404 });
    let slug = `${source.slug}-copy`;
    let n = 2;
    while (await prisma.role.findUnique({ where: { slug } })) slug = `${source.slug}-copy-${n++}`;
    const role = await prisma.role.create({ data: { name: `${source.name} (Copy)`, slug, description: source.description, isBuiltIn: false } });
    await prisma.rolePermission.createMany({ data: source.rolePermissions.map((rp) => ({ roleId: role.id, permissionId: rp.permissionId })), skipDuplicates: true });
    await audit(access, { action: 'roles.duplicate', module: 'roles', recordId: role.id, newValue: { copiedFrom: id, slug } });
    return Response.json({ role }, { status: 201 });
  } catch (e) { return handleError(e); }
}
