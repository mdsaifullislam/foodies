import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';
import { branchOr, resolveBranchId } from '@/lib/pos/server';
import { finiteNumber } from '@/lib/validate';

export async function GET() {
  try {
    const access = await requirePermission('settings.view');
    const settings = await prisma.setting.findMany({ where: { ...branchOr(access) }, orderBy: { key: 'asc' } });
    return Response.json({ settings });
  } catch (e) { return handleError(e); }
}
export async function POST(req: Request) {
  try {
    const access = await requirePermission('settings.manage');
    const { key, value, branchId } = await req.json();
    if (!key || value === undefined) return Response.json({ error: 'key and value are required' }, { status: 400 });
    if (key === 'tax_percent' && finiteNumber(value, { min: 0, max: 100 }) === null) return Response.json({ error: 'tax_percent must be a number between 0 and 100' }, { status: 400 });
    // Branch-scoped users write a branch setting, never the global one.
    const bid = branchId ? Number(branchId) : (access.allBranches ? null : resolveBranchId(access));
    if (bid && !access.allBranches && !access.branchIds.includes(bid)) return Response.json({ error: 'Forbidden: no access to this branch' }, { status: 403 });
    const existing = await prisma.setting.findFirst({ where: { key, branchId: bid } });
    const setting = existing ? await prisma.setting.update({ where: { id: existing.id }, data: { value: String(value) } }) : await prisma.setting.create({ data: { key, value: String(value), branchId: bid } });
    await audit(access, { action: 'settings.manage', module: 'settings', recordId: setting.id, previousValue: existing ? { value: existing.value } : undefined, newValue: { key, value: String(value) }, branchId: bid });
    return Response.json({ setting });
  } catch (e) { return handleError(e); }
}
