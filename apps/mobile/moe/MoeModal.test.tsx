import React from 'react';
import { Modal, Text, View } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MoeModal, MoeModalContent, MoeModalPanel, MoeModalPresence } from './MoeModal';

const mock = vi.hoisted(() => ({
  exits: [] as ((finished: boolean) => void)[],
  listeners: new Set<(state: string) => void>(),
  frames: vi.fn(),
  reduced: false,
}));
vi.mock('./frame-rate', () => ({ requestMotionFrames: mock.frames }));
vi.mock('@/hooks/use-reduced-motion', () => ({ useReducedMotion: () => mock.reduced }));
vi.mock('react-native-reanimated', async (original) => ({
  ...await original() as object,
  withTiming: (value: number, _: unknown, finish?: (finished: boolean) => void) => {
    if (finish) mock.exits.push(finish);
    return value;
  },
}));
vi.mock('react-native', async (original) => ({
  ...await original() as object,
  Platform: { OS: 'android', Version: 37 },
  AppState: {
    currentState: 'active',
    addEventListener: (_: string, listener: (state: string) => void) => {
      mock.listeners.add(listener);
      return { remove: () => mock.listeners.delete(listener) };
    },
  },
}));

describe('MoeModal window ownership', () => {
  let tree: ReactTestRenderer;
  beforeEach(() => {
    mock.exits.length = 0;
    mock.frames.mockClear();
    mock.reduced = false;
    vi.useFakeTimers();
  });
  afterEach(() => {
    act(() => tree.unmount());
    vi.unstubAllEnvs();
    expect(mock.listeners.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    vi.useRealTimers();
  });

  it('holds a real Android page at the origin until the frame after onShow', () => {
    vi.stubEnv('NODE_ENV', 'production');
    const onShow = vi.fn();
    act(() => { tree = create(<MoeModal page onShow={onShow}><Text>Editor</Text></MoeModal>); });
    const layer = tree.root.findByProps({ importantForAccessibility: 'auto' });
    act(() => { vi.advanceTimersByTime(180); });
    expect(mock.frames).not.toHaveBeenCalled();
    expect(layer.props.style.at(-1)).toMatchObject({ opacity: 0, transform: [{ translateY: 68 }, { scale: 0.975 }] });
    act(() => tree.root.findByType(Modal).props.onShow());
    expect(onShow).toHaveBeenCalledOnce();
    expect(mock.frames).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(20); });
    expect(mock.frames).toHaveBeenCalledOnce();
    act(() => { vi.advanceTimersByTime(500); });
    expect(mock.frames).toHaveBeenCalledOnce();
  });

  it('releases a missing native show once and drops a queued frame when closed', () => {
    vi.stubEnv('NODE_ENV', 'production');
    act(() => { tree = create(<MoeModal transparent><Text>Picker</Text></MoeModal>); });
    act(() => { vi.advanceTimersByTime(500); });
    expect(mock.frames).toHaveBeenCalledOnce();
    act(() => tree.root.findByType(Modal).props.onShow());
    act(() => { vi.advanceTimersByTime(20); });
    expect(mock.frames).toHaveBeenCalledOnce();
    act(() => tree.update(<MoeModal key="other" page />));
    act(() => tree.root.findByType(Modal).props.onShow());
    act(() => tree.update(<MoeModal key="other" page visible={false} />));
    act(() => { vi.advanceTimersByTime(500); });
    expect(mock.frames).toHaveBeenCalledOnce();
    expect(tree.root.findByType(Modal).props.visible).toBe(false);
  });

  it('starts immediately when the renderer has no native window', () => {
    act(() => { tree = create(<MoeModal page />); });
    expect(mock.frames).toHaveBeenCalledOnce();
  });

  it('retains only the outgoing card and ignores a queued completion after reopening', () => {
    const close = vi.fn();
    const render = (title?: string) => (
      <MoeModal visible={!!title} transparent onRequestClose={close}>
        <MoeModalPanel sheet><Text>{title}</Text></MoeModalPanel>
      </MoeModal>
    );
    act(() => { tree = create(render('First')); });
    const modal = () => tree.root.findByType(Modal);
    expect(modal().props).toMatchObject({ visible: true, animationType: 'none', hardwareAccelerated: true });
    act(() => modal().props.onRequestClose());
    expect(close).toHaveBeenCalledOnce();
    act(() => tree.update(render()));
    expect(tree.root.findByType(Text).props.children).toBe('First');
    expect(tree.root.findByProps({ importantForAccessibility: 'no-hide-descendants' }).props.pointerEvents).toBe('none');
    act(() => tree.update(render('Second')));
    act(() => mock.exits[0](true));
    expect(modal().props.visible).toBe(true);
    expect(tree.root.findByType(Text).props.children).toBe('Second');
    act(() => tree.update(render()));
    act(() => mock.exits[1](true));
    expect(modal().props.visible).toBe(false);
    expect(tree.root.findAllByType(Text)).toHaveLength(0);
    expect(close).toHaveBeenCalledOnce();
  });

  it('closes conditional owners on background even if the animation never returns', () => {
    const render = (open: boolean) => (
      <MoeModalPresence>
        {open ? <MoeModal transparent><Text>Action</Text></MoeModal> : null}
        {false}
      </MoeModalPresence>
    );
    act(() => { tree = create(render(true)); });
    act(() => tree.update(render(false)));
    expect(tree.root.findByType(Modal).props.visible).toBe(true);
    act(() => mock.listeners.forEach(listener => listener('background')));
    expect(tree.root.findAllByType(Modal)).toHaveLength(0);
    expect(mock.listeners.size).toBe(0);
  });

  it('deactivates page effects before an unresponsive scheduler releases the body', () => {
    const render = (visible: boolean) => (
      <MoeModal visible={visible} page live>
        <MoeModalContent visible={visible}>{visible && <Text>Page</Text>}</MoeModalContent>
        <View testID={visible ? 'active' : 'inactive'} />
      </MoeModal>
    );
    act(() => { tree = create(render(true)); });
    act(() => tree.update(render(false)));
    expect(tree.root.findByType(Modal).props.transparent).toBe(true);
    expect(tree.root.findByType(Text).props.children).toBe('Page');
    expect(tree.root.findByProps({ testID: 'inactive' })).toBeDefined();
    act(() => { vi.advanceTimersByTime(300); });
    expect(tree.root.findByType(Modal).props.visible).toBe(false);
  });

  it('never retains or requests refresh for reduced motion', () => {
    mock.reduced = true;
    act(() => { tree = create(<MoeModal visible><MoeModalPanel sheet /></MoeModal>); });
    act(() => tree.update(<MoeModal visible={false} />));
    expect(tree.root.findByType(Modal).props.visible).toBe(false);
    expect(mock.frames).not.toHaveBeenCalled();
    expect(mock.exits).toHaveLength(0);
  });

  it('disables nested native pickers as soon as their editor begins exiting', () => {
    const back = vi.fn();
    const render = (visible: boolean) => (
      <MoeModal visible={visible} page>
        {visible && <MoeModal transparent onRequestClose={back}><Text>Picker</Text></MoeModal>}
      </MoeModal>
    );
    act(() => { tree = create(render(true)); });
    expect(tree.root.findAllByType(Modal)[1].props.onRequestClose).toBe(back);
    act(() => tree.update(render(false)));
    expect(tree.root.findAllByType(Modal)[1].props.onRequestClose).toBeUndefined();
    act(() => { vi.advanceTimersByTime(300); });
    expect(tree.root.findAllByType(Modal)).toHaveLength(1);
    expect(tree.root.findByType(Modal).props.visible).toBe(false);
  });
});
