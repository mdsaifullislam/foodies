import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { canAccessBranch, AuthError, requiresApproval } from '@/lib/rbac/engine';
import { hasPendingDuplicate } from '@/lib/approvals';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await requirePermission('orders.refund');
    const id = Number((await params).id);
    const order = await prisma.order.findUnique({ where: { id } });
    if (!order) return Response.json({ error: 'Order not found' }, { status: 404 });
    if (!canAccessBranch(access, order.branchId)) throw new AuthError(403, 'Forbidden: no access to this branch');
    if (order.paymentStatus !== 'PAID') return Response.json({ error: 'Only paid orders can be refunded' }, { status: 400 });
    const { reason } = await req.json().catch(() => ({ reason: undefined }));
    const policies = await prisma.approvalPolicy.findMany();
    if (requiresApproval(policies, 'orders.refund')) {
      if (await hasPendingDuplicate('orders.refund', { orderId: id })) return Response.json({ error: 'A pending approval request already exists for this record' }, { status: 409 });
      const approval = await prisma.approvalRequest.create({ data: { action: 'orders.refund', module: 'orders', payload: { orderId: id, total: Number(order.total) }, reason: reason ?? null, requestedById: access.userId, branchId: order.branchId } });
      await audit(access, { action: 'orders.refund.approval_required', module: 'orders', recordId: id, newValue: { approvalRequestId: approval.id }, reason: reason ?? null, branchId: order.branchId });
      return Response.json({ status: 'approval_required', approvalRequestId: approval.id }, { status: 202 });
    }
    const updated = await prisma.order.update({ where: { id }, data: { status: 'REFUNDED', paymentStatus: 'REFUNDED' } });
    await audit(access, { action: 'orders.refund', module: 'orders', recordId: id, newValue: { status: 'REFUNDED' }, reason: reason ?? null, branchId: order.branchId });
    return Response.json({ order: { ...updated, total: updated.total.toString() } });
  } catch (e) { return handleError(e); }
}
