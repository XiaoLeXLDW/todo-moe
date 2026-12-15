import React from 'react';
import { Modal, Text, View } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MoeModal, MoeModalContent, MoeModalPanel, MoeModalPresence } from './MoeModal';
import { MoePageSheetHost, useHasOpenPageSheet } from './MoePageSheetHost';

const mock = vi.hoisted(() => ({
  enters: [] as ((finished: boolean) => void)[],
  springs: [] as ((finished: boolean) => void)[],
  exits: [] as ((finished: boolean) => void)[],
  listeners: new Set<(state: string) => void>(),
  frames: vi.fn(),
  backs: new Set<() => boolean>(),
  timings: [] as { duration: number; easing: (t: number) => number }[],
  sample: undefined as number | undefined,
  reduced: false,
}));
vi.mock('./frame-rate', () => ({ requestMotionFrames: mock.frames }));
vi.mock('@/hooks/use-theme-colors', () => ({ useThemeColors: () => ({ bg: '#191919' }) }));
vi.mock('@/hooks/use-reduced-motion', () => ({ useReducedMotion: () => mock.reduced }));
vi.mock('react-native-reanimated', async (original) => ({
  ...await original() as object,
  withTiming: (value: number, config: typeof mock.timings[number], finish?: (finished: boolean) => void) => {
    mock.timings.push(config);
    if (finish) (value ? mock.enters : mock.exits).push(finish);
    return mock.sample ?? value;
  },
  withSpring: (value: number, _: unknown, finish?: (finished: boolean) => void) => {
    if (finish) mock.springs.push(finish);
    return value;
  },
}));
vi.mock('react-native', async (original) => ({
  ...await original() as object,
  Platform: { OS: 'android', Version: 37 },
  BackHandler: {
    addEventListener: (_: string, handler: () => boolean) => {
      mock.backs.add(handler);
      return { remove: () => mock.backs.delete(handler) };
    },
  },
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
    mock.enters.length = 0;
    mock.springs.length = 0;
    mock.exits.length = 0;
    mock.frames.mockClear();
    mock.timings.length = 0;
    mock.sample = undefined;
    mock.reduced = false;
    vi.useFakeTimers();
  });
  afterEach(() => {
    act(() => tree.unmount());
    vi.unstubAllEnvs();
    expect(mock.listeners.size).toBe(0);
    expect(mock.backs.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    vi.useRealTimers();
  });

  it('moves an opaque page and only fades the empty scrim, including midway through a reversal', () => {
    vi.stubEnv('NODE_ENV', 'production');
    const render = (visible: boolean) => (
      <MoePageSheetHost>
        <MoeModal page visible={visible}><Text>Body</Text></MoeModal>
      </MoePageSheetHost>
    );
    const sample = (fraction: number) => {
      const surface = tree.root.findByProps({ testID: 'moe-page-surface' });
      const scrim = tree.root.findByProps({ testID: 'moe-page-scrim' });
      expect(React.Children.count(scrim.props.children)).toBe(0);
      expect(scrim.props.style.at(-1)).toEqual({ opacity: fraction });
      expect(surface.props.style[0]).toMatchObject({
        backgroundColor: '#191919', borderTopLeftRadius: 24, borderTopRightRadius: 24,
      });
      expect(surface.props.style.at(-1)).toEqual({ transform: [{ translateY: (1 - fraction) * 844 }] });
    };
    mock.sample = 0.5;
    act(() => { tree = create(render(true)); });
    expect(mock.timings).toHaveLength(1);
    sample(0);
    act(() => { vi.advanceTimersByTime(20); });
    act(() => tree.update(render(true)));
    sample(0.5);
    const enter = mock.timings[0];
    expect(enter.duration).toBe(250);
    const firstFrame = enter.easing((1000 / 120) / enter.duration) * 869;
    expect(firstFrame).toBeGreaterThanOrEqual(80);
    expect(firstFrame).toBeLessThanOrEqual(105);
    const positions = Array.from({ length: 35 }, (_, index) => enter.easing(index / 34));
    expect(positions[0]).toBe(0);
    expect(positions.at(-1)).toBe(1);
    expect(positions.slice(1).every((position, index) => position > positions[index])).toBe(true);
    mock.sample = 0.25;
    act(() => tree.update(render(false)));
    act(() => tree.update(render(false)));
    sample(0.25);
    expect(mock.timings[1].duration).toBe(210);
    act(() => mock.exits[0](true));
    expect(tree.root.findAllByProps({ testID: 'moe-page-surface' })).toHaveLength(0);
  });

  it('keeps the same Android outline through settle, exit and reversal', () => {
    vi.stubEnv('NODE_ENV', 'production');
    const render = (visible: boolean) => <MoePageSheetHost><MoeModal page visible={visible} /></MoePageSheetHost>;
    const corners = (radius: number) => {
      const style = tree.root.findByProps({ testID: 'moe-page-surface' }).props.style;
      expect(style[0]).toMatchObject({ borderTopLeftRadius: radius, borderTopRightRadius: radius });
      expect(Object.keys(style.at(-1))).toEqual(['transform']);
    };
    mock.sample = 0.99;
    act(() => { tree = create(render(true)); });
    act(() => { vi.advanceTimersByTime(20); });
    act(() => tree.update(render(true)));
    corners(24);
    act(() => mock.enters[0](true));
    corners(24);
    act(() => tree.update(render(false)));
    corners(24);
    act(() => tree.update(render(true)));
    expect(mock.enters).toHaveLength(2);
    act(() => { vi.advanceTimersByTime(400); });
    expect(mock.enters).toHaveLength(2);
  });

  it('signals exit without running page hooks on cleared props and starts a fresh session on reversal', () => {
    vi.stubEnv('NODE_ENV', 'production');
    const renderSession = vi.fn();
    const release = vi.fn();
    function Session({ title }: { title?: string }) {
      renderSession(title);
      React.useEffect(() => () => { release(title); }, [title]);
      return <MoeModal page visible={Boolean(title)}><Text>{title}</Text></MoeModal>;
    }
    const render = (title?: string) => (
      <MoePageSheetHost><MoeModalPresence visible={!!title} freezeOnExit>
        <Session title={title} />
      </MoeModalPresence></MoePageSheetHost>
    );
    act(() => { tree = create(render('Alpha')); });
    act(() => mock.enters[0](true));
    renderSession.mockClear();
    act(() => tree.update(render()));
    expect(mock.timings.at(-1)?.duration).toBe(210);
    expect(renderSession).not.toHaveBeenCalled();
    expect(release).not.toHaveBeenCalled();
    expect(tree.root.findByType(Text).props.children).toBe('Alpha');
    act(() => tree.update(render('Beta')));
    act(() => mock.exits[0](true));
    expect(tree.root.findByType(Text).props.children).toBe('Beta');
    expect(release).toHaveBeenCalledWith('Alpha');
    act(() => tree.update(render()));
    act(() => mock.exits[1](true));
    expect(release).toHaveBeenCalledWith('Beta');
    expect(tree.root.findAllByType(Session)).toHaveLength(0);
  });

  it('starts without a JS animation frame and ignores a cancelled page completion', () => {
    vi.stubEnv('NODE_ENV', 'production');
    const entered = vi.fn();
    const render = (visible: boolean) => <MoePageSheetHost><MoeModal page visible={visible} onDidEnter={entered} /></MoePageSheetHost>;
    const stalled = vi.spyOn(globalThis, 'requestAnimationFrame').mockReturnValue(0);
    try {
      act(() => { tree = create(render(true)); });
      expect(stalled).not.toHaveBeenCalled();
      expect(mock.enters).toHaveLength(1);
      act(() => tree.update(render(false)));
      act(() => mock.enters[0](true));
      act(() => { vi.advanceTimersByTime(400); });
      expect(entered).not.toHaveBeenCalled();
      expect(tree.root.findAllByProps({ testID: 'moe-page-surface' })).toHaveLength(0);
    } finally {
      stalled.mockRestore();
    }
  });

  it('starts each page immediately, stacks in opening order and blocks Back during exit', () => {
    vi.stubEnv('NODE_ENV', 'production');
    const close = vi.fn();
    const nested = vi.fn();
    const picker = vi.fn();
    const render = (second = false, pick = false) => (
      <MoePageSheetHost>
        <MoeModal page onRequestClose={close}>
          <Text>Project</Text>
          <MoeModal page visible={second} onRequestClose={nested}>
            <Text>Editor</Text>
            {pick && <MoeModal transparent onRequestClose={picker}><Text>Picker</Text></MoeModal>}
          </MoeModal>
        </MoeModal>
      </MoePageSheetHost>
    );
    const back = () => {
      expect(mock.backs.size).toBe(1);
      expect([...mock.backs][0]()).toBe(true);
    };
    act(() => { tree = create(render()); });
    expect(mock.enters).toHaveLength(1);
    expect(tree.root.findAllByType(Modal)).toHaveLength(0);
    act(() => tree.update(render(true)));
    expect(mock.enters).toHaveLength(2);
    expect(tree.root.findAllByProps({ testID: 'moe-page-surface' }).every(node =>
      node.props.style.at(-1).opacity === undefined)).toBe(true);
    act(() => tree.update(render(true, true)));
    act(() => tree.root.findByType(Modal).props.onRequestClose());
    expect(picker).toHaveBeenCalledOnce();
    expect(nested).not.toHaveBeenCalled();
    act(() => tree.update(render(true)));
    act(back);
    expect(nested).toHaveBeenCalledOnce();
    act(() => tree.update(render()));
    act(back);
    expect(close).not.toHaveBeenCalled();
    expect(nested).toHaveBeenCalledOnce();
    act(() => mock.exits[0](true));
    act(back);
    expect(close).toHaveBeenCalledOnce();
  });

  it('hides the covered page’s native picker until the top page finishes exiting', () => {
    vi.stubEnv('NODE_ENV', 'production');
    const render = (covered: boolean) => (
      <MoePageSheetHost>
        <MoeModal page>
          <MoeModal transparent><Text>Picker</Text></MoeModal>
          <MoeModal page visible={covered}><Text>Details</Text></MoeModal>
        </MoeModal>
      </MoePageSheetHost>
    );
    act(() => { tree = create(render(false)); });
    const picker = () => tree.root.findByType(Modal);
    const owner = tree.root.findByProps({ testID: 'moe-page-surface' });
    expect(picker().props.visible).toBe(true);
    act(() => tree.update(render(true)));
    expect(picker().props.visible).toBe(false);
    act(() => tree.update(render(false)));
    expect(picker().props.visible).toBe(false);
    act(() => mock.exits[0](true));
    expect(picker().props.visible).toBe(true);
    expect(tree.root.findByProps({ testID: 'moe-page-surface' })).toBe(owner);
  });

  it('keeps pages opened from native containers above their own window and delegates Back there first', () => {
    function Visibility({ id }: { id: string }) {
      return <Text testID={id}>{String(useHasOpenPageSheet())}</Text>;
    }
    const dialog = vi.fn();
    const page = vi.fn();
    act(() => {
      tree = create(<MoePageSheetHost>
        <Visibility id="activity" />
        <MoeModal transparent onRequestClose={dialog}>
          <Visibility id="dialog" />
          <MoeModal page onRequestClose={page}><Text>Details</Text></MoeModal>
        </MoeModal>
      </MoePageSheetHost>);
    });
    expect(tree.root.findByProps({ testID: 'activity' }).props.children).toBe('false');
    expect(tree.root.findByProps({ testID: 'dialog' }).props.children).toBe('true');
    expect(mock.backs.size).toBe(0);
    act(() => tree.root.findByType(Modal).props.onRequestClose());
    expect(page).toHaveBeenCalledOnce();
    expect(dialog).not.toHaveBeenCalled();
  });

  it('keeps a fallback Android page opaque and offscreen until its window is shown', () => {
    vi.stubEnv('NODE_ENV', 'production');
    const onShow = vi.fn();
    act(() => { tree = create(<MoeModal page onShow={onShow}><Text>Editor</Text></MoeModal>); });
    const layer = tree.root.findByProps({ testID: 'moe-page-surface' });
    act(() => { vi.advanceTimersByTime(180); });
    expect(mock.frames).not.toHaveBeenCalled();
    expect(layer.props.style.at(-1)).toEqual({ transform: [{ translateY: 844 }] });
    expect(tree.root.findByProps({ testID: 'moe-page-scrim' }).props.style.at(-1)).toEqual({ opacity: 0 });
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
    const entered = vi.fn();
    act(() => { tree = create(<MoeModal page onDidEnter={entered} />); });
    expect(mock.frames).toHaveBeenCalledOnce();
    expect(entered).toHaveBeenCalledOnce();
  });

  it('never promotes the window or panel to an offscreen texture during either transition', () => {
    vi.stubEnv('NODE_ENV', 'production');
    const onDidEnter = vi.fn();
    const render = (visible = true) => (
      <MoeModal transparent visible={visible} onDidEnter={onDidEnter}>
        <MoeModalPanel sheet testID="panel" />
      </MoeModal>
    );
    const noTextures = () => {
      expect(tree.root.findAllByType(View).some(node =>
        node.props.renderToHardwareTextureAndroid || node.props.needsOffscreenAlphaCompositing)).toBe(false);
    };
    act(() => { tree = create(render()); });
    act(() => tree.root.findByType(Modal).props.onShow());
    act(() => { vi.advanceTimersByTime(20); });
    act(() => mock.enters[0](true));
    expect(onDidEnter).not.toHaveBeenCalled();
    noTextures();
    act(() => mock.springs[0](true));
    expect(onDidEnter).toHaveBeenCalledOnce();
    noTextures();
    act(() => tree.update(render(false)));
    noTextures();
    act(() => mock.exits[0](true));
    expect(tree.root.findByType(Modal).props.visible).toBe(false);
  });

  it('drops cancelled and superseded entrances and calls the latest listener only once', () => {
    vi.stubEnv('NODE_ENV', 'production');
    const old = vi.fn();
    const latest = vi.fn();
    act(() => { tree = create(<MoeModal page onDidEnter={old} />); });
    act(() => tree.root.findByType(Modal).props.onShow());
    act(() => { vi.advanceTimersByTime(20); });
    act(() => tree.update(<MoeModal page visible={false} />));
    act(() => tree.update(<MoeModal page onDidEnter={old} />));
    act(() => tree.update(<MoeModal page onDidEnter={latest} />));
    act(() => { mock.enters[0](true); mock.exits[0](true); });
    expect(old).not.toHaveBeenCalled();
    expect(latest).not.toHaveBeenCalled();
    expect(mock.enters).toHaveLength(2);
    act(() => mock.enters[1](true));
    act(() => mock.listeners.forEach(listener => listener('background')));
    expect(latest).toHaveBeenCalledOnce();
    expect(tree.root.findByType(Modal).props.visible).toBe(true);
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
    act(() => { vi.advanceTimersByTime(330); });
    expect(tree.root.findByType(Modal).props.visible).toBe(false);
  });

  it('never retains or requests refresh for reduced motion', () => {
    mock.reduced = true;
    const entered = vi.fn();
    act(() => { tree = create(<MoeModal visible onDidEnter={entered}><MoeModalPanel sheet /></MoeModal>); });
    expect(entered).toHaveBeenCalledOnce();
    expect(tree.root.findByProps({ importantForAccessibility: 'auto' }).props.renderToHardwareTextureAndroid).toBeFalsy();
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
    act(() => { vi.advanceTimersByTime(330); });
    expect(tree.root.findAllByType(Modal)).toHaveLength(1);
    expect(tree.root.findByType(Modal).props.visible).toBe(false);
  });
});
