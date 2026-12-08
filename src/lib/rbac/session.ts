/**
 * Signed session tokens: HMAC-SHA256 over a base64url JSON payload
 * (JWT-style, no external dependency). Pure — testable without Next.js.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';

export interface SessionPayload {
  uid: number;
  exp: number; // unix seconds
  iat: number;
}

function b64url(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}
function sign(data: string, secret: string): string {
  return createHmac('sha256', secret).update(data).digest('base64url');
}

export function createSessionToken(userId: number, secret: string, ttlSeconds = 60 * 60 * 8, nowSeconds = Math.floor(Date.now() / 1000)): string {
  const payload: SessionPayload = { uid: userId, iat: nowSeconds, exp: nowSeconds + ttlSeconds };
  const body = b64url(JSON.stringify(payload));
  return `${body}.${sign(body, secret)}`;
}

export function verifySessionToken(token: string | undefined | null, secret: string, nowSeconds = Math.floor(Date.now() / 1000)): SessionPayload | null {
  if (!token) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const expected = sign(body, secret);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SessionPayload;
    if (typeof payload.uid !== 'number' || typeof payload.exp !== 'number') return null;
    if (payload.exp <= nowSeconds) return null; // expired
    return payload;
  } catch {
    return null;
  }
}
