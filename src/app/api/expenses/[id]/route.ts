import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { dec } from '@/lib/pos/server';
import { finiteNumber } from '@/lib/validate';

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await requirePermission('expenses.edit');
    const id = Number((await params).id);
    const body = await req.json();
    const amount = body.amount !== undefined ? finiteNumber(body.amount, { minExclusive: 0 }) : undefined;
    if (amount === null) return Response.json({ error: 'amount must be a positive number' }, { status: 400 });
    const expense = await prisma.expense.update({ where: { id }, data: { title: body.title, category: body.category, amount, note: body.note } });
    await audit(access, { action: 'expenses.edit', module: 'finance', recordId: id, newValue: body, branchId: expense.branchId });
    return Response.json({ expense: dec(expense) });
  } catch (e) { return handleError(e); }
}
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await requirePermission('expenses.delete');
    const id = Number((await params).id);
    const before = await prisma.expense.findUnique({ where: { id } });
    await prisma.expense.delete({ where: { id } });
    await audit(access, { action: 'expenses.delete', module: 'finance', recordId: id, previousValue: before ? { title: before.title, amount: Number(before.amount) } : undefined, branchId: before?.branchId });
    return Response.json({ ok: true });
  } catch (e) { return handleError(e); }
}
