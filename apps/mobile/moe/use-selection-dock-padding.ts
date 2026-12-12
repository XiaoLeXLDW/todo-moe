import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';

type ScrollHandler = (event: NativeSyntheticEvent<NativeScrollEvent>) => void;

/** Release the dock's trailing space as soon as removing it cannot clamp the viewport. */
export function useSelectionDockPadding(selecting: boolean, normalPadding: number, onScroll?: ScrollHandler) {
  const [clearance, setClearance] = useState(0);
  const extra = Math.max(0, clearance - normalPadding);
  // Before anyone scrolls in the expanded range, the original offset already fits.
  const distanceFromEnd = useRef(Infinity);

  const releaseIfPossible = useCallback(() => {
    if (!selecting && clearance > 0 && (extra === 0 || distanceFromEnd.current >= extra)) {
      distanceFromEnd.current = Infinity;
      setClearance(0);
    }
  }, [clearance, extra, selecting]);

  useLayoutEffect(releaseIfPossible, [releaseIfPossible]);

  const trackScroll = useCallback<ScrollHandler>((event) => {
    const { contentOffset, contentSize, layoutMeasurement, contentInset } = event.nativeEvent;
    distanceFromEnd.current = contentOffset.y <= 0 ? Infinity
      : contentSize.height + (contentInset?.bottom ?? 0) - layoutMeasurement.height - contentOffset.y;
    releaseIfPossible();
    onScroll?.(event);
  }, [onScroll, releaseIfPossible]);

  return { paddingBottom: normalPadding + extra, setClearance, onScroll: extra > 0 ? trackScroll : onScroll };
}
