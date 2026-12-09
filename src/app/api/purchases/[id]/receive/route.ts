import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { canAccessBranch, AuthError } from '@/lib/rbac/engine';
import { dec } from '@/lib/pos/server';

// Receiving a purchase adds its quantities into stock (with movements + audit).
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await requirePermission('purchases.edit');
    const id = Number((await params).id);
    const purchase = await prisma.purchase.findUnique({ where: { id }, include: { items: true } });
    if (!purchase) return Response.json({ error: 'Purchase not found' }, { status: 404 });
    if (!canAccessBranch(access, purchase.branchId)) throw new AuthError(403, 'Forbidden: no access to this branch');
    if (purchase.status === 'RECEIVED') return Response.json({ error: 'Purchase already received' }, { status: 400 });
    for (const item of purchase.items) {
      let inv = item.inventoryItemId ? await prisma.inventoryItem.findUnique({ where: { id: item.inventoryItemId } }) : await prisma.inventoryItem.findFirst({ where: { branchId: purchase.branchId, name: item.name } });
      if (!inv) inv = await prisma.inventoryItem.create({ data: { name: item.name, unit: item.unit, quantity: 0, branchId: purchase.branchId, costPerUnit: item.unitCost } });
      await prisma.inventoryItem.update({ where: { id: inv.id }, data: { quantity: inv.quantity + item.quantity } });
      await prisma.stockMovement.create({ data: { inventoryItemId: inv.id, type: 'PURCHASE', quantity: item.quantity, note: `Purchase #${purchase.id} from ${purchase.supplier}`, createdById: access.userId } });
    }
    const updated = await prisma.purchase.update({ where: { id }, data: { status: 'RECEIVED', receivedAt: new Date() } });
    await audit(access, { action: 'purchases.receive', module: 'purchases', recordId: id, newValue: { status: 'RECEIVED' }, branchId: purchase.branchId });
    return Response.json({ purchase: dec(updated) });
  } catch (e) { return handleError(e); }
}
