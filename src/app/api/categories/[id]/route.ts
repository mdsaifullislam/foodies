import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { canAccessBranch, AuthError } from '@/lib/rbac/engine';

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await requirePermission('products.edit');
    const id = Number((await params).id);
    const body = await req.json();
    const existing = await prisma.category.findUnique({ where: { id } });
    if (!existing) return Response.json({ error: 'Category not found' }, { status: 404 });
    if (existing.branchId === null ? !access.allBranches : !canAccessBranch(access, existing.branchId)) throw new AuthError(403, 'Forbidden: no access to this branch');
    const category = await prisma.category.update({ where: { id }, data: { name: body.name, sortOrder: body.sortOrder !== undefined ? Number(body.sortOrder) : undefined, isActive: body.isActive } });
    await audit(access, { action: 'products.edit_category', module: 'products', recordId: id, newValue: body, branchId: existing.branchId });
    return Response.json({ category });
  } catch (e) { return handleError(e); }
}
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await requirePermission('products.delete');
    const id = Number((await params).id);
    const existing = await prisma.category.findUnique({ where: { id } });
    if (!existing) return Response.json({ error: 'Category not found' }, { status: 404 });
    if (existing.branchId === null ? !access.allBranches : !canAccessBranch(access, existing.branchId)) throw new AuthError(403, 'Forbidden: no access to this branch');
    await prisma.category.delete({ where: { id } });
    await audit(access, { action: 'products.delete_category', module: 'products', recordId: id, branchId: existing.branchId });
    return Response.json({ ok: true });
  } catch (e) { return handleError(e); }
}
