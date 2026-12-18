import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, expect, it, vi } from 'vitest';
import { View } from 'react-native';
import { measure, useAnimatedRef, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { MoeCompletionParticles, MoeParticleCanvas, MoeParticleWindow, useMoeParticleRegistry } from './MoeCompletionParticles';
import type { FeedbackLayoutGate } from './MoeCompletionFeedbackState';
import { MoeCelebration } from './MoeCelebration';
import { MoeCelebrationLayerHost } from './MoeCelebrationLayer';
import { MoeCelebrationVisual } from './MoeCelebrationVisual';
import { MoeMotionPreview } from './MoeMotionPreview';
import { MoeChecklistItem } from './MoeChecklistItem';
import { cancelMoeCompletion, publishListCompleted } from './completion';
import type { ThemeColors } from '../hooks/use-theme-colors';

const native = vi.hoisted(() => ({
  read: () => ({ bursts: [] as number[] }),
  listeners: new Set<(state: string) => void>(),
  onLeave: new Set<() => void>(),
}));
const colors = { text: '#111', secondaryText: '#555', success: '#187', tint: '#178', cardBg: '#fff', border: '#ccc' } as ThemeColors;
vi.mock('@react-navigation/native', () => ({ useIsFocused: () => true }));
vi.mock('@react-navigation/core', async () => ({
  NavigationContext: (await import('react')).createContext({
    addListener: (event: string, listener: () => void) => {
      if (event === 'blur') native.onLeave.add(listener);
      return () => native.onLeave.delete(listener);
    },
  }),
}));
vi.mock('./preferences', () => ({ useMoePreferences: () => ({ motion: 'maximal', celebration: true }) }));
vi.mock('./haptics', () => ({ moeHaptic: vi.fn() }));
vi.mock('../contexts/language-context', () => ({ useLanguage: () => ({ language: 'zh' }) }));
vi.mock('../hooks/use-reduced-motion', () => ({ useReducedMotion: () => false }));
vi.mock('../hooks/use-theme-colors', () => ({ useThemeColors: () => colors }));
vi.mock('../hooks/use-theme-tokens', () => ({ useThemeTokens: () => ({ isMaterial: false, isDark: false, state: {} }) }));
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
  useAnimatedProps: (read: typeof native.read) => {
    const props = read();
    if ('bursts' in props) native.read = read;
    return props;
  },
  measure: vi.fn().mockReturnValueOnce({ pageX: 10, pageY: 38 })
    .mockReturnValueOnce({ pageX: 209, pageY: 437, width: 2, height: 2 }),
}));

let tree: ReactTestRenderer;
let gate: SharedValue<FeedbackLayoutGate>;
let registry: ReturnType<typeof useMoeParticleRegistry>;
function Observe() { registry = useMoeParticleRegistry(); return null; }
function Window({ ids, reduced = false, anchor = false, scope = 'inbox', children }: {
  ids: number[]; reduced?: boolean; anchor?: boolean; scope?: string; children?: React.ReactNode;
}) {
  const hostRef = useAnimatedRef<View>();
  gate = useSharedValue<FeedbackLayoutGate>({ epoch: 0, pending: false, until: 0, canceledOperationIds: [] });
  return <MoeParticleWindow active={!reduced} scopeKey={scope} layoutGate={gate} hostRef={hostRef}>
    <View pointerEvents="none">
      <Observe />
      {children}
      {ids.map(id => <MoeCompletionParticles key={id} operationId={id} seed={id} color="#166D42" originX={24}
        originY={80 * id} profile="maximal" reduced={reduced} />)}
      {anchor && <MoeCompletionParticles operationId={5} seed={5} color="#166D42" durationMs={680} variant="checklist" profile="maximal" />}
      <MoeParticleCanvas active />
    </View>
  </MoeParticleWindow>;
}
afterEach(() => {
  act(() => tree.unmount());
  vi.useRealTimers();
  vi.restoreAllMocks();
  expect(native.listeners.size).toBe(0);
  expect(native.onLeave.size).toBe(0);
});

it('clears a retained route on navigation blur even before its frozen pathname updates', () => {
  act(() => { tree = create(<Window ids={[1, 2]} />); });
  expect(native.read().bursts).toHaveLength(16);
  act(() => native.onLeave.forEach(listener => listener()));
  expect(native.read().bursts).toEqual([]);
});

