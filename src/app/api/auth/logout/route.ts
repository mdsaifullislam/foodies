import { clearSessionCookie, getSessionAccess } from '@/lib/rbac/auth';
import { writeAuditLog } from '@/lib/audit';
import { actorName } from '@/lib/rbac/server-helpers';

export async function POST() {
  const access = await getSessionAccess();
  if (access) await writeAuditLog({ userId: access.userId, employeeName: await actorName(access.userId), action: 'auth.logout', module: 'auth' });
  await clearSessionCookie();
  return Response.json({ ok: true });
}
