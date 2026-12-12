import React from 'react';
import type { ReactTestInstance } from 'react-test-renderer';

// Drive the open notification that RNGH emits after release. Native touch
// recognition and clipping are verified on-device.
export const Swipeable = React.forwardRef(function SwipeableHost(
  { children, ...props }: any, ref,
) {
  const [isOpen, setOpen] = React.useState(false);
  React.useImperativeHandle(ref, () => ({ close: () => setOpen(false) }));
  const opened = { interpolate: ({ outputRange }: { outputRange: number[] }) => outputRange.at(-1) };
  // This host renders the settled rail. No drag updates follow its release.
  const dragX = { ...opened, addListener: () => 'settled', removeListener: () => {} };
  const releaseLeftSwipe = () => {
    if (!props.renderRightActions) return;
    setOpen(true);
    props.onSwipeableRightOpen?.();
    props.onSwipeableOpen?.('right');
  };
  return React.createElement('Swipeable', { ...props, releaseLeftSwipe },
    children, isOpen && props.renderRightActions?.(opened, dragX));
});

export function swipeButton(row: ReactTestInstance, label: string) {
  return row.findAll((node) => node.props.accessibilityRole === 'button'
    && node.props.accessibilityLabel === label && typeof node.props.onPress === 'function')[0];
}
