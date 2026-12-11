import { test } from 'node:test';
import assert from 'node:assert/strict';
import { finiteNumber, isAcceptablePassword } from '../src/lib/validate';
import { LoginThrottle } from '../src/lib/login-throttle';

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
