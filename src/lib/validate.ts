/**
 * Pure input-validation helpers for API routes (#12 hardening).
 * Routes historically did `Number(body.x)` and stored the result, so
 * negative, NaN and Infinity amounts/prices/quantities reached the DB
 * (NaN also slips past `x < 0` / `x <= 0` checks). These helpers return
 * null for anything that is not a usable number so callers can 400.
 */

export interface NumberBounds {
  /** Inclusive lower bound. */
  min?: number;
  /** Exclusive lower bound (e.g. amounts that must be > 0). */
  minExclusive?: number;
  /** Inclusive upper bound. */
  max?: number;
  integer?: boolean;
}

/**
 * Parse a client-supplied numeric field. Accepts numbers and numeric
 * strings (existing clients send both); rejects booleans, null, empty
 * strings, NaN and ±Infinity, and anything outside the given bounds.
 */
export function finiteNumber(value: unknown, bounds: NumberBounds = {}): number | null {
  if (typeof value === 'boolean' || value === null || value === undefined) return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  if (bounds.integer && !Number.isInteger(n)) return null;
  if (bounds.min !== undefined && n < bounds.min) return null;
  if (bounds.minExclusive !== undefined && n <= bounds.minExclusive) return null;
  if (bounds.max !== undefined && n > bounds.max) return null;
  return n;
}

/**
 * Minimum password policy for newly created accounts. 8 chars matches the
 * existing demo-password length so seeded/demo flows are unaffected; the
 * upper cap is bcrypt's 72-BYTE input limit (not characters): bcrypt
 * silently ignores everything past byte 72, so a 40-character password
 * of 2-byte characters would otherwise pass a char cap while its suffix
 * never participates in hash/compare.
 */
export function isAcceptablePassword(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 8 && Buffer.byteLength(value, 'utf8') <= 72;
}
