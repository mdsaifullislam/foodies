import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { resolveBranchId, scope, dec } from '@/lib/pos/server';
import { finiteNumber } from '@/lib/validate';

export async function GET() {
  try {
    const access = await requirePermission('expenses.view');
    const expenses = await prisma.expense.findMany({ where: scope(access), orderBy: { spentAt: 'desc' }, take: 200 });
    return Response.json({ expenses: dec(expenses) });
  } catch (e) { return handleError(e); }
}
export async function POST(req: Request) {
  try {
    const access = await requirePermission('expenses.create');
    const body = await req.json();
    const amount = finiteNumber(body.amount, { minExclusive: 0 });
    if (!body.title || amount === null) return Response.json({ error: 'title and a positive amount are required' }, { status: 400 });
    const spentAt = body.spentAt ? new Date(body.spentAt) : new Date();
    if (Number.isNaN(spentAt.getTime())) return Response.json({ error: 'spentAt must be a valid date' }, { status: 400 });
    const branchId = resolveBranchId(access, body.branchId ? Number(body.branchId) : undefined);
    const expense = await prisma.expense.create({ data: { title: body.title, category: body.category ?? 'General', amount, branchId, note: body.note ?? null, spentAt, createdById: access.userId } });
    await audit(access, { action: 'expenses.create', module: 'finance', recordId: expense.id, newValue: { title: expense.title, amount: Number(expense.amount) }, branchId });
    return Response.json({ expense: dec(expense) }, { status: 201 });
  } catch (e) { return handleError(e); }
}
