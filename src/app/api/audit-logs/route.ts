import { requirePermission, branchScopeWhere } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { handleError } from '@/lib/rbac/server-helpers';

export async function GET(req: Request) {
  try {
    const access = await requirePermission('audit_logs.view');
    const url = new URL(req.url);
    const limit = Math.min(Number(url.searchParams.get('limit') ?? 100), 500);
    const scope = branchScopeWhere(access) as { branchId?: { in: number[] } };
    const logs = await prisma.auditLog.findMany({
      where: access.allBranches ? {} : { OR: [{ branchId: null }, ...(scope.branchId ? [{ branchId: scope.branchId }] : [])] },
      orderBy: { createdAt: 'desc' }, take: limit,
    });
    return Response.json({ logs });
  } catch (e) { return handleError(e); }
}
