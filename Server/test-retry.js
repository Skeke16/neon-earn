import assert from 'node:assert/strict';
import { retryWithBackoff } from './retry.js';

const delays = [];
const sleep = async (ms) => { delays.push(ms); };

// Succeeds on the first try: no retries, no sleeping.
let calls = 0;
assert.equal(await retryWithBackoff(async () => { calls += 1; return 'ok'; }, { sleep }), 'ok');
assert.equal(calls, 1);
assert.deepEqual(delays, []);

// Fails twice, then succeeds: exponential delays are reported and used.
calls = 0;
const retried = [];
const value = await retryWithBackoff(async (attempt) => {
  calls += 1;
  if (attempt < 3) throw new Error('transient ' + attempt);
  return 'recovered';
}, { sleep, baseDelayMs: 1000, onRetry: (error, attempt, delayMs) => retried.push([error.message, attempt, delayMs]) });
assert.equal(value, 'recovered');
assert.equal(calls, 3);
assert.deepEqual(retried, [['transient 1', 1, 1000], ['transient 2', 2, 2000]]);
assert.deepEqual(delays, [1000, 2000]);

// Always fails: gives up after the configured attempts and rethrows the last error.
delays.length = 0;
calls = 0;
await assert.rejects(
  retryWithBackoff(async () => { calls += 1; throw new Error('down ' + calls); }, { sleep, attempts: 4, baseDelayMs: 1000, maxDelayMs: 3000 }),
  /down 4/
);
assert.equal(calls, 4);
assert.deepEqual(delays, [1000, 2000, 3000]); // delay is capped by maxDelayMs

// Invalid configuration is rejected instead of silently never running the operation.
await assert.rejects(retryWithBackoff(async () => 'never', { attempts: 0 }), RangeError);

// Respect a short Telegram cooldown; never retry early or busy-loop on a long one.
delays.length = 0;
calls = 0;
assert.equal(await retryWithBackoff(async () => {
  calls += 1;
  if (calls === 1) throw Object.assign(new Error('flood limit'), {
    error_code: 429, parameters: { retry_after: 12 }
  });
  return 'ok';
}, { sleep, baseDelayMs: 1000 }), 'ok');
assert.equal(calls, 2);
assert.deepEqual(delays, [12000]);

for (const parameters of [{ retry_after: 34926 }, {}, { retry_after: 0 }]) {
  delays.length = 0;
  calls = 0;
  const limit = Object.assign(new Error('flood limit'), { error_code: 429, parameters });
  await assert.rejects(retryWithBackoff(async () => {
    calls += 1;
    throw limit;
  }, { sleep }), error => error === limit);
  assert.equal(calls, 1);
  assert.deepEqual(delays, []);
}
console.log('Retry helper tests passed.');
