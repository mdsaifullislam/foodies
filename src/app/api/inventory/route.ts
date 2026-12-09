import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { resolveBranchId, scope, dec } from '@/lib/pos/server';

export async function GET() {
  try {
    const access = await requirePermission('inventory.view');
    const items = await prisma.inventoryItem.findMany({ where: scope(access), orderBy: { name: 'asc' }, include: { movements: { orderBy: { createdAt: 'desc' }, take: 5 } } });
    return Response.json({ items: dec(items), lowStock: dec(items.filter((i) => i.quantity <= i.reorderLevel)) });
  } catch (e) { return handleError(e); }
}
export async function POST(req: Request) {
  try {
    const access = await requirePermission('inventory.create');
    const body = await req.json();
    if (!body.name) return Response.json({ error: 'name is required' }, { status: 400 });
    const branchId = resolveBranchId(access, body.branchId ? Number(body.branchId) : undefined);
    const item = await prisma.inventoryItem.create({ data: { name: body.name, unit: body.unit ?? 'pcs', quantity: Number(body.quantity ?? 0), reorderLevel: Number(body.reorderLevel ?? 0), costPerUnit: body.costPerUnit !== undefined ? Number(body.costPerUnit) : null, branchId } });
    if (item.quantity !== 0) await prisma.stockMovement.create({ data: { inventoryItemId: item.id, type: 'PURCHASE', quantity: item.quantity, note: 'Opening stock', createdById: access.userId } });
    await audit(access, { action: 'inventory.create', module: 'inventory', recordId: item.id, newValue: { name: item.name, quantity: item.quantity }, branchId });
    return Response.json({ item: dec(item) }, { status: 201 });
  } catch (e) { return handleError(e); }
}
