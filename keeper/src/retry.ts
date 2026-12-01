export interface RetryOptions {
  /** Total tries, including the first. */
  attempts: number;
  baseDelayMs: number;
  sleep: (ms: number) => Promise<void>;
  isRetryable: (error: unknown) => boolean;
}

/** Runs `task`, waiting twice as long before each retry. For reads only: never resend a transaction. */
export async function withRetry<T>(task: () => Promise<T>, options: RetryOptions): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await task();
    } catch (error) {
      if (attempt >= options.attempts || !options.isRetryable(error)) throw error;
      await options.sleep(options.baseDelayMs * 2 ** (attempt - 1));
    }
  }
}
