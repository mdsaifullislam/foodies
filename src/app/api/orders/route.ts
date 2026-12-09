import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { handleError } from '@/lib/rbac/server-helpers';
import { scope, dec } from '@/lib/pos/server';

export async function GET(req: Request) {
  try {
    const access = await requirePermission('orders.view');
    const url = new URL(req.url);
    const status = url.searchParams.get('status');
    const orders = await prisma.order.findMany({
      where: { ...scope(access), ...(status ? { status: status as never } : {}) },
      include: { items: true, payments: true, table: true, customer: true },
      orderBy: { createdAt: 'desc' }, take: 200,
    });
    return Response.json({ orders: dec(orders) });
  } catch (e) { return handleError(e); }
}
