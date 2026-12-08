import { getSessionAccess, requirePermission, branchScopeWhere } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { AuthError } from '@/lib/rbac/engine';

export async function GET() {
  try {
    const access = await requirePermission('approvals.view');
    const scope = branchScopeWhere(access) as { branchId?: { in: number[] } };
    const requests = await prisma.approvalRequest.findMany({
      where: access.allBranches ? {} : { OR: [{ branchId: null }, ...(scope.branchId ? [{ branchId: scope.branchId }] : [])] },
      orderBy: { createdAt: 'desc' }, take: 200,
    });
    return Response.json({ requests });
  } catch (e) { return handleError(e); }
}

export async function POST(req: Request) {
  try {
    const access = await getSessionAccess();
    if (!access) throw new AuthError(401, 'Unauthorized');
    const body = await req.json();
    const { action, module, payload, reason, branchId } = body;
    if (!action) return Response.json({ error: 'action is required' }, { status: 400 });
    if (branchId && !access.allBranches && !access.branchIds.includes(Number(branchId))) return Response.json({ error: 'Forbidden: no access to that branch' }, { status: 403 });
    const request = await prisma.approvalRequest.create({ data: { action, module: module ?? String(action).split('.')[0], payload: payload ?? {}, reason: reason ?? null, requestedById: access.userId, branchId: branchId ? Number(branchId) : null } });
    await audit(access, { action: 'approvals.create', module: 'approvals', recordId: request.id, newValue: { action }, branchId: branchId ?? null });
    return Response.json({ request }, { status: 201 });
  } catch (e) { return handleError(e); }
}
