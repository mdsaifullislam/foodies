import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { canAccessBranch, AuthError } from '@/lib/rbac/engine';
import { canTransition, type OrderStatusLike } from '@/lib/pos/logic';
import { dec } from '@/lib/pos/server';

const KITCHEN_FLOW: OrderStatusLike[] = ['PREPARING', 'READY', 'SERVED'];
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await requirePermission('kitchen.update_status');
    const id = Number((await params).id);
    const order = await prisma.order.findUnique({ where: { id } });
    if (!order) return Response.json({ error: 'Order not found' }, { status: 404 });
    if (!canAccessBranch(access, order.branchId)) throw new AuthError(403, 'Forbidden: no access to this branch');
    const { status } = await req.json() as { status: OrderStatusLike };
    if (!KITCHEN_FLOW.includes(status)) return Response.json({ error: 'Kitchen can only set PREPARING, READY or SERVED' }, { status: 400 });
    if (!canTransition(order.status as OrderStatusLike, status)) return Response.json({ error: `Cannot move order from ${order.status} to ${status}` }, { status: 400 });
    const updated = await prisma.order.update({ where: { id }, data: { status } });
    if (status === 'SERVED' && order.tableId) await prisma.diningTable.update({ where: { id: order.tableId }, data: { status: 'FREE' } }).catch(() => undefined);
    await audit(access, { action: 'kitchen.update_status', module: 'kitchen', recordId: id, previousValue: { status: order.status }, newValue: { status }, branchId: order.branchId });
    return Response.json({ order: dec(updated) });
  } catch (e) { return handleError(e); }
}
