import bcrypt from 'bcryptjs';
import { requirePermission, branchScopeWhere } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { excessGrantedPermissions } from '@/lib/rbac/engine';

export async function GET() {
  try {
    const access = await requirePermission('employees.manage');
    const scope = branchScopeWhere(access) as { branchId?: { in: number[] } };
    const employees = await prisma.employee.findMany({
      where: scope.branchId ? { branchId: scope.branchId } : {},
      include: { user: { include: { userRoles: { include: { role: true } }, userBranches: true } }, branch: true },
      orderBy: { firstName: 'asc' },
    });
    return Response.json({ employees });
  } catch (e) { return handleError(e); }
}

export async function POST(req: Request) {
  try {
    const access = await requirePermission('employees.manage');
    const body = await req.json();
    const { username, password, firstName, lastName, roleId, branchId } = body;
    if (!username || !password || !firstName) return Response.json({ error: 'username, password and firstName are required' }, { status: 400 });
    if (branchId && !access.allBranches && !access.branchIds.includes(Number(branchId))) return Response.json({ error: 'Forbidden: no access to that branch' }, { status: 403 });
    // Escalation cap (issue #3): a new user may only receive a role whose
    // permissions the actor themselves holds (e.g. HR cannot create a
    // Super Admin). allBranches is never settable at creation.
    if (roleId) {
      const role = await prisma.role.findUnique({ where: { id: Number(roleId) }, include: { rolePermissions: { include: { permission: true } } } });
      if (!role) return Response.json({ error: 'Unknown role id' }, { status: 400 });
      // Count the role's permissions even if it is currently inactive —
      // reactivating it later must not complete a two-step escalation.
      const excess = excessGrantedPermissions(access, new Set(), new Set(role.rolePermissions.map((rp) => rp.permission.key)));
      if (excess.length > 0) return Response.json({ error: `Forbidden: cannot assign a role with permissions you do not hold: ${excess.join(', ')}` }, { status: 403 });
    }
    const passwordHash = await bcrypt.hash(String(password), 10);
    const employee = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({ data: { username, email: body.email ?? null, passwordHash } });
      const emp = await tx.employee.create({ data: { userId: user.id, firstName, lastName: lastName ?? '', phone: body.phone ?? null, branchId: branchId ? Number(branchId) : null } });
      if (roleId) await tx.userRole.create({ data: { userId: user.id, roleId: Number(roleId) } });
      if (branchId) await tx.userBranch.create({ data: { userId: user.id, branchId: Number(branchId) } });
      return emp;
    });
    await audit(access, { action: 'employees.create', module: 'employees', recordId: employee.id, newValue: { username, roleId, branchId }, branchId: branchId ?? null });
    return Response.json({ employee }, { status: 201 });
  } catch (e) { return handleError(e); }
}
