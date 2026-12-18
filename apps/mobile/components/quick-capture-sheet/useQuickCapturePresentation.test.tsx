import React from 'react';
import * as Reanimated from 'react-native-reanimated';
import { AppState, Platform, type AppStateStatus } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useQuickCapturePresentation } from './useQuickCapturePresentation';

const listeners = new Set<(state: AppStateStatus) => void>();
const runs: { finish: (finished: boolean) => void }[] = [];
let current: ReturnType<typeof useQuickCapturePresentation>;
let tree: ReactTestRenderer;
function Harness({ visible, reduced = false, hidden }: { visible: boolean; reduced?: boolean; hidden: () => void }) {
  current = useQuickCapturePresentation(visible, reduced, hidden);
  return null;
}
beforeEach(() => {
  runs.length = 0; AppState.currentState = 'active';
  vi.spyOn(AppState, 'addEventListener').mockImplementation(((_, callback) => {
    listeners.add(callback); return { remove: () => listeners.delete(callback) };
  }) as typeof AppState.addEventListener);
  vi.spyOn(Reanimated, 'withTiming').mockImplementation((value, _options, callback) => {
    runs.push({ finish: (finished) => callback?.(finished) });
    return value;
  });
});
afterEach(() => { act(() => tree?.unmount()); expect(listeners.size).toBe(0); vi.restoreAllMocks(); });

it('holds the Android entry pose until the first frame after onShow and recovers from a missing event', () => {
  const previous = Platform.OS;
  vi.stubEnv('NODE_ENV', 'production');
  vi.useFakeTimers();
  Object.assign(Platform, { OS: 'android' });
  try {
    const hidden = vi.fn();
    act(() => { tree = create(<Harness visible hidden={hidden} />); });
    expect(current.progress.value).toBe(0);
    act(() => current.onShow());
    expect(current.progress.value).toBe(0);
    act(() => { vi.advanceTimersByTime(20); });
    expect(current.progress.value).toBe(1);
    act(() => tree.unmount());
    act(() => { tree = create(<Harness visible hidden={hidden} />); });
    act(() => { vi.advanceTimersByTime(500); });
    expect(current.progress.value).toBe(1);
  } finally {
    Object.assign(Platform, { OS: previous });
    vi.unstubAllEnvs();
    vi.useRealTimers();
  }
});

it('retains the same modal until visual exit finishes and only then clears its draft', () => {
  const hidden = vi.fn();
  act(() => { tree = create(<Harness visible hidden={hidden} />); });
  expect(current.presented).toBe(true); expect(current.samplingEnabled).toBe(true);
  act(() => tree.update(<Harness visible={false} hidden={hidden} />));
  expect(current.presented).toBe(true); expect(current.samplingEnabled).toBe(false); expect(hidden).not.toHaveBeenCalled();
  act(() => runs.at(-1)?.finish(true));
  expect(current.presented).toBe(false); expect(hidden).toHaveBeenCalledOnce();
});

it('a stopped old exit cannot hide or clear a rapidly reopened draft', () => {
  const hidden = vi.fn();
  act(() => { tree = create(<Harness visible hidden={hidden} />); });
  act(() => tree.update(<Harness visible={false} hidden={hidden} />));
  const oldExit = runs.at(-1)!;
  act(() => tree.update(<Harness visible hidden={hidden} />));
  act(() => oldExit.finish(true));
  expect(current.progress.value).toBe(1); expect(current.presented).toBe(true); expect(hidden).not.toHaveBeenCalled();
});

it('releases the native capture window once if a closing animation is interrupted', () => {
  vi.useFakeTimers();
  try {
    const hidden = vi.fn();
    act(() => { tree = create(<Harness visible hidden={hidden} />); });
    act(() => tree.update(<Harness visible={false} hidden={hidden} />));
    const interrupted = runs.at(-1)!;
    act(() => interrupted.finish(false));
    expect(current.presented).toBe(true);
    act(() => { vi.advanceTimersByTime(325); });
    expect(current.presented).toBe(false);
    act(() => interrupted.finish(true));
    expect(hidden).toHaveBeenCalledOnce();
  } finally {
    vi.useRealTimers();
  }
});

it('reduced motion and background settle presentation without pending cleanup callbacks', () => {
  const hidden = vi.fn();
  act(() => { tree = create(<Harness visible reduced hidden={hidden} />); });
  expect(runs).toHaveLength(0);
  act(() => tree.update(<Harness visible={false} reduced hidden={hidden} />));
  expect(current.presented).toBe(false); expect(hidden).toHaveBeenCalledOnce();
  act(() => tree.update(<Harness visible hidden={hidden} />));
  act(() => listeners.forEach((listener) => listener('background')));
  expect(current.samplingEnabled).toBe(false);
  act(() => tree.update(<Harness visible={false} hidden={hidden} />));
  expect(current.presented).toBe(false); expect(hidden).toHaveBeenCalledTimes(2);
});
