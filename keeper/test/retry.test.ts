import { describe, expect, it } from 'vitest';
import { withRetry, type RetryOptions } from '../src/retry.ts';

function options(delays: number[], isRetryable: (error: unknown) => boolean = () => true): RetryOptions {
  return {
    attempts: 4,
    baseDelayMs: 500,
    isRetryable,
    sleep: (ms) => {
      delays.push(ms);
      return Promise.resolve();
    },
  };
}

function failing(times: number): { task: () => Promise<string>; calls: () => number } {
  let calls = 0;
  return {
    task: () => {
      calls += 1;
      return calls <= times ? Promise.reject(new Error(`failure ${calls}`)) : Promise.resolve('ok');
    },
    calls: () => calls,
  };
}

describe('withRetry', () => {
  it('returns at once when the task succeeds', async () => {
    const delays: number[] = [];
    await expect(withRetry(failing(0).task, options(delays))).resolves.toBe('ok');
    expect(delays).toEqual([]);
  });

  it('retries with doubling delays', async () => {
    const delays: number[] = [];
    await expect(withRetry(failing(3).task, options(delays))).resolves.toBe('ok');
    expect(delays).toEqual([500, 1000, 2000]);
  });

  it('gives up after the allowed attempts and throws the last error', async () => {
    const delays: number[] = [];
    const subject = failing(99);
    await expect(withRetry(subject.task, options(delays))).rejects.toThrow('failure 4');
    expect(subject.calls()).toBe(4);
    expect(delays).toEqual([500, 1000, 2000]);
  });

  it('does not retry an error that will not go away', async () => {
    const delays: number[] = [];
    const subject = failing(99);
    await expect(withRetry(subject.task, options(delays, () => false))).rejects.toThrow('failure 1');
    expect(subject.calls()).toBe(1);
    expect(delays).toEqual([]);
  });
});
