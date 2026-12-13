import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { AppState, PanResponder, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { requestMotionFrames } from './frame-rate';
import { MOE_VISUAL } from './visual-system';

type SheetGesture = {
  enabled: boolean;
  presented: boolean;
  reduced: boolean;
  /** Return false when dismissal is vetoed (for example a dirty draft). */
  onDismiss: () => boolean | void;
  claimHeader?: boolean;
  canStart?: () => boolean;
  bottomInset?: number;
};

export function useSheetDismissGesture(options: SheetGesture) {
  const { enabled, presented, reduced } = options;
  const offset = useSharedValue(0);
  const height = useRef(0);
  const travel = useSharedValue(0);
  const active = useRef(AppState.currentState === 'active');
  const exiting = useRef(false);
  const current = useRef(options);
  current.current = options;
  const responder = useMemo(() => {
    const available = () => active.current && current.current.enabled && current.current.presented && !exiting.current;
    const claimHeader = () => Boolean(current.current.claimHeader && available());
    const restore = () => {
      if (exiting.current) return;
      if (current.current.reduced || !active.current || !current.current.presented) {
        offset.value = 0;
        return;
      }
      requestMotionFrames(350);
      offset.value = withSpring(0, MOE_VISUAL.motion.sheetSpring);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: claimHeader,
      onStartShouldSetPanResponderCapture: claimHeader,
      onMoveShouldSetPanResponder: (_event, { dy, dx }) => available() && dy > 6
        && dy > Math.abs(dx) * 1.2 && current.current.canStart?.() !== false,
      onPanResponderGrant: () => {
        if (current.current.reduced || !available()) return;
        cancelAnimation(offset);
        requestMotionFrames(600);
      },
      onPanResponderMove: (_event, { dy }) => {
        if (!current.current.reduced && available()) {
          offset.value = dy >= 0 ? dy : -32 * (1 - Math.exp(dy / 80));
        }
      },
      onPanResponderRelease: (_event, { dy, dx, vy }) => {
        if (!available() || dy <= Math.abs(dx) * 1.2 || (dy < 72 && !(dy >= 28 && vy > 0.85))
          || current.current.onDismiss() === false) {
          restore();
          return;
        }
        exiting.current = true;
        if (current.current.reduced) return;
        // PanResponder supplies dp/ms. Preserve the release speed at t=0 and
        // keep the remaining travel monotonic, even beyond the measured panel.
        const duration = MOE_VISUAL.motion.exitMs;
        const travel = Math.max(0, Number.isFinite(vy) ? vy : 0) * duration;
        const target = Math.max(height.current + (current.current.bottomInset ?? 0), dy + Math.max(56, travel / 2));
        const slope = travel / (target - dy);
        requestMotionFrames(duration);
        offset.value = withTiming(target, {
          duration,
          easing: (t) => {
            'worklet';
            return t * (slope + (1 - slope) * t);
          },
        });
      },
      onPanResponderTerminate: restore,
      onPanResponderTerminationRequest: () => true,
    });
  }, [offset]);
  useLayoutEffect(() => {
    // Retain the release offset throughout the owner's visual exit. A fast
    // reopen can interrupt it without ever unmounting this presentation.
    if (!presented || reduced || (enabled && exiting.current)) {
      exiting.current = false;
      offset.value = 0;
    }
  }, [enabled, offset, presented, reduced]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      active.current = state === 'active';
      if (!active.current) offset.value = 0;
    });
    return () => { subscription.remove(); cancelAnimation(offset); };
  }, [offset]);
  const onLayout = (event: LayoutChangeEvent) => {
    height.current = event.nativeEvent.layout.height;
    travel.value = height.current + (options.bottomInset ?? 0);
  };
  return { offset, travel, onLayout, panHandlers: responder.panHandlers };
}

/** The backdrop alone fades. Carry the entire sheet past its own bottom,
 * without adding a second translation to a gesture already dismissing it. */
export function useSheetSlide(progress: SharedValue<number>, { offset, travel }: ReturnType<typeof useSheetDismissGesture>, reduced: boolean) {
  const { height } = useWindowDimensions();
  const backdropStyle = useAnimatedStyle(() => ({ opacity: progress.value }));
  const sheetStyle = useAnimatedStyle(() => {
    const distance = (1 - progress.value) * (travel.value || height);
    const translateY = offset.value < 0 ? distance + offset.value : Math.max(distance, offset.value);
    return { opacity: 1, transform: reduced ? [] : [{ translateY }] };
  });
  return { backdropStyle, sheetStyle };
}
