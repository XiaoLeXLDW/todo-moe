import React from 'react';
import { StyleSheet, View } from 'react-native';
import renderer from 'react-test-renderer';
import { describe, expect, it, vi } from 'vitest';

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
        <MoeSwipeActionsTrack progress={animatedValue(1) as never} dragX={animatedValue(-width) as never}>
          {Array.from({ length: count }, (_, index) => <View key={index} style={button} />)}
        </MoeSwipeActionsTrack>,
      );
    });
    const rail = tree.root.findByType('Animated.View' as never);
    expect(StyleSheet.flatten(rail.props.style).transform).toEqual([{ translateX: 0 }, { scale: 1 }]);
    renderer.act(() => tree.unmount());
  });

  it('keeps task and project action rails on the same reveal animation', () => {
    const progress = {
      interpolate: vi.fn((config: unknown) => ({ source: 'progress', config })),
    };
    const dragX = {
      interpolate: vi.fn((config: unknown) => ({ source: 'dragX', config })),
    };

    renderer.act(() => {
      renderer.create(
        <MoeSwipeActionsTrack progress={progress as never} dragX={dragX as never}>
          <View />
        </MoeSwipeActionsTrack>,
      );
    });

    expect(progress.interpolate).toHaveBeenNthCalledWith(1, {
      inputRange: [0, 0.35, 1],
      outputRange: [0, 0.72, 1],
      extrapolate: 'clamp',
    });
    expect(progress.interpolate).toHaveBeenNthCalledWith(2, {
      inputRange: [0, 1],
      outputRange: [18, 0],
      extrapolate: 'clamp',
    });
    expect(progress.interpolate).toHaveBeenNthCalledWith(3, {
      inputRange: [0, 1],
      outputRange: [0.82, 1],
      extrapolate: 'clamp',
    });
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
      borderRadius: 14,
    }));
    expect(StyleSheet.flatten(moeSwipeActionStyles.destructive)).toEqual(expect.objectContaining({
      alignSelf: 'stretch',
      width: 78,
      borderRadius: 14,
      backgroundColor: '#B91C1C',
    }));
  });
});
