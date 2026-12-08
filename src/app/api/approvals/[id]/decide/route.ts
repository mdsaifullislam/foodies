import { getSessionAccess } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { AuthError, canDecideApproval } from '@/lib/rbac/engine';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await getSessionAccess();
    if (!access) throw new AuthError(401, 'Unauthorized');
    const id = Number((await params).id);
    const { decision, reason } = await req.json() as { decision: 'APPROVED' | 'REJECTED'; reason?: string };
    if (decision !== 'APPROVED' && decision !== 'REJECTED') return Response.json({ error: 'decision must be APPROVED or REJECTED' }, { status: 400 });
    const request = await prisma.approvalRequest.findUnique({ where: { id } });
    if (!request) return Response.json({ error: 'Approval request not found' }, { status: 404 });
    if (request.status !== 'PENDING') return Response.json({ error: 'Request already decided' }, { status: 400 });
    const policy = await prisma.approvalPolicy.findUnique({ where: { action: request.action } });
    const policyLike = policy ?? { action: request.action, requiresApproval: true, threshold: null, approverPermission: 'approvals.decide' };
    if (!canDecideApproval(access, policyLike, request.requestedById)) throw new AuthError(403, 'Forbidden: you cannot decide this approval (approver permission required, no self-approval)');
    const updated = await prisma.approvalRequest.update({ where: { id }, data: { status: decision, approverId: access.userId, decisionReason: reason ?? null, decidedAt: new Date() } });
    await audit(access, { action: `approvals.${decision.toLowerCase()}`, module: 'approvals', recordId: id, previousValue: { status: 'PENDING' }, newValue: { status: decision }, reason: reason ?? null, branchId: request.branchId });
    return Response.json({ request: updated });
  } catch (e) { return handleError(e); }
}
