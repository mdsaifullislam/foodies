import { requirePermission, branchScopeWhere } from '@/lib/rbac/auth';
import { prisma } from '@/lib/prisma';
import { handleError } from '@/lib/rbac/server-helpers';

export async function GET(req: Request) {
  try {
    const access = await requirePermission('audit_logs.view');
    const url = new URL(req.url);
    const rawLimit = Number(url.searchParams.get('limit') ?? 100);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.floor(rawLimit), 1), 500) : 100;
    // Branch viewers see only their branches' entries. Null-branch entries
    // (logins, role/settings/backup administration) are system-wide and are
    // visible to all-branches users only — previously every branch viewer
    // could read them.
    const logs = await prisma.auditLog.findMany({
      where: branchScopeWhere(access),
      orderBy: { createdAt: 'desc' }, take: limit,
    });
    return Response.json({ logs });
  } catch (e) { return handleError(e); }
}