it('keeps a single mounted surface for five checks and an anchored checklist burst, hiding only the undone operation', () => {
  act(() => { tree = create(<Window ids={[]} />); });
  const surface = tree.root.findByType('ParticleSurface' as never);
  expect(surface.props.pointerEvents).toBe('none');
  act(() => tree.update(<Window ids={[1, 2, 3, 4, 5]} anchor />));
  expect(tree.root.findByType('ParticleSurface' as never)).toBe(surface);
  expect(native.read().bursts).toHaveLength(5 * 8);
  const anchor = tree.root.findAll(node => typeof node.type === 'string' && !!node.props.onLayout)[0];
  act(() => anchor.props.onLayout());
  expect(native.read().bursts.slice(40, 46)).toEqual([6, 200, 400, 680, 2, 1]);
  gate.value = { ...gate.value, canceledOperationIds: [5] };
  expect(native.read().bursts).toHaveLength(4 * 8);
  registry?.cancelOperation(5);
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

it('retries the first null layout, bounds retries and cancels them on unmount', () => {
  vi.useFakeTimers();
  vi.stubGlobal('requestAnimationFrame', (cb: () => void) => setTimeout(cb, 8));
  vi.stubGlobal('cancelAnimationFrame', clearTimeout);
  try {
    const rect = { x: 0, y: 0, pageX: 10, pageY: 10, width: 400, height: 800 };
    vi.mocked(measure).mockReset().mockReturnValueOnce(null).mockReturnValueOnce(null)
      .mockReturnValueOnce(rect).mockReturnValueOnce({ ...rect, pageX: 31, pageY: 34, width: 2, height: 2 });
    const render = (id: number) => <Window ids={[]} anchor={!!id} />;
    act(() => { tree = create(render(1)); });
    const layout = () => tree.root.findAll(node => typeof node.type === 'string' && !!node.props.onLayout)[0].props.onLayout();
    act(layout);
    act(() => { vi.advanceTimersByTime(40); });
    expect(native.read().bursts.slice(1, 3)).toEqual([22, 25]);
    act(layout);
    expect(native.read().bursts).toHaveLength(8);
    act(() => tree.update(render(0)));
    vi.mocked(measure).mockReset().mockReturnValue(null);
    act(() => tree.update(render(1)));
    act(layout);
    act(() => { vi.advanceTimersByTime(100); });
    expect(vi.mocked(measure).mock.calls.length).toBeLessThanOrEqual(10);
    act(() => tree.update(render(0)));
    act(() => tree.update(render(1)));
    act(layout);
    const calls = vi.mocked(measure).mock.calls.length;
    act(() => tree.update(render(0)));
    act(() => { vi.advanceTimersByTime(100); });
    expect(measure).toHaveBeenCalledTimes(calls);
  } finally {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});

it('measures every seed afresh even if Fabric coalesces same-size layout events', () => {
  vi.useFakeTimers();
  vi.stubGlobal('requestAnimationFrame', (cb: () => void) => setTimeout(cb, 8));
  vi.stubGlobal('cancelAnimationFrame', clearTimeout);
  try {
    const rect = { x: 0, y: 0, pageX: 0, pageY: 0, width: 400, height: 800 };
    vi.mocked(measure).mockReset();
    const render = (seed: number) => <Window ids={[]}><MoeCompletionParticles seed={seed} color="#166D42" /></Window>;
    act(() => { tree = create(render(1)); });
    const launch = vi.spyOn(registry!, 'launch');
    for (let seed = 1; seed <= 20; seed++) {
      vi.mocked(measure).mockReturnValueOnce(rect).mockReturnValueOnce(null)
        .mockReturnValueOnce(rect).mockReturnValueOnce({ ...rect, pageX: seed, pageY: 50, width: 2, height: 2 });
      act(() => tree.update(render(seed)));
      act(() => { vi.advanceTimersByTime(24); });
      expect(launch).toHaveBeenCalledTimes(seed);
      expect(launch.mock.lastCall?.[0]).toMatchObject({ x: seed + 1, y: 51 });
    }
  } finally {
    act(() => tree.unmount());
    vi.unstubAllGlobals();
  }
});

it('retains the previous six waves across twenty replacements until the window clears', () => {
  for (let id = 1; id <= 20; id++) {
    act(() => { if (id === 1) tree = create(<Window ids={[id]} />); else tree.update(<Window ids={[id]} />); });
    const tokens = native.read().bursts.filter((_, n) => n % 8 === 0);
    expect(tokens).toEqual(Array.from({ length: Math.min(id, 6) }, (_, n) => Math.max(1, id - 5) + n));
  }
});

it('launches all twenty list events even if React batches the portal, with precise Undo after replacement', () => {
  vi.useFakeTimers();
  act(() => { tree = create(<Window ids={[]}><MoeCelebrationLayerHost>
    <MoeCelebration /><MoeCelebration active projectId="p" />
  </MoeCelebrationLayerHost></Window>); });
  const launch = vi.spyOn(registry!, 'launch');
  act(() => {
    for (let id = 1; id <= 20; id++) publishListCompleted({ operationId: id, projectId: 'p', title: String(id) });
  });
  expect(launch.mock.calls.map(([request]) => request.operationId)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  expect(tree.root.findByType(MoeCelebrationVisual).props.seed).toBe(20);
  expect(native.read().bursts.slice(-8, -2)).toEqual([20, .5, .5, 2100, 1, 1]);
  act(() => cancelMoeCompletion('earlier', 17));
  expect(native.read().bursts.filter((_, i) => i % 8 === 0)).toEqual([15, 16, 18, 19, 20]);
  expect(tree.root.findByType(MoeCelebrationVisual).props.seed).toBe(20);
  act(() => cancelMoeCompletion('latest', 20));
  expect(tree.root.findAllByType(MoeCelebrationVisual)).toHaveLength(0);
  expect(native.read().bursts).toHaveLength(32);
  act(() => { vi.advanceTimersByTime(2300); });
  expect(native.read().bursts).toEqual([]);
});

it('fires a centered burst per demo press and resets only demo flights', () => {
  vi.useFakeTimers();
  act(() => { tree = create(<Window ids={[]}><MoeCelebrationLayerHost><MoeMotionPreview /></MoeCelebrationLayerHost></Window>); });
  const launch = vi.spyOn(registry!, 'launch');
  const buttons = tree.root.findAll(n => String(n.type) === 'Pressable' && n.props.accessibilityRole === 'button');
  for (let n = 1; n <= 10; n++) {
    act(() => buttons[0].props.onPress());
    expect(launch).toHaveBeenCalledTimes(n);
    expect(native.read().bursts.slice(-8, -2)).toEqual([n, .5, .5, 2100, 1, 1]);
    expect(tree.root.findByType(MoeCelebrationVisual).props.seed).toBe(n);
  }
  registry!.launch({ x: 60, y: 32, variant: 'task', operationId: 123, color: '#173', secondaryColor: '#247',
    profile: 'lively', durationMs: 680 });
  act(() => buttons[1].props.onPress());
  expect(native.read().bursts.slice(0, 6)).toEqual([11, 60, 32, 680, 0, 0]);
  expect(tree.root.findAllByType(MoeCelebrationVisual)).toHaveLength(0);
});

it('uses the pressed checklist target before the last step removes the parent, then flies independently', () => {
  vi.useFakeTimers();
  const rect = { x: 0, y: 0, pageX: 10, pageY: 38, width: 400, height: 800 };
  vi.mocked(measure).mockReset().mockReturnValueOnce(rect)
    .mockReturnValueOnce({ ...rect, pageX: 50, pageY: 90, width: 42, height: 42 });
  const onPress = vi.fn(() => tree.update(<Window ids={[]} />));
  act(() => { tree = create(<Window ids={[]}><MoeChecklistItem checked={false} finalStep label="step" disabled={false}
    onPress={onPress} tc={colors} /></Window>); });
  const button = tree.root.findByType('Pressable' as never);
  act(() => button.props.onPressIn());
  expect(measure).toHaveBeenCalledTimes(2);
  expect(native.read().bursts).toEqual([]);
  expect(onPress).not.toHaveBeenCalled();
  vi.mocked(measure).mockClear();
  act(() => button.props.onPress());
  expect(measure).not.toHaveBeenCalled();
  expect(onPress).toHaveBeenCalledOnce();
  act(() => { vi.advanceTimersByTime(500); });
  expect(native.read().bursts.slice(0, 6)).toEqual([1, 61, 73, 680, 2, 1]);
  act(() => { vi.advanceTimersByTime(300); });
  expect(native.read().bursts).toEqual([]);
});
