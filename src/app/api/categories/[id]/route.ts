import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await requirePermission('products.edit');
    const id = Number((await params).id);
    const body = await req.json();
    const category = await prisma.category.update({ where: { id }, data: { name: body.name, sortOrder: body.sortOrder !== undefined ? Number(body.sortOrder) : undefined, isActive: body.isActive } });
    await audit(access, { action: 'products.edit_category', module: 'products', recordId: id, newValue: body });
    return Response.json({ category });
  } catch (e) { return handleError(e); }
}
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await requirePermission('products.delete');
    const id = Number((await params).id);
    await prisma.category.delete({ where: { id } });
    await audit(access, { action: 'products.delete_category', module: 'products', recordId: id });
    return Response.json({ ok: true });
  } catch (e) { return handleError(e); }
}
