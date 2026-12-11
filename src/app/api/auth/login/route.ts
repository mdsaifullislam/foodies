import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { setSessionCookie } from '@/lib/rbac/auth';
import { writeAuditLog } from '@/lib/audit';
import { loginThrottle, loginThrottleKeys } from '@/lib/login-throttle';

// Compared against when the username does not exist (or is inactive / the
// password is not a string) so response timing does not reveal whether an
// account exists. This is a hash of a random throwaway value, not a credential.
const DUMMY_HASH = '$2b$10$mmcpTcZOM7j3rVV/WoUvWuckb1/cXFvGiQC6bEBScJfm7R0sJ9.zi';

export async function POST(req: Request) {
  const { username, password } = await req.json().catch(() => ({}));
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || undefined;
  const userAgent = req.headers.get('user-agent') ?? undefined;
  // Reserve the attempt in both the per-IP+username and per-IP aggregate
  // buckets synchronously, before the DB lookup and bcrypt compare, so a
  // parallel burst counts against itself instead of every request passing
  // the check before any failure is recorded. Keys are fixed-size hashes,
  // so attacker-chosen username/header length cannot grow throttle memory.
  const { userKey, ipKey } = loginThrottleKeys(ip, username);
  const reservation = loginThrottle.beginAttempt(userKey, ipKey);
  const retryAfter = reservation.retryAfterSeconds;
  if (retryAfter !== null) {
    // No LoginHistory/audit row for throttled attempts: writing one per
    // attempt would let an attacker spam the DB the throttle protects.
    return Response.json(
      { error: 'Too many failed login attempts. Try again later.' },
      { status: 429, headers: { 'Retry-After': String(retryAfter) } },
    );
  }
  const user = typeof username === 'string' ? await prisma.user.findUnique({ where: { username } }) : null;
  const passwordOk = await bcrypt.compare(
    typeof password === 'string' ? password : '',
    user?.passwordHash ?? DUMMY_HASH,
  );
  const ok = !!user && user.isActive && typeof password === 'string' && passwordOk;
  // Failure needs no recording (the reservation already counts); success
  // refunds the reservation and clears the user bucket's prior failures.
  loginThrottle.completeAttempt(userKey, ipKey, reservation, ok);
  await prisma.loginHistory.create({ data: { userId: user?.id ?? null, username: String(username ?? ''), success: ok, ip, userAgent } });
  await writeAuditLog({ userId: user?.id ?? null, employeeName: String(username ?? 'unknown'), action: ok ? 'auth.login' : 'auth.login_failed', module: 'auth' });
  if (!ok) return Response.json({ error: 'Invalid credentials' }, { status: 401 });
  await setSessionCookie(user!.id);
  return Response.json({ ok: true, userId: user!.id, username: user!.username });
}
