import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { resolveBranchId, branchOr } from '@/lib/pos/server';
import { finiteNumber } from '@/lib/validate';

export async function GET() {
  try {
    const access = await requirePermission('products.view');
    const categories = await prisma.category.findMany({ where: { ...branchOr(access) }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] });
    return Response.json({ categories });
  } catch (e) { return handleError(e); }
}
export async function POST(req: Request) {
  try {
    const access = await requirePermission('products.create');
    const { name, branchId, sortOrder } = await req.json();
    if (!name) return Response.json({ error: 'name is required' }, { status: 400 });
    const sort = finiteNumber(sortOrder ?? 0, { integer: true });
    if (sort === null) return Response.json({ error: 'sortOrder must be an integer' }, { status: 400 });
    const scopedBranchId = branchId ? resolveBranchId(access, Number(branchId)) : (access.allBranches ? null : resolveBranchId(access));
    const category = await prisma.category.create({ data: { name, branchId: scopedBranchId, sortOrder: sort } });
    await audit(access, { action: 'products.create_category', module: 'products', recordId: category.id, newValue: { name }, branchId: category.branchId });
    return Response.json({ category }, { status: 201 });
  } catch (e) { return handleError(e); }
}
