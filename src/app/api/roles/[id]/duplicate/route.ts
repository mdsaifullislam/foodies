import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { excessGrantedPermissions } from '@/lib/rbac/engine';

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await requirePermission('roles.duplicate');
    const id = Number((await params).id);
    const source = await prisma.role.findUnique({ where: { id }, include: { rolePermissions: { include: { permission: true } } } });
    if (!source) return Response.json({ error: 'Role not found' }, { status: 404 });
    // Escalation cap (issue #3): duplicating must not mint a role carrying
    // permissions the actor does not hold (e.g. copying Super Admin).
    const excess = excessGrantedPermissions(access, new Set(), new Set(source.rolePermissions.map((rp) => rp.permission.key)));
    if (excess.length > 0) {
      return Response.json({ error: `Forbidden: cannot duplicate a role with permissions you do not hold: ${excess.join(', ')}` }, { status: 403 });
    }
    let slug = `${source.slug}-copy`;
    let n = 2;
    while (await prisma.role.findUnique({ where: { slug } })) slug = `${source.slug}-copy-${n++}`;
    const role = await prisma.role.create({ data: { name: `${source.name} (Copy)`, slug, description: source.description, isBuiltIn: false } });
    await prisma.rolePermission.createMany({ data: source.rolePermissions.map((rp) => ({ roleId: role.id, permissionId: rp.permissionId })), skipDuplicates: true });
    await audit(access, { action: 'roles.duplicate', module: 'roles', recordId: role.id, newValue: { copiedFrom: id, slug } });
    return Response.json({ role }, { status: 201 });
  } catch (e) { return handleError(e); }
}
