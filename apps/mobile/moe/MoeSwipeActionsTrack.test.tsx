import React from 'react';
import { StyleSheet, View } from 'react-native';
import renderer from 'react-test-renderer';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../hooks/use-reduced-motion', () => ({ useReducedMotion: () => false }));

import { moeHaptic } from './haptics';
vi.mock('./haptics', () => ({ moeHaptic: vi.fn() }));

import { projectsScreenStyles } from '../components/projects-screen/projects-screen.styles';
import { styles as taskRowStyles } from '../components/swipeable-task-item/swipeable-task-item.styles';
import { MoeSwipeActionsTrack, moeSwipeActionStyles } from './MoeSwipeActionsTrack';

describe('MoeSwipeActionsTrack', () => {
  it.each([[1, 86], [2, 172]])('fully exposes %i actions at the measured %i dp width', (count, width) => {
    const track = StyleSheet.flatten(moeSwipeActionStyles.track);
    const button = StyleSheet.flatten(moeSwipeActionStyles.secondary);
    expect(track.marginLeft + count * button.width + (count - 1) * track.gap).toBe(width);

    function animatedValue(value: number) {
      return { interpolate({ inputRange, outputRange }: { inputRange: number[]; outputRange: number[] }) {
        const end = inputRange.findIndex(point => point >= value);
        if (end === 0) return outputRange[0];
        if (end === -1) return outputRange[outputRange.length - 1];
        const fraction = (value - inputRange[end - 1]) / (inputRange[end] - inputRange[end - 1]);
        return outputRange[end - 1] + fraction * (outputRange[end] - outputRange[end - 1]);
      } };
    }

    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <MoeSwipeActionsTrack progress={animatedValue(1) as never}>
          {Array.from({ length: count }, (_, index) => <View key={index} style={button} />)}
        </MoeSwipeActionsTrack>,
      );
    });
    const [, ...actions] = tree.root.findAllByType('Animated.View' as never);
    expect(actions).toHaveLength(count);
    for (const action of actions) expect(StyleSheet.flatten(action.props.style).transform).toEqual([{ translateX: 0 }, { scale: 1 }]);
    renderer.act(() => tree.unmount());
  });

  it('keeps task and project action rails on the same reveal animation', () => {
    const progress = {
      interpolate: vi.fn((config: unknown) => ({ source: 'progress', config })),
    };
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(<MoeSwipeActionsTrack progress={progress as never}><View /><View /></MoeSwipeActionsTrack>);
    });
    const curves = progress.interpolate.mock.calls.map(([config]: any) => config);
    expect(curves[0].inputRange[0]).toBe(0);
    expect(curves[3].inputRange[0]).toBeGreaterThan(0);
    expect(curves[3].outputRange.at(-1)).toBe(1);
    renderer.act(() => tree.unmount());
  });

  it('ticks once per threshold crossing until fully closed and removes the listener', () => {
    let moved!: (event: { value: number }) => void;
    const dragX = { addListener: (fn: typeof moved) => { moved = fn; return 'rail'; }, removeListener: vi.fn() };
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => { tree = renderer.create(<MoeSwipeActionsTrack progress={{ interpolate: vi.fn() } as never} dragX={dragX as never}><View /></MoeSwipeActionsTrack>); });
    for (const value of [-40, -72, -71, -120, 0, -75]) moved({ value });
    expect(moeHaptic).toHaveBeenCalledTimes(2);
    renderer.act(() => tree.unmount());
    expect(dragX.removeListener).toHaveBeenCalledWith('rail');
  });

  it('keeps both consumers on the same dimensions and spacing', () => {
    const track = StyleSheet.flatten(moeSwipeActionStyles.track);
    expect(track).toEqual(expect.objectContaining({
      alignSelf: 'stretch',
      flexDirection: 'row',
      gap: 8,
      marginBottom: 6,
      marginLeft: 8,
    }));
    expect(StyleSheet.flatten(taskRowStyles.taskItem).marginBottom).toBe(track.marginBottom);
    expect(StyleSheet.flatten(projectsScreenStyles.projectItem).marginBottom).toBe(track.marginBottom);
    expect(StyleSheet.flatten(moeSwipeActionStyles.secondary)).toEqual(expect.objectContaining({
      alignSelf: 'stretch',
      width: 78,
      borderRadius: 17,
    }));
    expect(StyleSheet.flatten(moeSwipeActionStyles.destructive)).toEqual(expect.objectContaining({
      alignSelf: 'stretch',
      width: 78,
      borderRadius: 17,
      backgroundColor: '#B91C1C',
    }));
  });
});
