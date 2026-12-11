import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { canAccessBranch, AuthError, requiresApproval } from '@/lib/rbac/engine';
import { dec } from '@/lib/pos/server';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await requirePermission('orders.cancel');
    const id = Number((await params).id);
    const order = await prisma.order.findUnique({ where: { id } });
    if (!order) return Response.json({ error: 'Order not found' }, { status: 404 });
    if (!canAccessBranch(access, order.branchId)) throw new AuthError(403, 'Forbidden: no access to this branch');
    if (order.status === 'CANCELLED' || order.status === 'REFUNDED') return Response.json({ error: 'Order already closed' }, { status: 400 });
    const { reason } = await req.json().catch(() => ({ reason: undefined }));
    // Take the same order-row lock the pay route takes and re-read inside
    // the transaction: a payment committing concurrently can no longer be
    // overwritten by a stale UNPAID read (paid-cancel approval bypass).
    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${id} FOR UPDATE`;
      const fresh = await tx.order.findUnique({ where: { id } });
      if (!fresh) throw new AuthError(404, 'Order not found');
      if (fresh.status === 'CANCELLED' || fresh.status === 'REFUNDED') throw new AuthError(400, 'Order already closed');
      if (fresh.paymentStatus === 'PAID') {
        const policies = await tx.approvalPolicy.findMany();
        if (requiresApproval(policies, 'pos.cancel_order')) {
          const approval = await tx.approvalRequest.create({ data: { action: 'pos.cancel_order', module: 'orders', payload: { orderId: id }, reason: reason ?? null, requestedById: access.userId, branchId: fresh.branchId } });
          return { kind: 'approval' as const, approval, order: fresh };
        }
      }
      const claimed = await tx.order.updateMany({
        where: { id, status: fresh.status, paymentStatus: fresh.paymentStatus },
        data: { status: 'CANCELLED' },
      });
      if (claimed.count === 0) throw new AuthError(409, 'Order changed concurrently — reload and retry');
      if (fresh.tableId) await tx.diningTable.updateMany({ where: { id: fresh.tableId }, data: { status: 'FREE' } });
      const updated = await tx.order.findUniqueOrThrow({ where: { id } });
      return { kind: 'cancelled' as const, approval: null, order: updated, previousStatus: fresh.status };
    });
    if (result.kind === 'approval') {
      await audit(access, { action: 'orders.cancel.approval_required', module: 'orders', recordId: id, newValue: { approvalRequestId: result.approval.id }, reason: reason ?? null, branchId: result.order.branchId });
      return Response.json({ status: 'approval_required', approvalRequestId: result.approval.id }, { status: 202 });
    }
    await audit(access, { action: 'orders.cancel', module: 'orders', recordId: id, previousValue: { status: result.previousStatus }, newValue: { status: 'CANCELLED' }, reason: reason ?? null, branchId: result.order.branchId });
    return Response.json({ order: dec(result.order) });
  } catch (e) { return handleError(e); }
}
