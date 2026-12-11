// True when `value` is a number with at most two decimal places (a whole number of cents).
//
// `Math.round(x * 100) !== x * 100` looks right but is not: in binary floating point 5.1 * 100 is
// 509.99999999999994 and 0.07 * 100 is 7.000000000000001, so valid amounts such as $5.10, $19.99 or $0.29
// were rejected. A tolerance far below one cent (and far above double rounding error) fixes that.
export function isCentAmount(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return false;
  const cents = number * 100;
  return Math.abs(cents - Math.round(cents)) < 1e-7;
}
