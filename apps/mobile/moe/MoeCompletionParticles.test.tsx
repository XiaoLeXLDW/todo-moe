import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, expect, it, vi } from 'vitest';
import { View } from 'react-native';
import { useAnimatedRef, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { MoeCompletionParticles, MoeParticleCanvas, MoeParticleWindow } from './MoeCompletionParticles';
import type { FeedbackLayoutGate } from './MoeCompletionFeedbackState';

const native = vi.hoisted(() => ({
  read: () => ({ bursts: [] as number[] }),
  listeners: new Set<(state: string) => void>(),
}));
vi.mock('react-native', async original => ({
  ...await original() as object, Platform: { OS: 'android' },
  AppState: { currentState: 'active', addEventListener: (_: string, listener: (state: string) => void) => {
    native.listeners.add(listener); return { remove: () => native.listeners.delete(listener) };
  } },
}));
vi.mock('expo-modules-core', () => ({
  requireOptionalNativeModule: () => ({}), requireNativeViewManager: () => 'ParticleSurface',
}));
vi.mock('react-native-reanimated', async original => ({
  ...await original() as object,
  useAnimatedProps: (read: typeof native.read) => { native.read = read; return read(); },
  measure: vi.fn().mockReturnValueOnce({ pageX: 10, pageY: 38 })
    .mockReturnValueOnce({ pageX: 209, pageY: 437, width: 2, height: 2 }),
}));

let tree: ReactTestRenderer;
let gate: SharedValue<FeedbackLayoutGate>;
function Window({ ids, reduced = false, list = false, scope = 'inbox' }: {
  ids: number[]; reduced?: boolean; list?: boolean; scope?: string;
}) {
  const hostRef = useAnimatedRef<View>();
  gate = useSharedValue<FeedbackLayoutGate>({ epoch: 0, pending: false, until: 0, canceledOperationIds: [] });
  return <MoeParticleWindow active scopeKey={scope} layoutGate={gate} hostRef={hostRef}>
    <View pointerEvents="none">
      {ids.map(id => <MoeCompletionParticles key={id} operationId={id} seed={id} color="#166D42" originX={24}
        originY={80 * id} profile="maximal" reduced={reduced} />)}
      {list && <MoeCompletionParticles operationId={5} seed={5} color="#166D42" durationMs={2100} variant="list" profile="maximal" />}
      <MoeParticleCanvas active />
    </View>
  </MoeParticleWindow>;
}
afterEach(() => {
  act(() => tree.unmount());
  expect(native.listeners.size).toBe(0);
});

it('keeps a single mounted surface for five checks and a measured list reward, hiding only the undone operation', () => {
  act(() => { tree = create(<Window ids={[]} />); });
  const surface = tree.root.findByType('ParticleSurface' as never);
  expect(surface.props.pointerEvents).toBe('none');
  act(() => tree.update(<Window ids={[1, 2, 3, 4, 5]} list />));
  expect(tree.root.findByType('ParticleSurface' as never)).toBe(surface);
  expect(native.read().bursts).toHaveLength(5 * 8);
  const anchor = tree.root.findAll(node => typeof node.type === 'string' && !!node.props.onLayout)[0];
  act(() => anchor.props.onLayout());
  expect(native.read().bursts.slice(40, 46)).toEqual([6, 200, 400, 2100, 1, 1]);
  gate.value = { ...gate.value, canceledOperationIds: [5] };
  expect(native.read().bursts).toHaveLength(4 * 8);
  act(() => tree.update(<Window ids={[1, 2, 3, 4]} />));
  gate.value = { ...gate.value, canceledOperationIds: [] };
  expect(native.read().bursts).toHaveLength(4 * 8);
  act(() => tree.update(<Window ids={[1, 2, 3, 4]} reduced />));
  expect(native.read().bursts).toEqual([]);
});

it('stops issuing commands when a window changes scope or enters the background', () => {
  act(() => { tree = create(<Window ids={[1]} />); });
  act(() => tree.update(<Window ids={[1]} scope="today" />));
  expect(native.read().bursts).toEqual([]);
  act(() => tree.update(<Window ids={[2]} scope="today" />));
  expect(native.read().bursts).toHaveLength(8);
  act(() => native.listeners.forEach(listener => listener('background')));
  expect(native.read().bursts).toEqual([]);
});
