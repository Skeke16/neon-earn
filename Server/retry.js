// Retries an async operation with exponential backoff.
// Used for Telegram startup calls: on Render's free plan the very first outbound
// requests after a cold start sometimes fail with a transient network error.
const defaultSleep = (ms) => new Promise((resolve) => {
  const timer = setTimeout(resolve, ms);
  timer.unref?.();
});

export async function retryWithBackoff(operation, options = {}) {
  const {
    attempts = 6,
    baseDelayMs = 3000,
    maxDelayMs = 30000,
    onRetry = () => {},
    sleep = defaultSleep
  } = options;
  if (!Number.isInteger(attempts) || attempts < 1) throw new RangeError('attempts must be a positive integer');
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await operation(attempt);
    } catch (error) {
      lastError = error;
      if (attempt === attempts) break;
      let delayMs = Math.min(maxDelayMs, baseDelayMs * (2 ** (attempt - 1)));
      // Telegram explicitly tells us how long to wait after a flood limit.
      // Do not send more requests when its cooldown exceeds this task's retry budget.
      if (Number(error?.error_code) === 429) {
        const seconds = Number(error?.parameters?.retry_after);
        if (!Number.isFinite(seconds) || seconds <= 0 || seconds * 1000 > maxDelayMs) break;
        delayMs = Math.max(delayMs, Math.ceil(seconds * 1000));
      }
      onRetry(error, attempt, delayMs);
      await sleep(delayMs);
    }
  }
  throw lastError;
}
