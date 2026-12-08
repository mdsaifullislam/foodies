import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { audit, handleError } from '@/lib/rbac/server-helpers';

export async function GET() {
  try {
    await requirePermission('roles.view');
    const roles = await prisma.role.findMany({ include: { _count: { select: { userRoles: true, rolePermissions: true } } }, orderBy: { name: 'asc' } });
    return Response.json({ roles });
  } catch (e) { return handleError(e); }
}

export async function POST(req: Request) {
  try {
    const access = await requirePermission('roles.create');
    const { name, description } = await req.json();
    if (!name) return Response.json({ error: 'name is required' }, { status: 400 });
    const slug = String(name).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-');
    const role = await prisma.role.create({ data: { name, slug, description: description ?? null, isBuiltIn: false } });
    await audit(access, { action: 'roles.create', module: 'roles', recordId: role.id, newValue: { name, slug } });
    return Response.json({ role }, { status: 201 });
  } catch (e) { return handleError(e); }
}
