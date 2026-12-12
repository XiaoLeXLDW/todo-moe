import { afterEach, describe, expect, it, vi } from 'vitest';
import { captureWithMotion, consumeTaskEntry, hasTaskEntry, markTaskEntry } from './motion';

afterEach(() => vi.useRealTimers());
describe('local entry motion', () => {
  it('starts the original write synchronously and marks only the new rows, once', () => {
    const tasks = [{ id: 'old' }];
    const result = Promise.resolve({ success: true });
    const write = vi.fn(() => { tasks.push({ id: 'new' }); return result; });
    expect(captureWithMotion(false, () => tasks, write)).toBe(result);
    expect(write).toHaveBeenCalledOnce();
    expect(hasTaskEntry('old')).toBe(false);
    expect(hasTaskEntry('new')).toBe(true);
    consumeTaskEntry('new');
    expect(hasTaskEntry('new')).toBe(false);
  });

  it('skips rejected, reduced and unrelated writes and expires after navigation', () => {
    vi.useFakeTimers();
    const tasks: { id: string }[] = [];
    captureWithMotion(true, () => tasks, () => tasks.push({ id: 'simple' }));
    captureWithMotion(false, () => tasks, () => false);
    tasks.push({ id: 'sync' });
    expect(tasks.some(task => hasTaskEntry(task.id))).toBe(false);
    markTaskEntry('moved');
    expect(hasTaskEntry('moved')).toBe(true);
    vi.advanceTimersByTime(1700);
    expect(hasTaskEntry('moved')).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });
});
