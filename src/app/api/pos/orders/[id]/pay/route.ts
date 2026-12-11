import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { canAccessBranch, AuthError } from '@/lib/rbac/engine';
import { paymentStatusFor } from '@/lib/pos/logic';
import { deductStockForOrder, dec } from '@/lib/pos/server';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await requirePermission('pos.process_payment');
    const id = Number((await params).id);
    const existing = await prisma.order.findUnique({ where: { id }, select: { branchId: true } });
    if (!existing) return Response.json({ error: 'Order not found' }, { status: 404 });
    if (!canAccessBranch(access, existing.branchId)) throw new AuthError(403, 'Forbidden: no access to this branch');
    const body = await req.json();
    const amount = Number(body.amount);
    if (!amount || amount <= 0) return Response.json({ error: 'amount must be positive' }, { status: 400 });
    const method = (['CASH', 'CARD', 'MOBILE'].includes(body.method) ? body.method : 'CASH') as 'CASH' | 'CARD' | 'MOBILE';

    // Payment + order status + stock deduction are one transaction, and the
    // order row is locked (SELECT ... FOR UPDATE) for its duration. Two
    // concurrent payments therefore serialise: the second one re-reads the
    // committed paymentStatus, so the unpaid -> paid transition — and with
    // it the recipe stock deduction — happens exactly once.
    const { payment, updated } = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${id} FOR UPDATE`;
      const order = await tx.order.findUnique({ where: { id }, include: { payments: true } });
      if (!order) throw new AuthError(404, 'Order not found');
      if (order.status === 'CANCELLED' || order.status === 'REFUNDED') throw new AuthError(400, 'Order is closed');
      if (order.status === 'PENDING_APPROVAL') throw new AuthError(400, 'Order is pending discount approval');
      if (order.paymentStatus === 'PAID') throw new AuthError(400, 'Order is already paid');
      const payment = await tx.payment.create({ data: { orderId: id, method, amount, recordedById: access.userId } });
      const paidTotal = order.payments.reduce((s, p) => s + Number(p.amount), 0) + amount;
      const ps = paymentStatusFor(Number(order.total), paidTotal);
      const updated = await tx.order.update({ where: { id }, data: { paymentStatus: ps, ...(ps === 'PAID' && order.status === 'SERVED' ? { status: 'PAID' as const } : {}) } });
      // Already-paid orders were rejected above, so reaching PAID here is the one-time transition.
      if (ps === 'PAID') await deductStockForOrder(tx, id, access.userId);
      return { payment, updated };
    });
    await audit(access, { action: 'pos.process_payment', module: 'pos', recordId: id, newValue: { method, amount, paymentStatus: updated.paymentStatus }, branchId: existing.branchId });
    return Response.json({ payment: dec(payment), order: dec(updated) });
  } catch (e) { return handleError(e); }
}
