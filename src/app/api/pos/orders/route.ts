import { requirePermission, requireBranchAccess } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { requiresApproval } from '@/lib/rbac/engine';

export async function POST(req: Request) {
  try {
    const access = await requirePermission('pos.create_order');
    const body = await req.json();
    const { total, discountPercent = 0, reason } = body;
    // Branch is NEVER trusted from the client alone: it must be one of the
    // branches the session user is assigned to (verified server-side).
    // If the client omits branchId, fall back to the user's first branch.
    const branchId = body.branchId ? Number(body.branchId) : access.branchIds[0];
    if (!branchId) return Response.json({ error: 'No branch available for this user' }, { status: 400 });
    await requireBranchAccess(branchId);
    if (typeof total !== 'number' || total < 0) return Response.json({ error: 'total must be a non-negative number' }, { status: 400 });
    if (discountPercent > 0) {
      const discAccess = await requirePermission('pos.apply_discount').catch(() => null);
      if (!discAccess) return Response.json({ error: 'Forbidden: missing permission pos.apply_discount' }, { status: 403 });
      const policies = await prisma.approvalPolicy.findMany();
      const policy = requiresApproval(policies, 'pos.apply_discount', Number(discountPercent));
      if (policy) {
        const approval = await prisma.approvalRequest.create({ data: { action: 'pos.apply_discount', module: 'pos', payload: { total, discountPercent }, reason: reason ?? null, requestedById: access.userId, branchId } });
        const order = await prisma.order.create({ data: { branchId, createdById: access.userId, total, discountPercent: 0, status: 'PENDING_APPROVAL', approvalRequestId: approval.id } });
        await audit(access, { action: 'pos.create_order.approval_required', module: 'pos', recordId: order.id, newValue: { total, discountPercent, approvalRequestId: approval.id }, branchId });
        return Response.json({ status: 'approval_required', approvalRequestId: approval.id, orderId: order.id }, { status: 202 });
      }
    }
    const order = await prisma.order.create({ data: { branchId, createdById: access.userId, total, discountPercent: Number(discountPercent), status: 'CONFIRMED' } });
    await audit(access, { action: 'pos.create_order', module: 'pos', recordId: order.id, newValue: { total, discountPercent }, branchId });
    return Response.json({ order: { ...order, total: order.total.toString() } }, { status: 201 });
  } catch (e) { return handleError(e); }
}
