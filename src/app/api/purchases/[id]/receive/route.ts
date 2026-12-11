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
    if (purchase.status === 'CANCELLED') return Response.json({ error: 'Purchase is cancelled' }, { status: 400 });

    // Claim PENDING -> RECEIVED atomically inside the same transaction as
    // every stock increment and movement: a concurrent receive (or a retry
    // after a partial failure) can no longer add the quantities twice, and
    // a mid-flow failure rolls the whole receive back.
    const updated = await prisma.$transaction(async (tx) => {
      const claimed = await tx.purchase.updateMany({
        where: { id, status: 'PENDING' },
        data: { status: 'RECEIVED', receivedAt: new Date() },
      });
      if (claimed.count === 0) throw new AuthError(400, 'Purchase already received');
      // Ascending inventoryItemId = same lock order as stock deduction.
      const sortedItems = [...purchase.items].sort((a, b) => (a.inventoryItemId ?? Number.MAX_SAFE_INTEGER) - (b.inventoryItemId ?? Number.MAX_SAFE_INTEGER) || a.name.localeCompare(b.name));
      for (const item of sortedItems) {
        const linked = item.inventoryItemId
          ? await tx.inventoryItem.findUnique({ where: { id: item.inventoryItemId }, select: { id: true, branchId: true } })
          : null;
        if (linked && linked.branchId !== purchase.branchId) throw new AuthError(400, `Linked inventory item ${linked.id} belongs to another branch`);
        let inventoryItemId: number;
        if (linked) {
          await tx.inventoryItem.update({ where: { id: linked.id }, data: { quantity: { increment: item.quantity } } });
          inventoryItemId = linked.id;
        } else {
          // Upsert on the [branchId, name] unique key so two purchases
          // introducing the same new item cannot collide on create.
          const inv = await tx.inventoryItem.upsert({
            where: { branchId_name: { branchId: purchase.branchId, name: item.name } },
            create: { name: item.name, unit: item.unit, quantity: item.quantity, branchId: purchase.branchId, costPerUnit: item.unitCost },
            update: { quantity: { increment: item.quantity } },
          });
          inventoryItemId = inv.id;
        }
        await tx.stockMovement.create({ data: { inventoryItemId, type: 'PURCHASE', quantity: item.quantity, note: `Purchase #${purchase.id} from ${purchase.supplier}`, createdById: access.userId } });
      }
      return tx.purchase.findUniqueOrThrow({ where: { id } });
    });
    await audit(access, { action: 'purchases.receive', module: 'purchases', recordId: id, newValue: { status: 'RECEIVED' }, branchId: purchase.branchId });
    return Response.json({ purchase: dec(updated) });
  } catch (e) { return handleError(e); }
}
