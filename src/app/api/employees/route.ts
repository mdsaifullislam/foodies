import bcrypt from 'bcryptjs';
import { requirePermission, branchScopeWhere } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';

export async function GET() {
  try {
    const access = await requirePermission('employees.manage');
    const scope = branchScopeWhere(access) as { branchId?: { in: number[] } };
    const employees = await prisma.employee.findMany({
      where: scope.branchId ? { branchId: scope.branchId } : {},
      // Select only safe user fields — never return passwordHash.
      include: {
        user: {
          select: {
            id: true, username: true, email: true, isActive: true, allBranches: true,
            userRoles: { include: { role: true } }, userBranches: true,
          },
        },
        branch: true,
      },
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
    const passwordHash = await bcrypt.hash(String(password), 10);
    const user = await prisma.user.create({ data: { username, email: body.email ?? null, passwordHash } });
    const employee = await prisma.employee.create({ data: { userId: user.id, firstName, lastName: lastName ?? '', phone: body.phone ?? null, branchId: branchId ? Number(branchId) : null } });
    if (roleId) await prisma.userRole.create({ data: { userId: user.id, roleId: Number(roleId) } });
    if (branchId) await prisma.userBranch.create({ data: { userId: user.id, branchId: Number(branchId) } });
    await audit(access, { action: 'employees.create', module: 'employees', recordId: employee.id, newValue: { username, roleId, branchId }, branchId: branchId ?? null });
    return Response.json({ employee }, { status: 201 });
  } catch (e) { return handleError(e); }
}
