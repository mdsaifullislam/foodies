import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { canAccessBranch, AuthError, requiresApproval } from '@/lib/rbac/engine';
import { dec, reverseOrderEffects } from '@/lib/pos/server';
import { netPaidTotal } from '@/lib/pos/logic';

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
        const approval = await prisma.approvalRequest.create({ data: { action: 'pos.cancel_order', module: 'orders', payload: { orderId: id }, reason: reason ?? null, requestedById: access.userId, branchId: order.branchId } });
        await audit(access, { action: 'orders.cancel.approval_required', module: 'orders', recordId: id, newValue: { approvalRequestId: approval.id }, reason: reason ?? null, branchId: order.branchId });
        return Response.json({ status: 'approval_required', approvalRequestId: approval.id }, { status: 202 });
      }
    }
    // Claim the transition atomically, then reverse money/stock/table
    // effects in the same transaction: a paid order's cash is paid back via
    // a reversing payment and its deducted stock is restored, exactly once.
    const updated = await prisma.$transaction(async (tx) => {
      const payments = await tx.payment.findMany({ where: { orderId: id }, select: { amount: true } });
      const netPaid = netPaidTotal(payments.map((p) => Number(p.amount)));
      const claimed = await tx.order.updateMany({
        where: { id, status: { notIn: ['CANCELLED', 'REFUNDED'] } },
        data: { status: 'CANCELLED', ...(netPaid > 0 ? { paymentStatus: 'REFUNDED' as const } : {}) },
      });
      if (claimed.count === 0) throw new AuthError(400, 'Order already closed');
      await reverseOrderEffects(tx, order, access.userId, 'cancel');
      return tx.order.findUniqueOrThrow({ where: { id } });
    });
    await audit(access, { action: 'orders.cancel', module: 'orders', recordId: id, previousValue: { status: order.status }, newValue: { status: 'CANCELLED' }, reason: reason ?? null, branchId: order.branchId });
    return Response.json({ order: dec(updated) });
  } catch (e) { return handleError(e); }
}
