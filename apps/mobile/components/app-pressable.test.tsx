import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import renderer from 'react-test-renderer';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AppPressable } from './app-pressable';
import { MOE_VISUAL } from '../moe/visual-system';

const tokenState = vi.hoisted(() => ({
  isMaterial: false,
  isDark: false,
  rippleColor: undefined as string | undefined,
}));

// The renderer has no UI thread. Read the animated style when the test
// samples the view, without forcing a React render to obtain new values.
vi.mock('react-native-reanimated', async (original) => ({
  ...await original() as object,
  useAnimatedStyle: (read: () => Record<string, unknown>) => Object.defineProperties({},
    Object.fromEntries(Object.keys(read()).map(key => [key, { enumerable: true, get: () => read()[key] }]))),
}));

vi.mock('../hooks/use-theme-tokens', () => ({
  useThemeTokens: () => ({
    isMaterial: tokenState.isMaterial,
    isDark: tokenState.isDark,
    state: {
      rippleColor: tokenState.rippleColor,
      stateLayerColor: () => (tokenState.isMaterial ? 'rgba(0, 0, 0, 0.1)' : 'transparent'),
    },
  }),
}));

vi.mock('../moe/preferences', () => ({
  useMoePreferences: () => ({ motion: 'maximal' }),
}));

const pressable = (tree: renderer.ReactTestRenderer) => tree.root.findByType(Pressable);

const pressIn = (tree: renderer.ReactTestRenderer) => {
  renderer.act(() => {
    pressable(tree).props.onPressIn({} as never);
  });
};

const pressOut = (tree: renderer.ReactTestRenderer) => {
  renderer.act(() => {
    pressable(tree).props.onPressOut({} as never);
  });
};

const findOverlays = (tree: renderer.ReactTestRenderer) =>
  tree.root.findAllByType(View).filter((view) => {
    const style = view.props.style;
    const flat = Array.isArray(style)
      ? Object.assign({}, ...style.flat(Number.POSITIVE_INFINITY).filter(Boolean))
      : style;
    return flat && flat.position === 'absolute' && flat.backgroundColor;
  });

const flatStyle = (view: { props: Record<string, unknown> }) => {
  const style = view.props.style as unknown[];
  return Object.assign({}, ...style.flat(Number.POSITIVE_INFINITY).filter(Boolean));
};

