import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { handleError } from '@/lib/rbac/server-helpers';
import { scope, dec } from '@/lib/pos/server';

export async function GET() {
  try {
    const access = await requirePermission('kitchen.view');
    const orders = await prisma.order.findMany({
      where: { ...scope(access), status: { in: ['CONFIRMED', 'PREPARING', 'READY'] } },
      include: { items: true, table: true },
      orderBy: { createdAt: 'asc' }, take: 100,
    });
    return Response.json({ orders: dec(orders) });
  } catch (e) { return handleError(e); }
}
