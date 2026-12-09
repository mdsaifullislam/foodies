import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { resolveBranchId, scope, dec } from '@/lib/pos/server';

export async function GET(req: Request) {
  try {
    const access = await requirePermission('products.view');
    const url = new URL(req.url);
    const categoryId = url.searchParams.get('categoryId');
    const q = url.searchParams.get('q');
    const products = await prisma.product.findMany({
      where: { isActive: true, OR: [{ branchId: null }, scope(access)], ...(categoryId ? { categoryId: Number(categoryId) } : {}), ...(q ? { name: { contains: q, mode: 'insensitive' } } : {}) },
      include: { category: true }, orderBy: { name: 'asc' },
    });
    return Response.json({ products: dec(products) });
  } catch (e) { return handleError(e); }
}
export async function POST(req: Request) {
  try {
    const access = await requirePermission('products.create');
    const body = await req.json();
    if (!body.name || body.price === undefined) return Response.json({ error: 'name and price are required' }, { status: 400 });
    const product = await prisma.product.create({ data: { name: body.name, description: body.description ?? null, imageUrl: body.imageUrl ? String(body.imageUrl) : null, price: Number(body.price), cost: body.cost !== undefined ? Number(body.cost) : null, categoryId: body.categoryId ? Number(body.categoryId) : null, branchId: body.branchId ? resolveBranchId(access, Number(body.branchId)) : null, isAvailable: body.isAvailable ?? true, recipe: body.recipe ?? undefined } });
    await audit(access, { action: 'products.create', module: 'products', recordId: product.id, newValue: { name: product.name, price: Number(product.price) }, branchId: product.branchId });
    return Response.json({ product: dec(product) }, { status: 201 });
  } catch (e) { return handleError(e); }
}
