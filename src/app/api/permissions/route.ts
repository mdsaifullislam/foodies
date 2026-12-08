import { requirePermission } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { handleError } from '@/lib/rbac/server-helpers';

export async function GET() {
  try {
    await requirePermission('roles.view');
    const permissions = await prisma.permission.findMany({ orderBy: [{ module: 'asc' }, { key: 'asc' }] });
    return Response.json({ permissions });
  } catch (e) { return handleError(e); }
}
