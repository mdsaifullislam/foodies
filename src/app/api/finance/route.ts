import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { scope, dec } from '@/lib/pos/server';

export async function GET(req: Request) {
  try {
    const access = await requirePermission('finance.view');
    const days = Math.min(90, Math.max(1, Number(new URL(req.url).searchParams.get('days') ?? 30)));
    const since = new Date(); since.setDate(since.getDate() - days); since.setHours(0, 0, 0, 0);
    const s = scope(access);
    const [orders, expenses] = await Promise.all([
      prisma.order.findMany({ where: { ...s, createdAt: { gte: since }, paymentStatus: 'PAID', status: { notIn: ['CANCELLED', 'REFUNDED'] } }, select: { total: true, createdAt: true } }),
      prisma.expense.findMany({ where: { ...s, spentAt: { gte: since } }, select: { amount: true, spentAt: true, category: true } }),
    ]);
    const byDay = new Map<string, { sales: number; expenses: number }>();
    for (const o of orders) { const d = o.createdAt.toISOString().slice(0, 10); const row = byDay.get(d) ?? { sales: 0, expenses: 0 }; row.sales += Number(o.total); byDay.set(d, row); }
    for (const e of expenses) { const d = e.spentAt.toISOString().slice(0, 10); const row = byDay.get(d) ?? { sales: 0, expenses: 0 }; row.expenses += Number(e.amount); byDay.set(d, row); }
    const daily = [...byDay.entries()].sort().map(([date, v]) => ({ date, sales: Math.round(v.sales * 100) / 100, expenses: Math.round(v.expenses * 100) / 100, net: Math.round((v.sales - v.expenses) * 100) / 100 }));
    const totalSales = daily.reduce((s, d) => s + d.sales, 0);
    const totalExpenses = daily.reduce((s, d) => s + d.expenses, 0);
    return Response.json({ summary: { days, totalSales, totalExpenses, net: Math.round((totalSales - totalExpenses) * 100) / 100 }, daily });
  } catch (e) { return handleError(e); }
}
