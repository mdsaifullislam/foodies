import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { aggregatePermissions, excessGrantedPermissions, type UserOverride } from '@/lib/rbac/engine';

// PATCH /api/employees/[id]/role — [id] is the EMPLOYEE id.
// Body: { roleIds?: number[], branchIds?: number[], allBranches?: boolean,
//         isActive?: boolean, permissions?: { key: string, effect: 'GRANT'|'DENY' }[] }
//
// Privilege-escalation cap (issue #3): the actor may never confer access they
// do not themselves hold. The target's effective permissions before vs after
// the change are compared; any net-new permission the actor lacks rejects the
// whole request before anything is written. This covers role assignment,
// GRANT overrides, DENY-override removal and reactivation uniformly, and for
// self-edits it forbids self-escalation. Branch/allBranches grants are capped
// the same way. A full-access actor (Super Admin) is unaffected.
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await requirePermission('roles.assign_users');
    const employeeId = Number((await params).id);
    const employee = await prisma.employee.findUnique({
      where: { id: employeeId },
      include: {
        user: {
          include: {
            userRoles: { include: { role: { include: { rolePermissions: { include: { permission: true } } } } } },
            userPermissions: { include: { permission: true } },
            userBranches: true,
          },
        },
      },
    });
    if (!employee) return Response.json({ error: 'Employee not found' }, { status: 404 });
    const body = await req.json();
    const user = employee.user;
    const userId = user.id;
    const previous = { roleIds: user.userRoles.map((r) => r.roleId) };

    // --- Resolve the requested end state (defaults: current state) ---
    const roleIds: number[] = Array.isArray(body.roleIds) ? [...new Set((body.roleIds as unknown[]).map((x) => Number(x)))] : previous.roleIds;
    const branchIds: number[] | null = Array.isArray(body.branchIds) ? [...new Set((body.branchIds as unknown[]).map((x) => Number(x)))] : null;
    const allBranches: boolean = typeof body.allBranches === 'boolean' ? body.allBranches : user.allBranches;
    const isActive: boolean = typeof body.isActive === 'boolean' ? body.isActive : user.isActive;
    const overridesIn: { key: string; effect: 'GRANT' | 'DENY' }[] | null = Array.isArray(body.permissions)
      ? body.permissions.map((x: { key: string; effect: string }) => ({ key: String(x.key), effect: x.effect === 'DENY' ? 'DENY' as const : 'GRANT' as const }))
      : null;

    if (roleIds.some((id) => !Number.isInteger(id)) || (branchIds ?? []).some((id) => !Number.isInteger(id))) {
      return Response.json({ error: 'roleIds and branchIds must be integers' }, { status: 400 });
    }
    if (userId === access.userId && !isActive) {
      return Response.json({ error: 'You cannot deactivate your own account' }, { status: 400 });
    }

    const roles = await prisma.role.findMany({
      where: { id: { in: roleIds } },
      include: { rolePermissions: { include: { permission: true } } },
    });
    if (roles.length !== roleIds.length) return Response.json({ error: 'Unknown role id' }, { status: 400 });
    if (branchIds) {
      const branches = await prisma.branch.findMany({ where: { id: { in: branchIds } }, select: { id: true } });
      if (branches.length !== branchIds.length) return Response.json({ error: 'Unknown branch id' }, { status: 400 });
    }
    if (overridesIn) {
      const known = await prisma.permission.findMany({ where: { key: { in: overridesIn.map((o) => o.key) } }, select: { key: true } });
      if (known.length !== new Set(overridesIn.map((o) => o.key)).size) {
        return Response.json({ error: 'Unknown permission key' }, { status: 400 });
      }
    }

    // --- Escalation cap: net-new permissions must be held by the actor ---
    const effective = (active: boolean, rolePermLists: string[][], overrides: UserOverride[]) =>
      active ? aggregatePermissions(rolePermLists, overrides) : new Set<string>();
    const before = effective(
      user.isActive,
      user.userRoles.filter((ur) => ur.role.isActive).map((ur) => ur.role.rolePermissions.map((rp) => rp.permission.key)),
      user.userPermissions.map((o) => ({ key: o.permission.key, effect: o.effect })),
    );
    const after = effective(
      isActive,
      roles.filter((r) => r.isActive).map((r) => r.rolePermissions.map((rp) => rp.permission.key)),
      overridesIn ?? user.userPermissions.map((o) => ({ key: o.permission.key, effect: o.effect })),
    );
    const excess = excessGrantedPermissions(access, before, after);
    if (excess.length > 0) {
      return Response.json({ error: `Forbidden: cannot grant permissions you do not hold: ${excess.join(', ')}` }, { status: 403 });
    }
    // Branch grants: newly assigned branches must be ones the actor can access;
    // allBranches may only be granted by an all-branches actor.
    if (branchIds && !access.allBranches) {
      const current = new Set(user.userBranches.map((b) => b.branchId));
      const bad = branchIds.find((b) => !current.has(b) && !access.branchIds.includes(b));
      if (bad !== undefined) return Response.json({ error: 'Forbidden: cannot assign a branch you cannot access' }, { status: 403 });
    }
    if (allBranches && !user.allBranches && !access.allBranches) {
      return Response.json({ error: 'Forbidden: only an all-branches user can grant all-branches access' }, { status: 403 });
    }

    // --- Apply atomically (previously sequential partial writes) ---
    const permRows = overridesIn
      ? await prisma.permission.findMany({ where: { key: { in: overridesIn.map((o) => o.key) } } })
      : [];
    const permIdByKey = new Map(permRows.map((p) => [p.key, p.id]));
    await prisma.$transaction(async (tx) => {
      if (Array.isArray(body.roleIds)) {
        await tx.userRole.deleteMany({ where: { userId } });
        await tx.userRole.createMany({ data: roleIds.map((roleId) => ({ userId, roleId })), skipDuplicates: true });
      }
      if (branchIds) {
        await tx.userBranch.deleteMany({ where: { userId } });
        await tx.userBranch.createMany({ data: branchIds.map((branchId) => ({ userId, branchId })), skipDuplicates: true });
      }
      if (typeof body.allBranches === 'boolean' || typeof body.isActive === 'boolean') {
        await tx.user.update({ where: { id: userId }, data: { allBranches: body.allBranches ?? undefined, isActive: body.isActive ?? undefined } });
      }
      if (overridesIn) {
        await tx.userPermission.deleteMany({ where: { userId } });
        for (const item of overridesIn) {
          await tx.userPermission.create({ data: { userId, permissionId: permIdByKey.get(item.key)!, effect: item.effect } });
        }
      }
    });
    await audit(access, { action: 'employees.role_change', module: 'employees', recordId: employeeId, previousValue: previous, newValue: body });
    return Response.json({ ok: true });
  } catch (e) { return handleError(e); }
}
