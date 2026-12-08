import { prisma } from '../prisma';
import { writeAuditLog } from '../audit';
import { AuthError, type EffectiveAccess } from './engine';

/** Display name for audit records, resolved server-side from the session user. */
export async function actorName(userId: number): Promise<string> {
  const emp = await prisma.employee.findUnique({ where: { userId } });
  if (emp) return `${emp.firstName} ${emp.lastName}`.trim();
  const user = await prisma.user.findUnique({ where: { id: userId } });
  return user?.username ?? `user:${userId}`;
}

export async function audit(access: EffectiveAccess, input: Omit<Parameters<typeof writeAuditLog>[0], 'userId' | 'employeeName'>) {
  return writeAuditLog({ ...input, userId: access.userId, employeeName: await actorName(access.userId) });
}

export function handleError(err: unknown): Response {
  if (err instanceof AuthError) return Response.json({ error: err.message }, { status: err.status });
  console.error(err);
  return Response.json({ error: 'Internal server error' }, { status: 500 });
}
