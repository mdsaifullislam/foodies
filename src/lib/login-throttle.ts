/**
 * In-memory login throttling (#12: login had no rate limiting).
 *
 * Sliding window of failed attempts per key (caller keys by IP + username,
 * so one attacker cannot lock a victim out from a different address, and a
 * shared POS terminal IP does not lock out every account at once).
 *
 * Limits of the in-memory approach, accepted for now: state resets on
 * restart/redeploy and is per-instance, so this only throttles properly on
 * the current single-instance deployment. A multi-instance deployment
 * needs a shared store (DB/Redis) — the LoginHistory table already records
 * every non-throttled attempt if that move is made.
 *
 * The key map is capped so an attacker spraying random usernames cannot
 * grow memory without bound; oldest keys are evicted first.
 */
export class LoginThrottle {
  private failures = new Map<string, number[]>();

  constructor(
    private maxFailures = 10,
    private windowMs = 15 * 60 * 1000,
    private maxKeys = 10_000,
  ) {}

  private prune(key: string, now: number): number[] {
    const kept = (this.failures.get(key) ?? []).filter((t) => now - t < this.windowMs);
    if (kept.length === 0) this.failures.delete(key);
    else this.failures.set(key, kept);
    return kept;
  }

  /** Seconds until the caller may retry, or null if not throttled. */
  retryAfterSeconds(key: string, now = Date.now()): number | null {
    const kept = this.prune(key, now);
    if (kept.length < this.maxFailures) return null;
    const oldest = Math.min(...kept);
    return Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000));
  }

  recordFailure(key: string, now = Date.now()): void {
    const kept = this.prune(key, now);
    kept.push(now);
    // Re-insert so Map iteration order tracks most-recent activity.
    this.failures.delete(key);
    this.failures.set(key, kept);
    while (this.failures.size > this.maxKeys) {
      const oldestKey = this.failures.keys().next().value;
      if (oldestKey === undefined) break;
      this.failures.delete(oldestKey);
    }
  }

  /** A successful login clears the failure history for that key. */
  recordSuccess(key: string): void {
    this.failures.delete(key);
  }
}

/** Process-wide throttle used by the login route. */
export const loginThrottle = new LoginThrottle();
