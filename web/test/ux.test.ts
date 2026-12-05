import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { filterCommands, type Command } from '@/lib/commands';
import { createUndoQueue } from '@/lib/undo-queue';

const commands: Command[] = [
  { id: 'home', label: 'Markets', hint: 'G then M', href: '/markets' },
  { id: 'protect', label: 'Protect my loan', hint: 'G then P', href: '/protect' },
  { id: 'settled', label: 'Settled weekends', hint: 'G then S', href: '/settled' },
  { id: 'm7', label: 'NVDA: Opens 5% or more lower', href: '/market/7' },
];

describe('filterCommands', () => {
  it('keeps every command for an empty query', () => {
    expect(filterCommands(commands, '  ')).toHaveLength(4);
  });

  it('matches every word, in any order, ignoring case', () => {
    expect(filterCommands(commands, 'LOWER nvda').map((c) => c.id)).toEqual(['m7']);
  });

  it('puts a label that starts with the query first', () => {
    expect(filterCommands(commands, 'se').map((c) => c.id)).toEqual(['settled']);
    expect(filterCommands(commands, 'o')[0]?.id).toBe('protect');
  });

  it('returns nothing when a word matches no label', () => {
    expect(filterCommands(commands, 'nvda zzz')).toEqual([]);
  });
});

describe('createUndoQueue', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('runs the action once after the delay', () => {
    const queue = createUndoQueue();
    const run = vi.fn();
    expect(queue.schedule('cancel:1', run, 5000)).toBe(true);
    vi.advanceTimersByTime(4999);
    expect(run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(run).toHaveBeenCalledTimes(1);
    expect(queue.has('cancel:1')).toBe(false);
  });

  it('ignores a second request with the same key while one waits (idempotency key)', () => {
    const queue = createUndoQueue();
    const run = vi.fn();
    expect(queue.schedule('cancel:1', run, 5000)).toBe(true);
    expect(queue.schedule('cancel:1', run, 5000)).toBe(false);
    vi.advanceTimersByTime(5000);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('undo stops the action and frees the key', () => {
    const queue = createUndoQueue();
    const run = vi.fn();
    queue.schedule('cancel:1', run, 5000);
    expect(queue.undo('cancel:1')).toBe(true);
    vi.advanceTimersByTime(10_000);
    expect(run).not.toHaveBeenCalled();
    expect(queue.schedule('cancel:1', run, 5000)).toBe(true);
  });

  it('undo after the action ran does nothing', () => {
    const queue = createUndoQueue();
    queue.schedule('cancel:1', vi.fn(), 100);
    vi.advanceTimersByTime(100);
    expect(queue.undo('cancel:1')).toBe(false);
  });

  it('keeps different keys apart', () => {
    const queue = createUndoQueue();
    const a = vi.fn();
    const b = vi.fn();
    queue.schedule('cancel:1', a, 100);
    queue.schedule('cancel:2', b, 100);
    queue.undo('cancel:1');
    vi.advanceTimersByTime(100);
    expect(a).not.toHaveBeenCalled();
    expect(b).toHaveBeenCalledTimes(1);
  });
});
