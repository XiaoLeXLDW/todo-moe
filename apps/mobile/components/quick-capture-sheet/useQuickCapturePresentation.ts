import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { cancelAnimation, Easing, runOnJS, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { requestMotionFrames } from '../../moe/frame-rate';
import { MOE_VISUAL } from '../../moe/visual-system';

/** Retain the existing modal for its exit, never a second draft. Closing remains
 * an immediate owner notification; the completion callback only cleans UI. */
export function useQuickCapturePresentation(visible: boolean, reduced: boolean, onDidHide?: () => void) {
  const [presented, setPresented] = useState(visible);
  const [active, setActive] = useState(AppState.currentState === 'active');
  const progress = useSharedValue(visible && (reduced || !active) ? 1 : 0);
  const current = useRef({ visible, onDidHide });
  current.current = { visible, onDidHide };
  const wasPresented = useRef(visible);
  const windowReady = useRef(false);
  const start = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    let cancelled = false;
    if (visible) { wasPresented.current = true; setPresented(true); }
    const finish = () => {
      if (cancelled || current.current.visible || !wasPresented.current) return;
      wasPresented.current = false;
      windowReady.current = false;
      progress.value = 0;
      setPresented(false);
      current.current.onDidHide?.();
    };
    if (reduced || !active || (!visible && !windowReady.current)) {
      windowReady.current = visible;
      progress.value = visible ? 1 : 0;
      finish();
      return;
    }
    if (!wasPresented.current) return;
    let frame: number | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    if (visible) {
      const enter = () => {
        if (cancelled || !current.current.visible) return;
        if (frame !== undefined) cancelAnimationFrame(frame);
        clearTimeout(timeout);
        start.current = null;
        windowReady.current = true;
        requestMotionFrames(380);
        progress.value = withSpring(1, MOE_VISUAL.motion.sheetSpring);
      };
      // This sheet uses its own native Dialog for keyboard insets. Only a new
      // Android window has to wait; an interrupted exit already has a surface.
      if (Platform.OS === 'android' && process.env.NODE_ENV !== 'test' && !windowReady.current) {
        start.current = () => {
          start.current = null;
          frame = requestAnimationFrame(enter);
        };
        timeout = setTimeout(enter, 360);
      } else enter();
    } else {
      const duration = MOE_VISUAL.motion.exitMs;
      requestMotionFrames(duration);
      timeout = setTimeout(finish, duration + 150);
      progress.value = withTiming(0, { duration, easing: Easing.quad }, (finished) => {
        if (finished) runOnJS(finish)();
      });
    }
    return () => {
      cancelled = true;
      start.current = null;
      if (frame !== undefined) cancelAnimationFrame(frame);
      clearTimeout(timeout);
      cancelAnimation(progress);
    };
  }, [active, progress, reduced, visible]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => setActive(state === 'active'));
    return () => subscription.remove();
  }, []);
  return { presented: visible || presented, progress, samplingEnabled: visible && active, onShow: () => start.current?.() };
}
