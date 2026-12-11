import assert from 'node:assert/strict';
import { isCentAmount } from './amounts.js';

// Amounts that the old `Math.round(x*100) !== x*100` check wrongly rejected.
for (const value of [5.1, 5.02, 8.2, 19.99, 20.1, 0.07, 0.14, 0.28, 0.29, 0.57, 1.15, 4.35]) {
  assert.equal(isCentAmount(value), true, value + ' is a valid amount of cents');
}
// Ordinary amounts keep working, including strings that came from JSON bodies.
for (const value of [1, 5, 0.01, 10000, 100000, '12.34', 0.1 + 0.2]) {
  assert.equal(isCentAmount(value), true, String(value) + ' is a valid amount of cents');
}
// Every amount from $0.01 to $10,000.00 must be accepted.
for (let cents = 1; cents <= 1_000_000; cents += 1) {
  assert.equal(isCentAmount(cents / 100), true, (cents / 100) + ' must be accepted');
}
// More than two decimals, and non-numbers, are still rejected.
for (const value of [5.001, 0.005, 1.234, 19.999, 0.0001, NaN, Infinity, -Infinity, 'abc', undefined]) {
  assert.equal(isCentAmount(value), false, String(value) + ' is not a valid amount of cents');
}

console.log('Cent amount validation tests passed.');
