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
    if (!canTransition(order.status as OrderStatusLike, status)) return Response.json({ error: `Cannot move order from ${order.status} to ${status}` }, { status: 400 });
    // Any collected money (PARTIAL or PAID) must go through the cancel
    // endpoint, which applies the approval policy and reverses cash/stock.
    // PATCH-cancel with orders.edit alone kept the cash and left PARTIAL.
    if (status === 'CANCELLED' && order.paymentStatus !== 'UNPAID') return Response.json({ error: 'Cancelling an order with collected payment requires the cancel endpoint (approval + reversal)' }, { status: 400 });
    const claimed = await prisma.order.updateMany({
      where: { id, status: order.status, paymentStatus: order.paymentStatus },
      data: { status, ...(status === 'PAID' ? { paymentStatus: 'PAID' as const } : {}) },
    });
    if (claimed.count === 0) return Response.json({ error: 'Order changed concurrently — reload and retry' }, { status: 409 });
    const updated = await prisma.order.findUniqueOrThrow({ where: { id } });
    if (status === 'CANCELLED' && order.tableId) await prisma.diningTable.update({ where: { id: order.tableId }, data: { status: 'FREE' } }).catch(() => undefined);
    await audit(access, { action: 'orders.status_change', module: 'orders', recordId: id, previousValue: { status: order.status }, newValue: { status }, branchId: order.branchId });
    return Response.json({ order: dec(updated) });
  } catch (e) { return handleError(e); }
}