describe('AppPressable', () => {
  it.each([undefined, {}, { minHeight: 44 }, { borderRadius: 0 }])('rounds an unshaped control (%j)', (style) => {
    tokenState.isMaterial = false;
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => { tree = renderer.create(<AppPressable style={style} />); });
    pressIn(tree);
    expect(flatStyle(findOverlays(tree)[0])).toMatchObject({ opacity: 1, borderRadius: MOE_VISUAL.controlRadius });
    renderer.act(() => tree.unmount());
  });

  it.each([
    { borderTopLeftRadius: 8, borderTopRightRadius: 10, borderBottomLeftRadius: 12, borderBottomRightRadius: 14 },
    { borderTopStartRadius: 8, borderTopEndRadius: 10, borderBottomStartRadius: 12, borderBottomEndRadius: 14 },
    { borderStartStartRadius: 8, borderStartEndRadius: 10, borderEndStartRadius: 12, borderEndEndRadius: 14 },
    { borderRadius: 22, borderTopRightRadius: 0, borderBottomRightRadius: 0 },
    { borderTopRightRadius: 22, borderBottomRightRadius: 22 },
  ])('preserves physical, logical, and split chip corners (%j)', (style) => {
    tokenState.isMaterial = false;
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => { tree = renderer.create(<AppPressable style={[{ marginTop: 4 }, style]} />); });
    pressIn(tree);
    const overlay = flatStyle(findOverlays(tree)[0]);
    expect(overlay).toMatchObject(style);
    if (!('borderRadius' in style)) expect(overlay.borderRadius).toBeUndefined();
    renderer.act(() => tree.unmount());
  });

  it('overrides control corners for pills, clipped full-width rows and backdrops', () => {
    tokenState.isMaterial = false;
    let tree!: renderer.ReactTestRenderer;
    const button = (shape: 'pill' | 'none' | 'bleed') => (
      <AppPressable pressShape={shape} style={{ borderTopLeftRadius: 8 }} />
    );
    renderer.act(() => { tree = renderer.create(button('pill')); });
    pressIn(tree);
    expect(flatStyle(findOverlays(tree)[0]).borderRadius).toBe(MOE_VISUAL.pillRadius);
    expect(flatStyle(findOverlays(tree)[0]).borderTopLeftRadius).toBeUndefined();
    expect(pressable(tree).props.pressShape).toBeUndefined();
    renderer.act(() => tree.update(button('bleed')));
    expect(flatStyle(findOverlays(tree)[0]).borderRadius).toBe(0);
    expect(flatStyle(pressable(tree)).transform).toEqual([{ scale: 1 }]);
    renderer.act(() => tree.update(button('none')));
    expect(findOverlays(tree)).toHaveLength(0);
    renderer.act(() => tree.unmount());
  });

  it('responds on touch without committing React updates for a static button', () => {
    tokenState.isMaterial = false;
    const commit = vi.fn();
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(<React.Profiler id="button" onRender={commit}>
        <AppPressable style={{ minHeight: 44 }}><Text>Action</Text></AppPressable>
      </React.Profiler>);
    });
    commit.mockClear();
    pressIn(tree);
    pressOut(tree);
    expect(commit).not.toHaveBeenCalled();
    expect(pressable(tree).props.unstable_pressDelay).toBe(0);
    renderer.act(() => tree.unmount());
  });

  it('continues to supply pressed state to a render child', () => {
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(<AppPressable>{({ pressed }) => <Text>{pressed ? 'held' : 'idle'}</Text>}</AppPressable>);
    });
    pressIn(tree);
    expect(tree.root.findByType(Text).props.children).toBe('held');
    pressOut(tree);
    expect(tree.root.findByType(Text).props.children).toBe('idle');
    renderer.act(() => tree.unmount());
  });
  it('passes a resolved style to the animated wrapper so native flattening preserves the button box', () => {
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(<AppPressable style={({ pressed }) => ({ minHeight: 48, paddingHorizontal: 16,
        backgroundColor: pressed ? '#123456' : '#abcdef' })}><Text>Choice</Text></AppPressable>);
    });
    expect(typeof pressable(tree).props.style).not.toBe('function');
    expect(StyleSheet.flatten(pressable(tree).props.style)).toMatchObject({ minHeight: 48, paddingHorizontal: 16, backgroundColor: '#abcdef' });
    pressIn(tree);
    expect(StyleSheet.flatten(pressable(tree).props.style).backgroundColor).toBe('#123456');
    renderer.act(() => tree.unmount());
  });
  it('adds no android_ripple under non-Material themes', () => {
    tokenState.isMaterial = false;
    tokenState.rippleColor = undefined;
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <AppPressable>
          <Text>x</Text>
        </AppPressable>,
      );
    });
    expect(pressable(tree).props.android_ripple).toBeUndefined();
  });

  it('adds android_ripple under Material themes', () => {
    tokenState.isMaterial = true;
    tokenState.rippleColor = 'rgba(26, 28, 30, 0.1)';
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <AppPressable>
          <Text>x</Text>
        </AppPressable>,
      );
    });
    expect(pressable(tree).props.android_ripple).toEqual({ color: 'rgba(26, 28, 30, 0.1)' });
  });

  it('shows a pressed overlay under non-Material themes and clears it on release', () => {
    tokenState.isMaterial = false;
    tokenState.isDark = false;
    tokenState.rippleColor = undefined;
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <AppPressable style={{ borderRadius: 14 }}>
          <Text>x</Text>
        </AppPressable>,
      );
    });
    const overlay = findOverlays(tree)[0];
    expect(overlay.props.pointerEvents).toBe('none');
    expect(flatStyle(overlay).opacity).toBe(0);

    pressIn(tree);
    const overlays = findOverlays(tree);
    expect(overlays.length).toBe(1);
    const flat = flatStyle(overlays[0]);
    expect(flat.opacity).toBe(1);
    expect(flat.backgroundColor).toBe('rgba(0, 0, 0, 0.08)');
    expect(flat.borderRadius).toBe(14);

    pressOut(tree);
    expect(flatStyle(overlay).opacity).toBe(0);
  });

  it('uses an explicit pressedColor override and chains onPressIn', () => {
    tokenState.isMaterial = false;
    tokenState.isDark = true;
    const onPressIn = vi.fn();
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <AppPressable pressedColor="rgba(0, 0, 0, 0.18)" onPressIn={onPressIn}>
          <Text>x</Text>
        </AppPressable>,
      );
    });
    pressIn(tree);
    const overlays = findOverlays(tree);
    expect(overlays.length).toBe(1);
    expect(flatStyle(overlays[0]).backgroundColor).toBe('rgba(0, 0, 0, 0.18)');
    expect(onPressIn).toHaveBeenCalledTimes(1);
  });

  it('preserves registered transforms before adding the animated press scale', () => {
    const registered = StyleSheet.create({ control: { transform: [{ translateX: 12 }, { rotate: '3deg' }] } });
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(<AppPressable style={registered.control}><Text>x</Text></AppPressable>);
    });
    const resolved = pressable(tree).props.style;
    const flat = StyleSheet.flatten(resolved);
    expect(flat.transform[0]).toEqual({ translateX: 12 });
    expect(flat.transform[1]).toEqual({ rotate: '3deg' });
    expect(flat.transform[2]).toHaveProperty('scale');
  });

  it('keeps the pressed overlay inside a registered rounded style', () => {
    const registered = StyleSheet.create({ control: { borderRadius: 18 } });
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(<AppPressable style={registered.control}><Text>x</Text></AppPressable>);
    });

    pressIn(tree);
    expect(flatStyle(findOverlays(tree)[0]).borderRadius).toBe(18);
  });

  it('resolves the pressed-state radius from a style callback', () => {
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <AppPressable style={({ pressed }) => ({ borderRadius: pressed ? 22 : 8 })}>
          <Text>x</Text>
        </AppPressable>,
      );
    });

    pressIn(tree);
    expect(flatStyle(findOverlays(tree)[0]).borderRadius).toBe(22);
  });
});
