import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { setSessionCookie } from '@/lib/rbac/auth';
import { writeAuditLog } from '@/lib/audit';

export async function POST(req: Request) {
  const { username, password } = await req.json().catch(() => ({}));
  const ip = req.headers.get('x-forwarded-for') ?? undefined;
  const userAgent = req.headers.get('user-agent') ?? undefined;
  const user = typeof username === 'string' ? await prisma.user.findUnique({ where: { username } }) : null;
  const ok = !!user && user.isActive && typeof password === 'string' && (await bcrypt.compare(password, user.passwordHash));
  await prisma.loginHistory.create({ data: { userId: user?.id ?? null, username: String(username ?? ''), success: ok, ip, userAgent } });
  await writeAuditLog({ userId: user?.id ?? null, employeeName: String(username ?? 'unknown'), action: ok ? 'auth.login' : 'auth.login_failed', module: 'auth' });
  if (!ok) return Response.json({ error: 'Invalid credentials' }, { status: 401 });
  await setSessionCookie(user!.id);
  return Response.json({ ok: true, userId: user!.id, username: user!.username });
}
