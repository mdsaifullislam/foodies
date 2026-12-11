import { createHash } from 'node:crypto';

/**
 * In-memory login throttling (#12: login had no rate limiting).
 *
 * Two sliding-window buckets per attempt, both reserved synchronously
 * BEFORE the DB lookup / bcrypt compare (see beginAttempt):
 *  - per IP+username (default 10 failures / 15 min), so one attacker
 *    cannot lock a victim out from a different address and a shared POS
 *    terminal IP does not lock out every account at once;
 *  - per IP aggregate (default 30 failures / 15 min), so password
 *    spraying a few common passwords across many usernames from one
 *    address is throttled too. 30 leaves headroom for a shared POS IP
 *    with several staff mistyping, while capping a spray run.
 *
 * Reserving at check time (instead of recording after the ~140ms bcrypt
 * compare) is what binds parallel bursts: N concurrent attempts for the
 * same key see each other's reservations immediately, so at most
 * maxFailures of them ever reach the password compare. A reservation
 * simply stays counted if the attempt fails (or throws — fail closed);
 * on success it is refunded (see completeAttempt).
 *
 * Limits of the in-memory approach, accepted for now: state resets on
 * restart/redeploy and is per-instance, so this only throttles properly
 * on the current single-instance deployment. A multi-instance deployment
 * needs a shared store (DB/Redis) — the LoginHistory table already
 * records every non-throttled attempt if that move is made. Distributed
 * guessing against one account from many IPs (each under both caps) is
 * likewise not throttled; a per-username global cap was rejected because
 * it would let anyone lock a victim out.
 *
 * Memory bounds: keys are fixed-size hashes (loginThrottleKeys), and any
 * over-long key handed to this class is hashed down, so attacker-chosen
 * username / x-forwarded-for length cannot grow memory. The key map is
 * also count-capped; eviction is LRU (throttled attempts refresh their
 * key) and skips currently-throttled keys, so spraying fresh usernames
 * evicts the sprayer's own fresh keys instead of resetting an active
 * throttle. Only if every key in a full map is simultaneously throttled
 * (10k of them) does eviction fall back to oldest-first.
 */

interface Bucket {
  /** Timestamps of counted attempts (reservations + failures), ascending. */
  times: number[];
  limit: number;
}

export interface AttemptReservation {
  /** Seconds until retry, or null if the attempt was reserved. */
  retryAfterSeconds: number | null;
  /** Reservation timestamp; pass back to completeAttempt. */
  at: number;
}

const MAX_KEY_LENGTH = 128;

function hashComponent(value: string): string {
  return createHash('sha256').update(value).digest('hex').slice(0, 32);
}

/**
 * Fixed-size throttle keys for a login attempt. Inputs are truncated
 * before hashing so hashing cost is bounded too; a username/IP longer
 * than the truncation cannot be a real account/address, and collisions
 * past that point only share a throttle bucket among nonexistent
 * accounts, which is harmless.
 */
export function loginThrottleKeys(ip: string | undefined, username: unknown): { userKey: string; ipKey: string } {
  const ipPart = (ip ?? 'unknown-ip').slice(0, 64);
  const userPart = (typeof username === 'string' ? username.toLowerCase() : '').slice(0, 256);
  return {
    userKey: `u:${hashComponent(`${ipPart}|${userPart}`)}`,
    ipKey: `ip:${hashComponent(ipPart)}`,
  };
}

export class LoginThrottle {
  private buckets = new Map<string, Bucket>();

  constructor(
    private maxFailures = 10,
    private windowMs = 15 * 60 * 1000,
    private maxKeys = 10_000,
    private maxIpFailures = 30,
  ) {}

  /** Bound stored key size regardless of what the caller passes. */
  private normalize(key: string): string {
    return key.length <= MAX_KEY_LENGTH ? key : `h:${hashComponent(key)}`;
  }

  /** Drop expired timestamps; returns the bucket, or undefined if empty/gone. Does not reorder. */
  private prune(key: string, now: number): Bucket | undefined {
    const bucket = this.buckets.get(key);
    if (!bucket) return undefined;
    bucket.times = bucket.times.filter((t) => now - t < this.windowMs);
    if (bucket.times.length === 0) {
      this.buckets.delete(key);
      return undefined;
    }
    return bucket;
  }

  /** Mark key most-recently-used so LRU eviction reaches it last. */
  private touch(key: string): void {
    const bucket = this.buckets.get(key);
    if (!bucket) return;
    this.buckets.delete(key);
    this.buckets.set(key, bucket);
  }

