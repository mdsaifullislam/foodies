import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { canAccessBranch, AuthError } from '@/lib/rbac/engine';

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await requirePermission('tables.edit');
    const id = Number((await params).id);
    const body = await req.json();
    const existing = await prisma.diningTable.findUnique({ where: { id } });
    if (!existing) return Response.json({ error: 'Table not found' }, { status: 404 });
    if (!access.allBranches && !access.branchIds.includes(existing.branchId)) return Response.json({ error: 'Forbidden: no access to this branch' }, { status: 403 });
    const table = await prisma.diningTable.update({ where: { id }, data: { name: body.name, seats: body.seats !== undefined ? Number(body.seats) : undefined, status: body.status } });
    await audit(access, { action: 'tables.edit', module: 'tables', recordId: id, newValue: body, branchId: table.branchId });
    return Response.json({ table });
  } catch (e) { return handleError(e); }
}
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await requirePermission('tables.delete');
    const id = Number((await params).id);
    const existing = await prisma.diningTable.findUnique({ where: { id } });
    if (!existing) return Response.json({ error: 'Table not found' }, { status: 404 });
    if (!canAccessBranch(access, existing.branchId)) throw new AuthError(403, 'Forbidden: no access to this branch');
    await prisma.diningTable.delete({ where: { id } });
    await audit(access, { action: 'tables.delete', module: 'tables', recordId: id, branchId: existing.branchId });
    return Response.json({ ok: true });
  } catch (e) { return handleError(e); }
}
