import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { handleError } from '@/lib/rbac/server-helpers';
import { scope } from '@/lib/pos/server';

export async function GET() {
  try {
    const access = await requirePermission('dashboard.view');
    const s = scope(access);
    const start = new Date(); start.setHours(0, 0, 0, 0);
    const [todayOrders, pendingKitchen, lowStock, recent] = await Promise.all([
      prisma.order.findMany({ where: { ...s, createdAt: { gte: start }, status: { notIn: ['CANCELLED', 'PENDING_APPROVAL'] } }, select: { total: true, paymentStatus: true } }),
      prisma.order.count({ where: { ...s, status: { in: ['CONFIRMED', 'PREPARING'] } } }),
      prisma.inventoryItem.findMany({ where: s }),
      prisma.order.findMany({ where: s, include: { items: true }, orderBy: { createdAt: 'desc' }, take: 8 }),
    ]);
    const todaySales = todayOrders.filter((o) => o.paymentStatus === 'PAID').reduce((sum, o) => sum + Number(o.total), 0);
    return Response.json({
      stats: {
        todaySales: Math.round(todaySales * 100) / 100,
        todayOrders: todayOrders.length,
        pendingKitchen,
        lowStockCount: lowStock.filter((i) => i.quantity <= i.reorderLevel).length,
      },
      lowStock: lowStock.filter((i) => i.quantity <= i.reorderLevel).map((i) => ({ id: i.id, name: i.name, quantity: i.quantity, reorderLevel: i.reorderLevel, unit: i.unit })),
      recentOrders: recent.map((o) => ({ id: o.id, total: Number(o.total), status: o.status, type: o.type, createdAt: o.createdAt, items: o.items.length })),
    });
  } catch (e) { return handleError(e); }
}
