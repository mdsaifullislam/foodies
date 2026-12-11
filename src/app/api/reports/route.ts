import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { scope } from '@/lib/pos/server';
import { isCountableSale } from '@/lib/pos/logic';

async function buildReport(access: Awaited<ReturnType<typeof requirePermission>>) {
  const s = scope(access);
  const since = new Date(); since.setDate(since.getDate() - 30); since.setHours(0, 0, 0, 0);
  const orders = await prisma.order.findMany({ where: { ...s, createdAt: { gte: since } }, include: { items: true } });
  const salesByDay = new Map<string, number>();
  const byStatus = new Map<string, number>();
  const productQty = new Map<string, { name: string; qty: number; revenue: number }>();
  for (const o of orders) {
    byStatus.set(o.status, (byStatus.get(o.status) ?? 0) + 1);
    if (isCountableSale(o.status, o.paymentStatus)) {
      const d = o.createdAt.toISOString().slice(0, 10);
      salesByDay.set(d, (salesByDay.get(d) ?? 0) + Number(o.total));
      for (const it of o.items) { const row = productQty.get(it.name) ?? { name: it.name, qty: 0, revenue: 0 }; row.qty += it.quantity; row.revenue += Number(it.lineTotal); productQty.set(it.name, row); }
    }
  }
  const inventory = await prisma.inventoryItem.findMany({ where: s, orderBy: { name: 'asc' } });
  const branches = await prisma.branch.findMany({ where: access.allBranches ? {} : { id: { in: access.branchIds } } });
  const salesByBranch = [] as { branch: string; sales: number }[];
  for (const b of branches) {
    const sum = orders.filter((o) => o.branchId === b.id && isCountableSale(o.status, o.paymentStatus)).reduce((t, o) => t + Number(o.total), 0);
    salesByBranch.push({ branch: b.code, sales: Math.round(sum * 100) / 100 });
  }
  return {
    periodDays: 30,
    salesByDay: [...salesByDay.entries()].sort().map(([date, sales]) => ({ date, sales: Math.round(sales * 100) / 100 })),
    salesByBranch,
    ordersByStatus: [...byStatus.entries()].map(([status, count]) => ({ status, count })),
    topProducts: [...productQty.values()].sort((a, b) => b.qty - a.qty).slice(0, 10),
    inventory: inventory.map((i) => ({ name: i.name, quantity: i.quantity, unit: i.unit, reorderLevel: i.reorderLevel, lowStock: i.quantity <= i.reorderLevel })),
  };
}

export async function GET() {
  try {
    const access = await requirePermission('reports.view');
    return Response.json({ report: await buildReport(access) });
  } catch (e) { return handleError(e); }
}
