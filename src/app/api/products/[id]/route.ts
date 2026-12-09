import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { dec } from '@/lib/pos/server';

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await requirePermission('products.edit');
    const id = Number((await params).id);
    const body = await req.json();
    // Price changes are NOT accepted here — they must go through the audited
    // /api/products/[id]/price endpoint gated by products.change_price.
    const { price: _ignored, ...rest } = body;
    const product = await prisma.product.update({ where: { id }, data: { name: rest.name, description: rest.description, imageUrl: rest.imageUrl !== undefined ? (rest.imageUrl ? String(rest.imageUrl) : null) : undefined, cost: rest.cost !== undefined ? Number(rest.cost) : undefined, categoryId: rest.categoryId !== undefined ? (rest.categoryId ? Number(rest.categoryId) : null) : undefined, isAvailable: rest.isAvailable, isActive: typeof rest.isActive === 'boolean' ? rest.isActive : undefined, recipe: rest.recipe } });
    await audit(access, { action: 'products.edit', module: 'products', recordId: id, newValue: rest, branchId: product.branchId });
    return Response.json({ product: dec(product) });
  } catch (e) { return handleError(e); }
}
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await requirePermission('products.delete');
    const id = Number((await params).id);
    const product = await prisma.product.update({ where: { id }, data: { isActive: false } });
    await audit(access, { action: 'products.delete', module: 'products', recordId: id, previousValue: { name: product.name } });
    return Response.json({ ok: true });
  } catch (e) { return handleError(e); }
}
