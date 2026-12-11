import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { canAccessBranch, AuthError, requiresApproval } from '@/lib/rbac/engine';
import { dec } from '@/lib/pos/server';
import { hasPendingDuplicate } from '@/lib/approvals';

// Stock adjustment is approval-gated by policy (inventory.adjust_stock):
// the request is recorded now and applied by an approver on decision.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await requirePermission('inventory.adjust_stock');
    const id = Number((await params).id);
    const item = await prisma.inventoryItem.findUnique({ where: { id } });
    if (!item) return Response.json({ error: 'Inventory item not found' }, { status: 404 });
    if (!canAccessBranch(access, item.branchId)) throw new AuthError(403, 'Forbidden: no access to this branch');
    const { delta, reason } = await req.json() as { delta: number; reason?: string };
    if (typeof delta !== 'number' || delta === 0) return Response.json({ error: 'delta must be a non-zero number' }, { status: 400 });
    const policies = await prisma.approvalPolicy.findMany();
    if (requiresApproval(policies, 'inventory.adjust_stock')) {
      if (await hasPendingDuplicate('inventory.adjust_stock', { inventoryItemId: id })) return Response.json({ error: 'A pending approval request already exists for this record' }, { status: 409 });
      const approval = await prisma.approvalRequest.create({ data: { action: 'inventory.adjust_stock', module: 'inventory', payload: { inventoryItemId: id, delta }, reason: reason ?? null, requestedById: access.userId, branchId: item.branchId } });
      await audit(access, { action: 'inventory.adjust_stock.approval_required', module: 'inventory', recordId: id, newValue: { delta, approvalRequestId: approval.id }, reason: reason ?? null, branchId: item.branchId });
      return Response.json({ status: 'approval_required', approvalRequestId: approval.id }, { status: 202 });
    }
    const updated = await prisma.inventoryItem.update({ where: { id }, data: { quantity: Math.max(0, item.quantity + delta) } });
    await prisma.stockMovement.create({ data: { inventoryItemId: id, type: 'ADJUSTMENT', quantity: delta, note: reason ?? 'Manual adjustment', createdById: access.userId } });
    await audit(access, { action: 'inventory.adjust_stock', module: 'inventory', recordId: id, previousValue: { quantity: item.quantity }, newValue: { quantity: updated.quantity }, reason: reason ?? null, branchId: item.branchId });
    return Response.json({ item: dec(updated) });
  } catch (e) { return handleError(e); }
}
