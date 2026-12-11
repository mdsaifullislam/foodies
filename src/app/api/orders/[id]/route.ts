import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { canAccessBranch, AuthError } from '@/lib/rbac/engine';
import { canTransition, type OrderStatusLike } from '@/lib/pos/logic';
import { dec } from '@/lib/pos/server';

async function load(access: Awaited<ReturnType<typeof requirePermission>>, id: number) {
  const order = await prisma.order.findUnique({ where: { id }, include: { items: true, payments: true, table: true, customer: true } });
  if (!order) return null;
  if (!canAccessBranch(access, order.branchId)) throw new AuthError(403, 'Forbidden: no access to this branch');
  return order;
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await requirePermission('orders.view');
    const order = await load(access, Number((await params).id));
    if (!order) return Response.json({ error: 'Order not found' }, { status: 404 });
    return Response.json({ order: dec(order) });
  } catch (e) { return handleError(e); }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await requirePermission('orders.edit');
    const id = Number((await params).id);
    const order = await load(access, id);
    if (!order) return Response.json({ error: 'Order not found' }, { status: 404 });
    const { status } = await req.json() as { status: OrderStatusLike };
    // PAID/REFUNDED and any exit from PENDING_APPROVAL must go through their
    // gated endpoints (pay / refund / approval decision), not this PATCH.
    if (status === 'PAID' || status === 'REFUNDED' || order.status === 'PENDING_APPROVAL') return Response.json({ error: `Cannot move order from ${order.status} to ${status} here — use the payment, refund, or approval endpoint` }, { status: 400 });
    if (!canTransition(order.status as OrderStatusLike, status)) return Response.json({ error: `Cannot move order from ${order.status} to ${status}` }, { status: 400 });
    if (status === 'CANCELLED' && order.paymentStatus === 'PAID') return Response.json({ error: 'Cancelling a paid order requires approval — use the cancel endpoint' }, { status: 400 });
    const updated = await prisma.order.update({ where: { id }, data: { status } });
    if (status === 'CANCELLED' && order.tableId) await prisma.diningTable.update({ where: { id: order.tableId }, data: { status: 'FREE' } }).catch(() => undefined);
    await audit(access, { action: 'orders.status_change', module: 'orders', recordId: id, previousValue: { status: order.status }, newValue: { status }, branchId: order.branchId });
    return Response.json({ order: dec(updated) });
  } catch (e) { return handleError(e); }
}
