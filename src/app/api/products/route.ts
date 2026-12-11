import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { resolveBranchId, branchOr, dec } from '@/lib/pos/server';
import { finiteNumber } from '@/lib/validate';

export async function GET(req: Request) {
  try {
    const access = await requirePermission('products.view');
    const url = new URL(req.url);
    const categoryId = url.searchParams.get('categoryId');
    const q = url.searchParams.get('q');
    const products = await prisma.product.findMany({
      where: { isActive: true, ...branchOr(access), ...(categoryId ? { categoryId: Number(categoryId) } : {}), ...(q ? { name: { contains: q, mode: 'insensitive' } } : {}) },
      include: { category: true }, orderBy: { name: 'asc' },
    });
    return Response.json({ products: dec(products) });
  } catch (e) { return handleError(e); }
}
export async function POST(req: Request) {
  try {
    const access = await requirePermission('products.create');
    const body = await req.json();
    const price = finiteNumber(body.price, { min: 0 });
    const cost = body.cost !== undefined && body.cost !== null ? finiteNumber(body.cost, { min: 0 }) : null;
    if (!body.name || price === null || (body.cost !== undefined && body.cost !== null && cost === null)) return Response.json({ error: 'name and a non-negative price (and cost, if given) are required' }, { status: 400 });
    // A branch-scoped user must not create a global (all-branch) product by
    // omitting branchId; default to their branch like customers.create does.
    // All-branches users keep creating global products (current UI behaviour).
    const branchId = body.branchId ? resolveBranchId(access, Number(body.branchId)) : (access.allBranches ? null : resolveBranchId(access));
    const product = await prisma.product.create({ data: { name: body.name, description: body.description ?? null, imageUrl: body.imageUrl ? String(body.imageUrl) : null, price, cost, categoryId: body.categoryId ? Number(body.categoryId) : null, branchId, isAvailable: body.isAvailable ?? true, recipe: body.recipe ?? undefined } });
    await audit(access, { action: 'products.create', module: 'products', recordId: product.id, newValue: { name: product.name, price: Number(product.price) }, branchId: product.branchId });
    return Response.json({ product: dec(product) }, { status: 201 });
  } catch (e) { return handleError(e); }
}
