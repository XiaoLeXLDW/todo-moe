import React from 'react';
import type { ReactTestInstance } from 'react-test-renderer';

// Expose the native gesture boundary and mount the action views with a fully
// open interpolation. Rendering an open rail must never perform its actions.
export const Swipeable = React.forwardRef(function SwipeableHost(
  { children, ...props }: any, ref,
) {
  React.useImperativeHandle(ref, () => ({ close() {} }));
  const opened = { interpolate: ({ outputRange }: { outputRange: number[] }) => outputRange.at(-1) };
  return React.createElement('Swipeable', props,
    props.renderLeftActions?.(opened, opened), children, props.renderRightActions?.(opened, opened));
});

export function swipeButton(row: ReactTestInstance, label: string) {
  return row.findAll((node) => node.props.accessibilityRole === 'button'
    && node.props.accessibilityLabel === label && typeof node.props.onPress === 'function')[0];
}
