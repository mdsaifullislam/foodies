import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { resolveBranchId, scope, dec } from '@/lib/pos/server';

export async function GET() {
  try {
    const access = await requirePermission('inventory.view');
    const branchIds = access.allBranches ? undefined : access.branchIds;
    const wastages = await prisma.wastage.findMany({ where: branchIds ? { inventoryItem: { branchId: { in: branchIds } } } : {}, include: { inventoryItem: true }, orderBy: { createdAt: 'desc' }, take: 100 });
    return Response.json({ wastages: dec(wastages) });
  } catch (e) { return handleError(e); }
}
export async function POST(req: Request) {
  try {
    const access = await requirePermission('inventory.manage_wastage');
    const { inventoryItemId, quantity, reason } = await req.json();
    const item = await prisma.inventoryItem.findUnique({ where: { id: Number(inventoryItemId) } });
    if (!item) return Response.json({ error: 'Inventory item not found' }, { status: 404 });
    resolveBranchId(access, item.branchId);
    const qty = Number(quantity);
    if (!qty || qty <= 0) return Response.json({ error: 'quantity must be positive' }, { status: 400 });
    const wastage = await prisma.wastage.create({ data: { inventoryItemId: item.id, quantity: qty, reason: reason ?? null, createdById: access.userId } });
    await prisma.inventoryItem.update({ where: { id: item.id }, data: { quantity: Math.max(0, item.quantity - qty) } });
    await prisma.stockMovement.create({ data: { inventoryItemId: item.id, type: 'WASTAGE', quantity: -qty, note: reason ?? 'Wastage', createdById: access.userId } });
    await audit(access, { action: 'inventory.manage_wastage', module: 'inventory', recordId: item.id, newValue: { quantity: qty, reason }, branchId: item.branchId });
    return Response.json({ wastage: dec(wastage) }, { status: 201 });
  } catch (e) { return handleError(e); }
}
