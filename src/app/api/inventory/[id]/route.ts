import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { dec } from '@/lib/pos/server';
import { finiteNumber } from '@/lib/validate';

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await requirePermission('inventory.edit');
    const id = Number((await params).id);
    const body = await req.json();
    const reorderLevel = body.reorderLevel !== undefined ? finiteNumber(body.reorderLevel, { min: 0 }) : undefined;
    const costPerUnit = body.costPerUnit !== undefined ? finiteNumber(body.costPerUnit, { min: 0 }) : undefined;
    if (reorderLevel === null || costPerUnit === null) return Response.json({ error: 'reorderLevel and costPerUnit must be non-negative numbers' }, { status: 400 });
    const item = await prisma.inventoryItem.update({ where: { id }, data: { name: body.name, unit: body.unit, reorderLevel, costPerUnit } });
    await audit(access, { action: 'inventory.edit', module: 'inventory', recordId: id, newValue: body, branchId: item.branchId });
    return Response.json({ item: dec(item) });
  } catch (e) { return handleError(e); }
}
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await requirePermission('inventory.delete');
    const id = Number((await params).id);
    await prisma.inventoryItem.delete({ where: { id } });
    await audit(access, { action: 'inventory.delete', module: 'inventory', recordId: id });
    return Response.json({ ok: true });
  } catch (e) { return handleError(e); }
}
