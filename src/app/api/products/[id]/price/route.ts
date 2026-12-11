import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { AuthError, canAccessBranch } from '@/lib/rbac/engine';

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await requirePermission('products.change_price');
    const id = Number((await params).id);
    const { price } = await req.json();
    if (typeof price !== 'number' || !Number.isFinite(price) || price < 0) return Response.json({ error: 'price must be a non-negative number' }, { status: 400 });
    const before = await prisma.product.findUnique({ where: { id } });
    if (!before) return Response.json({ error: 'Product not found' }, { status: 404 });
    if (before.branchId && !canAccessBranch(access, before.branchId)) throw new AuthError(403, 'Forbidden: no access to that branch');
    const product = await prisma.product.update({ where: { id }, data: { price } });
    await audit(access, { action: 'products.change_price', module: 'products', recordId: id, previousValue: { price: before.price.toString() }, newValue: { price }, branchId: before.branchId });
    return Response.json({ product: { ...product, price: product.price.toString() } });
  } catch (e) { return handleError(e); }
}
