import { test } from 'node:test';
import assert from 'node:assert/strict';
import { finiteNumber, isAcceptablePassword } from '../src/lib/validate';
import { LoginThrottle, loginThrottleKeys } from '../src/lib/login-throttle';

test('finiteNumber accepts numbers and numeric strings within bounds', () => {
  assert.equal(finiteNumber(12.5, { min: 0 }), 12.5);
  assert.equal(finiteNumber('12.5', { minExclusive: 0 }), 12.5);
  assert.equal(finiteNumber(0, { min: 0 }), 0);
  assert.equal(finiteNumber(100, { min: 0, max: 100 }), 100);
});

test('finiteNumber rejects negative, NaN, Infinity and non-numeric input', () => {
  for (const bad of [-1, NaN, Infinity, -Infinity, 'abc', '', '  ', true, false, null, undefined, {}, []]) {
    assert.equal(finiteNumber(bad, { min: 0 }), null, String(bad));
  }
  assert.equal(finiteNumber(0, { minExclusive: 0 }), null);
  assert.equal(finiteNumber(100.01, { max: 100 }), null);
  assert.equal(finiteNumber(2.5, { integer: true }), null);
  assert.equal(finiteNumber(-3, { integer: true }), -3); // sortOrder may be negative
});

test('password policy: 8..72 characters', () => {
  assert.equal(isAcceptablePassword('short'), false);
  assert.equal(isAcceptablePassword('password'), true);
  assert.equal(isAcceptablePassword('x'.repeat(73)), false);
  assert.equal(isAcceptablePassword(12345678), false);
  assert.equal(isAcceptablePassword(undefined), false);
});

test('login throttle blocks after max failures within the window', () => {
  const t = new LoginThrottle(3, 60_000);
  const now = 1_000_000;
  assert.equal(t.retryAfterSeconds('ip|alice', now), null);
  t.recordFailure('ip|alice', now);
  t.recordFailure('ip|alice', now + 1000);
  assert.equal(t.retryAfterSeconds('ip|alice', now + 2000), null);
  t.recordFailure('ip|alice', now + 2000);
  const retry = t.retryAfterSeconds('ip|alice', now + 2000);
  assert.ok(retry !== null && retry > 0 && retry <= 60);
  // A different key (other IP or other account) is unaffected.
  assert.equal(t.retryAfterSeconds('other-ip|alice', now + 2000), null);
  assert.equal(t.retryAfterSeconds('ip|bob', now + 2000), null);
  // Window expiry frees the key.
  assert.equal(t.retryAfterSeconds('ip|alice', now + 61_000), null);
});

test('login throttle: success clears failures', () => {
  const t = new LoginThrottle(2, 60_000);
  const now = 5_000_000;
  t.recordFailure('k', now);
  t.recordSuccess('k');
  t.recordFailure('k', now + 1);
  assert.equal(t.retryAfterSeconds('k', now + 2), null);
});

test('password policy: cap is 72 UTF-8 bytes, not characters (bcrypt truncation)', () => {
  // 'é' is 2 bytes in UTF-8: 36 chars = 72 bytes OK, 37 chars = 74 bytes rejected,
  // even though both are far under a 72-character cap.
  assert.equal(isAcceptablePassword('é'.repeat(36)), true);
  assert.equal(isAcceptablePassword('é'.repeat(37)), false);
  assert.equal(isAcceptablePassword('x'.repeat(72)), true);
  // Mixed: 70 ASCII + one 2-byte char = 72 bytes OK; + another byte over.
  assert.equal(isAcceptablePassword('x'.repeat(70) + 'é'), true);
  assert.equal(isAcceptablePassword('x'.repeat(71) + 'é'), false);
});

test('login throttle: parallel burst is bound by synchronous reservation', () => {
  const t = new LoginThrottle(3, 60_000, 10_000, 100);
  const now = 10_000_000;
  const { userKey, ipKey } = loginThrottleKeys('1.2.3.4', 'alice');
  // Simulate N concurrent requests: all call beginAttempt before any
  // completes (the old check-then-record-after-bcrypt flow let all N pass).
  const results = Array.from({ length: 10 }, () => t.beginAttempt(userKey, ipKey, now));
  assert.equal(results.filter((r) => r.retryAfterSeconds === null).length, 3);
  assert.equal(results.filter((r) => r.retryAfterSeconds !== null).length, 7);
  // Settling the reserved attempts as failures keeps the key throttled.
  for (const r of results) t.completeAttempt(userKey, ipKey, r, false);
  assert.ok(t.beginAttempt(userKey, ipKey, now + 1).retryAfterSeconds !== null);
});

