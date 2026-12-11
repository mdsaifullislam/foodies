import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { resolveBranchId, branchOr } from '@/lib/pos/server';

export async function GET(req: Request) {
  try {
    const access = await requirePermission('customers.view');
    const q = new URL(req.url).searchParams.get('q');
    const customers = await prisma.customer.findMany({ where: { AND: [branchOr(access), ...(q ? [{ OR: [{ name: { contains: q, mode: 'insensitive' as const } }, { phone: { contains: q } }] }] : [])] }, orderBy: { name: 'asc' }, take: 200 });
    return Response.json({ customers });
  } catch (e) { return handleError(e); }
}
export async function POST(req: Request) {
  try {
    const access = await requirePermission('customers.create');
    const body = await req.json();
    if (!body.name) return Response.json({ error: 'name is required' }, { status: 400 });
    const customer = await prisma.customer.create({ data: { name: body.name, phone: body.phone ?? null, email: body.email ?? null, address: body.address ?? null, branchId: body.branchId ? resolveBranchId(access, Number(body.branchId)) : (access.branchIds.length ? Math.min(...access.branchIds) : null) } });
    await audit(access, { action: 'customers.create', module: 'customers', recordId: customer.id, newValue: { name: customer.name }, branchId: customer.branchId });
    return Response.json({ customer }, { status: 201 });
  } catch (e) { return handleError(e); }
}
