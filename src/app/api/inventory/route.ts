import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { resolveBranchId, scope, dec } from '@/lib/pos/server';
import { finiteNumber } from '@/lib/validate';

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
    const quantity = finiteNumber(body.quantity ?? 0, { min: 0 });
    const reorderLevel = finiteNumber(body.reorderLevel ?? 0, { min: 0 });
    const costPerUnit = body.costPerUnit !== undefined && body.costPerUnit !== null ? finiteNumber(body.costPerUnit, { min: 0 }) : null;
    if (quantity === null || reorderLevel === null || (body.costPerUnit !== undefined && body.costPerUnit !== null && costPerUnit === null)) return Response.json({ error: 'quantity, reorderLevel and costPerUnit must be non-negative numbers' }, { status: 400 });
    const branchId = resolveBranchId(access, body.branchId ? Number(body.branchId) : undefined);
    const item = await prisma.inventoryItem.create({ data: { name: body.name, unit: body.unit ?? 'pcs', quantity, reorderLevel, costPerUnit, branchId } });
    if (item.quantity !== 0) await prisma.stockMovement.create({ data: { inventoryItemId: item.id, type: 'PURCHASE', quantity: item.quantity, note: 'Opening stock', createdById: access.userId } });
    await audit(access, { action: 'inventory.create', module: 'inventory', recordId: item.id, newValue: { name: item.name, quantity: item.quantity }, branchId });
    return Response.json({ item: dec(item) }, { status: 201 });
  } catch (e) { return handleError(e); }
}