test('login throttle: per-IP aggregate caps password spraying across usernames', () => {
  const t = new LoginThrottle(10, 60_000, 10_000, 5); // user cap 10, IP aggregate 5
  const now = 20_000_000;
  for (let i = 0; i < 5; i++) {
    const { userKey, ipKey } = loginThrottleKeys('5.6.7.8', `victim${i}`);
    const r = t.beginAttempt(userKey, ipKey, now + i);
    assert.equal(r.retryAfterSeconds, null);
    t.completeAttempt(userKey, ipKey, r, false);
  }
  // A fresh username from the same IP is now throttled by the aggregate...
  const sprayed = loginThrottleKeys('5.6.7.8', 'victim99');
  assert.ok(t.beginAttempt(sprayed.userKey, sprayed.ipKey, now + 10).retryAfterSeconds !== null);
  // ...while the same username from another IP is unaffected.
  const other = loginThrottleKeys('9.9.9.9', 'victim99');
  assert.equal(t.beginAttempt(other.userKey, other.ipKey, now + 10).retryAfterSeconds, null);
});

test('login throttle: success refunds the IP aggregate and clears user failures', () => {
  const t = new LoginThrottle(2, 60_000, 10_000, 2);
  const now = 30_000_000;
  const a = loginThrottleKeys('1.1.1.1', 'alice');
  const fail = t.beginAttempt(a.userKey, a.ipKey, now);
  t.completeAttempt(a.userKey, a.ipKey, fail, false);
  // One failure counted in both buckets. A success now clears alice and
  // refunds its own aggregate slot, leaving only the earlier failure.
  const okTry = t.beginAttempt(a.userKey, a.ipKey, now + 1);
  assert.equal(okTry.retryAfterSeconds, null);
  t.completeAttempt(a.userKey, a.ipKey, okTry, true);
  const b = loginThrottleKeys('1.1.1.1', 'bob');
  const bobTry = t.beginAttempt(b.userKey, b.ipKey, now + 2);
  assert.equal(bobTry.retryAfterSeconds, null); // aggregate back under cap
  t.completeAttempt(b.userKey, b.ipKey, bobTry, false);
  // Aggregate now holds alice's failure + bob's failure = cap reached.
  const c = loginThrottleKeys('1.1.1.1', 'carol');
  assert.ok(t.beginAttempt(c.userKey, c.ipKey, now + 3).retryAfterSeconds !== null);
});

test('login throttle: key-spraying cannot evict an active throttle', () => {
  const t = new LoginThrottle(2, 60_000, 10, 10_000); // tiny 10-key map
  const now = 40_000_000;
  const victim = loginThrottleKeys('2.2.2.2', 'alice');
  for (let i = 0; i < 2; i++) {
    const r = t.beginAttempt(victim.userKey, victim.ipKey, now + i);
    t.completeAttempt(victim.userKey, victim.ipKey, r, false);
  }
  assert.ok(t.beginAttempt(victim.userKey, victim.ipKey, now + 5).retryAfterSeconds !== null);
  // Spray far more fresh keys than the map holds; throttled attempts in
  // between refresh the victim key, and eviction skips throttled keys.
  for (let i = 0; i < 100; i++) {
    const k = loginThrottleKeys('3.3.3.3', `spray${i}`);
    t.beginAttempt(k.userKey, k.ipKey, now + 10 + i);
    if (i % 10 === 0) t.beginAttempt(victim.userKey, victim.ipKey, now + 10 + i);
  }
  assert.ok(t.beginAttempt(victim.userKey, victim.ipKey, now + 200).retryAfterSeconds !== null);
});

test('login throttle keys are fixed-size regardless of input length', () => {
  const { userKey, ipKey } = loginThrottleKeys('x'.repeat(100_000), 'y'.repeat(100_000));
  assert.ok(userKey.length <= 40);
  assert.ok(ipKey.length <= 40);
  // Case-insensitive username, distinct users/IPs get distinct keys.
  assert.equal(loginThrottleKeys('1.2.3.4', 'Alice').userKey, loginThrottleKeys('1.2.3.4', 'alice').userKey);
  assert.notEqual(loginThrottleKeys('1.2.3.4', 'alice').userKey, loginThrottleKeys('1.2.3.4', 'bob').userKey);
  assert.notEqual(loginThrottleKeys('1.2.3.4', 'alice').ipKey, loginThrottleKeys('5.6.7.8', 'alice').ipKey);
});
