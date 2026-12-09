import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { dec } from '@/lib/pos/server';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await requirePermission('customers.view');
    const id = Number((await params).id);
    const customer = await prisma.customer.findUnique({ where: { id }, include: { orders: { orderBy: { createdAt: 'desc' }, take: 50 } } });
    if (!customer) return Response.json({ error: 'Customer not found' }, { status: 404 });
    if (customer.branchId && !access.allBranches && !access.branchIds.includes(customer.branchId)) return Response.json({ error: 'Forbidden: no access to this branch' }, { status: 403 });
    return Response.json({ customer: dec(customer) });
  } catch (e) { return handleError(e); }
}
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await requirePermission('customers.edit');
    const id = Number((await params).id);
    const body = await req.json();
    const customer = await prisma.customer.update({ where: { id }, data: { name: body.name, phone: body.phone, email: body.email, address: body.address } });
    await audit(access, { action: 'customers.edit', module: 'customers', recordId: id, newValue: body, branchId: customer.branchId });
    return Response.json({ customer });
  } catch (e) { return handleError(e); }
}
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await requirePermission('customers.delete');
    const id = Number((await params).id);
    await prisma.customer.delete({ where: { id } });
    await audit(access, { action: 'customers.delete', module: 'customers', recordId: id });
    return Response.json({ ok: true });
  } catch (e) { return handleError(e); }
}
