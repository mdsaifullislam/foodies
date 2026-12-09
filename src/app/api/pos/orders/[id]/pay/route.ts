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
    const order = await prisma.order.findUnique({ where: { id }, include: { payments: true } });
    if (!order) return Response.json({ error: 'Order not found' }, { status: 404 });
    if (!canAccessBranch(access, order.branchId)) throw new AuthError(403, 'Forbidden: no access to this branch');
    if (order.status === 'CANCELLED' || order.status === 'REFUNDED') return Response.json({ error: 'Order is closed' }, { status: 400 });
    const body = await req.json();
    const amount = Number(body.amount);
    if (!amount || amount <= 0) return Response.json({ error: 'amount must be positive' }, { status: 400 });
    const method = (['CASH', 'CARD', 'MOBILE'].includes(body.method) ? body.method : 'CASH') as 'CASH' | 'CARD' | 'MOBILE';
    const wasPaid = order.paymentStatus === 'PAID';
    const payment = await prisma.payment.create({ data: { orderId: id, method, amount, recordedById: access.userId } });
    const paidTotal = order.payments.reduce((s, p) => s + Number(p.amount), 0) + amount;
    const ps = paymentStatusFor(Number(order.total), paidTotal);
    const updated = await prisma.order.update({ where: { id }, data: { paymentStatus: ps, ...(ps === 'PAID' && order.status === 'SERVED' ? { status: 'PAID' as const } : {}) } });
    if (ps === 'PAID' && !wasPaid) await deductStockForOrder(id, access.userId);
    await audit(access, { action: 'pos.process_payment', module: 'pos', recordId: id, newValue: { method, amount, paymentStatus: ps }, branchId: order.branchId });
    return Response.json({ payment: dec(payment), order: dec(updated) });
  } catch (e) { return handleError(e); }
}
