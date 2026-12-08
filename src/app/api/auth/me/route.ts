import { getSessionAccess } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';

export async function GET() {
  const access = await getSessionAccess();
  if (!access) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const user = await prisma.user.findUnique({ where: { id: access.userId }, include: { employee: true, userRoles: { include: { role: true } } } });
  return Response.json({
    userId: access.userId,
    username: user?.username,
    name: user?.employee ? `${user.employee.firstName} ${user.employee.lastName}`.trim() : user?.username,
    roles: user?.userRoles.map((ur) => ur.role.slug) ?? [],
    permissions: [...access.permissions],
    branchIds: access.branchIds,
    allBranches: access.allBranches,
  });
}
