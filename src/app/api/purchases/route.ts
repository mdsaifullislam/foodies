import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { resolveBranchId, scope, dec } from '@/lib/pos/server';
import { finiteNumber } from '@/lib/validate';

export async function GET() {
  try {
    const access = await requirePermission('purchases.view');
    const purchases = await prisma.purchase.findMany({ where: scope(access), include: { items: true }, orderBy: { createdAt: 'desc' }, take: 100 });
    return Response.json({ purchases: dec(purchases) });
  } catch (e) { return handleError(e); }
}
export async function POST(req: Request) {
  try {
    const access = await requirePermission('purchases.create');
    const body = await req.json();
    if (!body.supplier || !Array.isArray(body.items) || body.items.length === 0) return Response.json({ error: 'supplier and items are required' }, { status: 400 });
    const branchId = resolveBranchId(access, body.branchId ? Number(body.branchId) : undefined);
    const items = [];
    for (const i of body.items as { inventoryItemId?: number; name: string; unit?: string; quantity: number; unitCost: number }[]) {
      const quantity = finiteNumber(i.quantity, { minExclusive: 0 });
      const unitCost = finiteNumber(i.unitCost, { min: 0 });
      if (!i.name || quantity === null || unitCost === null) return Response.json({ error: 'each purchase item needs a name, a positive quantity and a non-negative unitCost' }, { status: 400 });
      items.push({ inventoryItemId: i.inventoryItemId ? Number(i.inventoryItemId) : null, name: i.name, unit: i.unit ?? 'pcs', quantity, unitCost, lineTotal: Math.round(quantity * unitCost * 100) / 100 });
    }
    const total = items.reduce((s: number, i: { lineTotal: number }) => s + i.lineTotal, 0);
    const purchase = await prisma.purchase.create({ data: { supplier: body.supplier, branchId, total, createdById: access.userId, items: { create: items } }, include: { items: true } });
    await audit(access, { action: 'purchases.create', module: 'purchases', recordId: purchase.id, newValue: { supplier: body.supplier, total }, branchId });
    return Response.json({ purchase: dec(purchase) }, { status: 201 });
  } catch (e) { return handleError(e); }
}