  private retryAfter(bucket: Bucket, now: number): number | null {
    if (bucket.times.length < bucket.limit) return null;
    // Times are ascending; the attempt that must expire to drop below
    // the limit is the limit-th most recent one.
    const pivot = bucket.times[bucket.times.length - bucket.limit];
    return Math.max(1, Math.ceil((pivot + this.windowMs - now) / 1000));
  }

  private isThrottled(bucket: Bucket, now: number): boolean {
    if (bucket.times.length < bucket.limit) return false;
    const pivot = bucket.times[bucket.times.length - bucket.limit];
    return now - pivot < this.windowMs;
  }

  /**
   * Evict until within the key cap: oldest non-throttled key first, so
   * key-spraying cannot reset an active throttle. Falls back to the
   * oldest key only when every key is currently throttled.
   */
  private evict(now: number): void {
    while (this.buckets.size > this.maxKeys) {
      let victim: string | undefined;
      for (const [key, bucket] of this.buckets) {
        if (!this.isThrottled(bucket, now)) {
          victim = key;
          break;
        }
      }
      victim ??= this.buckets.keys().next().value;
      if (victim === undefined) break;
      this.buckets.delete(victim);
    }
  }

  private addAttempt(key: string, limit: number, now: number): void {
    let bucket = this.prune(key, now);
    if (!bucket) {
      bucket = { times: [], limit };
      this.buckets.set(key, bucket);
    }
    bucket.limit = limit;
    bucket.times.push(now);
    this.touch(key);
    this.evict(now);
  }

  /**
   * Check both buckets and, if allowed, reserve this attempt in both —
   * synchronously, before any await in the caller. This is the
   * concurrency fix: parallel attempts count against each other
   * immediately instead of all passing a check whose failures only land
   * after bcrypt. If throttled, both keys are LRU-refreshed so continued
   * hammering keeps the throttle eviction-resistant.
   */
  beginAttempt(userKey: string, ipKey: string, now = Date.now()): AttemptReservation {
    const uKey = this.normalize(userKey);
    const iKey = this.normalize(ipKey);
    const userBucket = this.prune(uKey, now);
    const ipBucket = this.prune(iKey, now);
    const retry = Math.max(
      userBucket ? (this.retryAfter(userBucket, now) ?? 0) : 0,
      ipBucket ? (this.retryAfter(ipBucket, now) ?? 0) : 0,
    );
    if (retry > 0) {
      this.touch(uKey);
      this.touch(iKey);
      return { retryAfterSeconds: retry, at: now };
    }
    this.addAttempt(uKey, this.maxFailures, now);
    this.addAttempt(iKey, this.maxIpFailures, now);
    return { retryAfterSeconds: null, at: now };
  }

  /**
   * Settle a reservation from beginAttempt. Failure: the reservation
   * already counts, nothing to do. Success: clear the user bucket's
   * history up to this attempt (keeping any later in-flight
   * reservations, which may still fail) and refund just this attempt
   * from the IP aggregate, so legitimate logins don't consume the
   * spraying budget but other accounts' failures still count.
   */
  completeAttempt(userKey: string, ipKey: string, reservation: AttemptReservation, success: boolean): void {
    if (!success || reservation.retryAfterSeconds !== null) return;
    const uKey = this.normalize(userKey);
    const iKey = this.normalize(ipKey);
    const userBucket = this.buckets.get(uKey);
    if (userBucket) {
      userBucket.times = userBucket.times.filter((t) => t > reservation.at);
      if (userBucket.times.length === 0) this.buckets.delete(uKey);
      else this.touch(uKey);
    }
    const ipBucket = this.buckets.get(iKey);
    if (ipBucket) {
      const idx = ipBucket.times.indexOf(reservation.at);
      if (idx !== -1) ipBucket.times.splice(idx, 1);
      if (ipBucket.times.length === 0) this.buckets.delete(iKey);
      else this.touch(iKey);
    }
  }

  /** Seconds until the caller may retry, or null if not throttled. Refreshes LRU position. */
  retryAfterSeconds(key: string, now = Date.now()): number | null {
    const k = this.normalize(key);
    const bucket = this.prune(k, now);
    if (!bucket) return null;
    this.touch(k);
    return this.retryAfter(bucket, now);
  }

  recordFailure(key: string, now = Date.now()): void {
    this.addAttempt(this.normalize(key), this.maxFailures, now);
  }

  /** A successful login clears the failure history for that key. */
  recordSuccess(key: string): void {
    this.buckets.delete(this.normalize(key));
  }
}

/** Process-wide throttle used by the login route. */
export const loginThrottle = new LoginThrottle();
