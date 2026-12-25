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


// All callers validate amounts first. The maximum campaign is 10^10 cents.
// Apply half-up rounding once, in cents, including exact half-cent ties.
export function percentFee(amount, rate) {
  return Math.floor((Math.round(Number(amount) * 100) * rate + 50) / 100) / 100;
}

// A closed campaign releases a cumulative share of the original charge.
// Pay only the delta since the preceding release so the last slot absorbs
// any remainder. Even 100000 slots * 11500000000 cents fits a safe integer.
export function campaignRefund(campaign, pending, newlyReleased = null) {
  const quantity = Number(campaign.quantity);
  const paid = Number(campaign.paid_count);
  const free = quantity - paid - Number(pending);
  const previous = newlyReleased === null ? 0 : free - newlyReleased;
  const cents = Math.round((Number(campaign.charged_total) || Number(campaign.total_budget)) * 100);
  if (![quantity, paid, Number(pending), previous, cents, cents * quantity].every(Number.isSafeInteger)
      || quantity < 1 || paid < 0 || pending < 0 || previous < 0 || previous > free || cents < 1) {
    throw new Error('Невозможно рассчитать возврат. Проверь данные кампании.');
  }
  const share = count => Math.floor((cents * count + Math.floor(quantity / 2)) / quantity);
  return (share(free) - share(previous)) / 100;
}
