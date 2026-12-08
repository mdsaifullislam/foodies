import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';

// PATCH /api/employees/[id]/role — [id] is the EMPLOYEE id.
// Body: { roleIds?: number[], branchIds?: number[], allBranches?: boolean,
//         isActive?: boolean, permissions?: { key: string, effect: 'GRANT'|'DENY' }[] }
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await requirePermission('roles.assign_users');
    const employeeId = Number((await params).id);
    const employee = await prisma.employee.findUnique({ where: { id: employeeId }, include: { user: { include: { userRoles: true } } } });
    if (!employee) return Response.json({ error: 'Employee not found' }, { status: 404 });
    const body = await req.json();
    const userId = employee.userId;
    const previous = { roleIds: employee.user.userRoles.map((r) => r.roleId) };
    if (Array.isArray(body.roleIds)) {
      await prisma.$transaction([
        prisma.userRole.deleteMany({ where: { userId } }),
        prisma.userRole.createMany({ data: body.roleIds.map((roleId: number) => ({ userId, roleId: Number(roleId) })), skipDuplicates: true }),
      ]);
    }
    if (Array.isArray(body.branchIds)) {
      // Branch assignments are verified server-side: a non-all-branches admin
      // can only assign branches they themselves can access.
      if (!access.allBranches) {
        const bad = body.branchIds.find((b: number) => !access.branchIds.includes(Number(b)));
        if (bad !== undefined) return Response.json({ error: 'Forbidden: cannot assign a branch you cannot access' }, { status: 403 });
      }
      await prisma.$transaction([
        prisma.userBranch.deleteMany({ where: { userId } }),
        prisma.userBranch.createMany({ data: body.branchIds.map((branchId: number) => ({ userId, branchId: Number(branchId) })), skipDuplicates: true }),
      ]);
    }
    if (typeof body.allBranches === 'boolean' || typeof body.isActive === 'boolean') {
      await prisma.user.update({ where: { id: userId }, data: { allBranches: body.allBranches ?? undefined, isActive: body.isActive ?? undefined } });
    }
    if (Array.isArray(body.permissions)) {
      const perms = await prisma.permission.findMany({ where: { key: { in: body.permissions.map((x: { key: string }) => x.key) } } });
      const byKey = new Map(perms.map((perm) => [perm.key, perm.id]));
      await prisma.userPermission.deleteMany({ where: { userId } });
      for (const item of body.permissions as { key: string; effect: 'GRANT' | 'DENY' }[]) {
        const pid = byKey.get(item.key);
        if (pid) await prisma.userPermission.create({ data: { userId, permissionId: pid, effect: item.effect === 'DENY' ? 'DENY' : 'GRANT' } });
      }
    }
    await audit(access, { action: 'employees.role_change', module: 'employees', recordId: employeeId, previousValue: previous, newValue: body });
    return Response.json({ ok: true });
  } catch (e) { return handleError(e); }
}
