import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { canAccessBranch, AuthError, requiresApproval } from '@/lib/rbac/engine';
import { reverseOrderEffects } from '@/lib/pos/server';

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
      const approval = await prisma.approvalRequest.create({ data: { action: 'orders.refund', module: 'orders', payload: { orderId: id, total: Number(order.total) }, reason: reason ?? null, requestedById: access.userId, branchId: order.branchId } });
      await audit(access, { action: 'orders.refund.approval_required', module: 'orders', recordId: id, newValue: { approvalRequestId: approval.id }, reason: reason ?? null, branchId: order.branchId });
      return Response.json({ status: 'approval_required', approvalRequestId: approval.id }, { status: 202 });
    }
    // Claim PAID -> REFUNDED atomically, then reverse cash/stock/table in
    // the same transaction (reversing payment + RETURN movements), so a
    // refund is a real money/stock reversal, not just a status flip.
    const updated = await prisma.$transaction(async (tx) => {
      const claimed = await tx.order.updateMany({
        where: { id, paymentStatus: 'PAID' },
        data: { status: 'REFUNDED', paymentStatus: 'REFUNDED' },
      });
      if (claimed.count === 0) throw new AuthError(400, 'Only paid orders can be refunded');
      await reverseOrderEffects(tx, order, access.userId, 'refund');
      return tx.order.findUniqueOrThrow({ where: { id } });
    });
    await audit(access, { action: 'orders.refund', module: 'orders', recordId: id, newValue: { status: 'REFUNDED' }, reason: reason ?? null, branchId: order.branchId });
    return Response.json({ order: { ...updated, total: updated.total.toString() } });
  } catch (e) { return handleError(e); }
}
