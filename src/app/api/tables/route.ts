import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { resolveBranchId, scope } from '@/lib/pos/server';
import { finiteNumber } from '@/lib/validate';

export async function GET() {
  try {
    const access = await requirePermission('tables.view');
    const tables = await prisma.diningTable.findMany({ where: scope(access), orderBy: [{ branchId: 'asc' }, { name: 'asc' }] });
    return Response.json({ tables });
  } catch (e) { return handleError(e); }
}
export async function POST(req: Request) {
  try {
    const access = await requirePermission('tables.create');
    const body = await req.json();
    if (!body.name) return Response.json({ error: 'name is required' }, { status: 400 });
    const branchId = resolveBranchId(access, body.branchId ? Number(body.branchId) : undefined);
    const seats = finiteNumber(body.seats ?? 4, { min: 1, max: 100, integer: true });
    if (seats === null) return Response.json({ error: 'seats must be an integer between 1 and 100' }, { status: 400 });
    const status = (['FREE', 'OCCUPIED', 'RESERVED'].includes(body.status) ? body.status : 'FREE') as 'FREE' | 'OCCUPIED' | 'RESERVED';
    const table = await prisma.diningTable.create({ data: { name: body.name, seats, branchId, status } });
    await audit(access, { action: 'tables.create', module: 'tables', recordId: table.id, newValue: { name: table.name }, branchId });
    return Response.json({ table }, { status: 201 });
  } catch (e) { return handleError(e); }
}
