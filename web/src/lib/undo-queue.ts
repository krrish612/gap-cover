/**
 * Holds an action for a short window so it can be undone. The key is an idempotency key: while
 * an action with that key waits, asking again does nothing. There is no server, so it lives
 * in memory for the page's life; the wallet's nonce is what protects a sent transaction.
 */
export function createUndoQueue() {
  const waiting = new Map<string, ReturnType<typeof setTimeout>>();
  return {
    /** False when the key is already waiting. */
    schedule(key: string, run: () => void, ms: number): boolean {
      if (waiting.has(key)) return false;
      waiting.set(
        key,
        setTimeout(() => {
          waiting.delete(key);
          run();
        }, ms),
      );
      return true;
    },
    /** True when something was waiting and is now stopped. */
    undo(key: string): boolean {
      const timer = waiting.get(key);
      if (timer === undefined) return false;
      clearTimeout(timer);
      waiting.delete(key);
      return true;
    },
    has: (key: string) => waiting.has(key),
  };
}
