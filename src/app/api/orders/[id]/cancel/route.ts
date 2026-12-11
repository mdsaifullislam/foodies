import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { canAccessBranch, AuthError, requiresApproval } from '@/lib/rbac/engine';
import { dec } from '@/lib/pos/server';
import { hasPendingDuplicate } from '@/lib/approvals';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await requirePermission('orders.cancel');
    const id = Number((await params).id);
    const order = await prisma.order.findUnique({ where: { id } });
    if (!order) return Response.json({ error: 'Order not found' }, { status: 404 });
    if (!canAccessBranch(access, order.branchId)) throw new AuthError(403, 'Forbidden: no access to this branch');
    if (order.status === 'CANCELLED' || order.status === 'REFUNDED') return Response.json({ error: 'Order already closed' }, { status: 400 });
    const { reason } = await req.json().catch(() => ({ reason: undefined }));
    if (order.paymentStatus === 'PAID') {
      const policies = await prisma.approvalPolicy.findMany();
      if (requiresApproval(policies, 'pos.cancel_order')) {
        if (await hasPendingDuplicate('pos.cancel_order', { orderId: id })) return Response.json({ error: 'A pending approval request already exists for this record' }, { status: 409 });
        const approval = await prisma.approvalRequest.create({ data: { action: 'pos.cancel_order', module: 'orders', payload: { orderId: id }, reason: reason ?? null, requestedById: access.userId, branchId: order.branchId } });
        await audit(access, { action: 'orders.cancel.approval_required', module: 'orders', recordId: id, newValue: { approvalRequestId: approval.id }, reason: reason ?? null, branchId: order.branchId });
        return Response.json({ status: 'approval_required', approvalRequestId: approval.id }, { status: 202 });
      }
    }
    const updated = await prisma.order.update({ where: { id }, data: { status: 'CANCELLED' } });
    if (order.tableId) await prisma.diningTable.update({ where: { id: order.tableId }, data: { status: 'FREE' } }).catch(() => undefined);
    await audit(access, { action: 'orders.cancel', module: 'orders', recordId: id, previousValue: { status: order.status }, newValue: { status: 'CANCELLED' }, reason: reason ?? null, branchId: order.branchId });
    return Response.json({ order: dec(updated) });
  } catch (e) { return handleError(e); }
}
