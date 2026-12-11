import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { dec } from '@/lib/pos/server';
import { canAccessBranch, AuthError } from '@/lib/rbac/engine';

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await requirePermission('inventory.edit');
    const id = Number((await params).id);
    const body = await req.json();
    const existing = await prisma.inventoryItem.findUnique({ where: { id } });
    if (!existing) return Response.json({ error: 'Inventory item not found' }, { status: 404 });
    if (!canAccessBranch(access, existing.branchId)) throw new AuthError(403, 'Forbidden: no access to this branch');
    const item = await prisma.inventoryItem.update({ where: { id }, data: { name: body.name, unit: body.unit, reorderLevel: body.reorderLevel !== undefined ? Number(body.reorderLevel) : undefined, costPerUnit: body.costPerUnit !== undefined ? Number(body.costPerUnit) : undefined } });
    await audit(access, { action: 'inventory.edit', module: 'inventory', recordId: id, newValue: body, branchId: item.branchId });
    return Response.json({ item: dec(item) });
  } catch (e) { return handleError(e); }
}
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await requirePermission('inventory.delete');
    const id = Number((await params).id);
    const existing = await prisma.inventoryItem.findUnique({ where: { id } });
    if (!existing) return Response.json({ error: 'Inventory item not found' }, { status: 404 });
    if (!canAccessBranch(access, existing.branchId)) throw new AuthError(403, 'Forbidden: no access to this branch');
    await prisma.inventoryItem.delete({ where: { id } });
    await audit(access, { action: 'inventory.delete', module: 'inventory', recordId: id, branchId: existing.branchId });
    return Response.json({ ok: true });
  } catch (e) { return handleError(e); }
}
