import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';

export async function GET() {
  try {
    const access = await requirePermission('branches.view');
    const branches = await prisma.branch.findMany({ where: access.allBranches ? { isActive: true } : { id: { in: access.branchIds } }, orderBy: { id: 'asc' } });
    return Response.json({ branches });
  } catch (e) { return handleError(e); }
}
