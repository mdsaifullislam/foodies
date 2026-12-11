import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { excessGrantedPermissions, hasFullAccess } from '@/lib/rbac/engine';
import { PERMISSION_KEYS } from '@/lib/rbac/permissions';

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await requirePermission('roles.edit');
    const id = Number((await params).id);
    const body = await req.json();
    const before = await prisma.role.findUnique({ where: { id }, include: { rolePermissions: { include: { permission: true } } } });
    if (!before) return Response.json({ error: 'Role not found' }, { status: 404 });
    // Built-in roles (issue #3): only a full-access actor (Super Admin) may
    // deactivate/reactivate them — deactivating e.g. Super Admin would strip
    // every holder's access. Name/description edits stay allowed.
    if (before.isBuiltIn && typeof body.isActive === 'boolean' && body.isActive !== before.isActive && !hasFullAccess(access, PERMISSION_KEYS)) {
      return Response.json({ error: 'Forbidden: only a full-access administrator can activate or deactivate a built-in role' }, { status: 403 });
    }
    // Reactivation cap (issue #3): switching ANY role back on confers its
    // permissions on every holder, so the actor must hold them all —
    // otherwise assign-inactive-role + reactivate is a two-step escalation
    // around the assignment cap. Deactivation confers nothing and stays
    // allowed with roles.edit (built-ins excepted above).
    if (!before.isActive && body.isActive === true) {
      const excess = excessGrantedPermissions(access, new Set(), new Set(before.rolePermissions.map((rp) => rp.permission.key)));
      if (excess.length > 0) {
        return Response.json({ error: `Forbidden: cannot activate a role with permissions you do not hold: ${excess.join(', ')}` }, { status: 403 });
      }
    }
    const role = await prisma.role.update({ where: { id }, data: { name: body.name ?? undefined, description: body.description ?? undefined, isActive: body.isActive ?? undefined } });
    await audit(access, { action: 'roles.edit', module: 'roles', recordId: id, previousValue: { name: before.name, isActive: before.isActive }, newValue: { name: role.name, isActive: role.isActive } });
    return Response.json({ role });
  } catch (e) { return handleError(e); }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await requirePermission('roles.delete');
    const id = Number((await params).id);
    const role = await prisma.role.findUnique({ where: { id }, include: { _count: { select: { userRoles: true } } } });
    if (!role) return Response.json({ error: 'Role not found' }, { status: 404 });
    if (role.isBuiltIn) return Response.json({ error: 'Built-in roles cannot be deleted' }, { status: 400 });
    if (role._count.userRoles > 0) return Response.json({ error: 'Role is in use by employees and cannot be deleted' }, { status: 400 });
    await prisma.role.delete({ where: { id } });
    await audit(access, { action: 'roles.delete', module: 'roles', recordId: id, previousValue: { name: role.name } });
    return Response.json({ ok: true });
  } catch (e) { return handleError(e); }
}
