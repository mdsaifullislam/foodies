import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { resolveBranchId, scope } from '@/lib/pos/server';

export async function GET() {
  try {
    const access = await requirePermission('products.view');
    const categories = await prisma.category.findMany({ where: { OR: [{ branchId: null }, scope(access)] }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] });
    return Response.json({ categories });
  } catch (e) { return handleError(e); }
}
export async function POST(req: Request) {
  try {
    const access = await requirePermission('products.create');
    const { name, branchId, sortOrder } = await req.json();
    if (!name) return Response.json({ error: 'name is required' }, { status: 400 });
    const category = await prisma.category.create({ data: { name, branchId: branchId ? resolveBranchId(access, Number(branchId)) : null, sortOrder: Number(sortOrder ?? 0) } });
    await audit(access, { action: 'products.create_category', module: 'products', recordId: category.id, newValue: { name } });
    return Response.json({ category }, { status: 201 });
  } catch (e) { return handleError(e); }
}
