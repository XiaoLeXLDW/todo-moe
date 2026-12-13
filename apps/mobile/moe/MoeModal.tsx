import React, {
  createContext, memo, useContext, useLayoutEffect, useRef, useState, type ReactNode, type RefObject,
} from 'react';
import {
  AppState, Modal, Platform, Pressable, type ModalProps, type PressableProps, type ViewProps,
} from 'react-native';
import Animated, {
  cancelAnimation, Easing, runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming, type SharedValue,
} from 'react-native-reanimated';

import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { requestMotionFrames } from './frame-rate';
import { MOE_VISUAL } from './visual-system';
import { ToastDockProvider } from './ToastDock';

type Retain = (retained: boolean) => void;
const Presence = createContext<{ visible: boolean; retain: Retain } | null>(null);
// A nested picker owns a separate Android window. The parent's pointerEvents
// cannot disable it while a closing editor is holding its last visible frame.
const WindowActive = createContext(true);
const Progress = createContext<SharedValue<number> | null>(null);
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const EXIT_MS = MOE_VISUAL.motion.exitMs;
const SHOW_TIMEOUT_MS = 360;
type ShowSignal = RefObject<(() => void) | null>;

// Closing can clear the draft/title in the same commit. Only retain the last
// visible children, never a second native window or a second copy of the draft.
export const MoeModalContent = memo(
  function MoeModalContent({ children }: { children: ReactNode; visible: boolean }) { return <>{children}</>; },
  (prev, next) => !next.visible || prev.children === next.children,
);

/** For owners that conditionally mount a dialog. A native date picker, for
 * example, never registers a MoeModal and therefore unmounts immediately. */
export function MoeModalPresence({ children, visible: controlled }: { children: ReactNode; visible?: boolean }) {
  const [held, retain] = useState(false);
  const visible = controlled ?? (Array.isArray(children) ? children.some(Boolean) : Boolean(children));
  if (!visible && !held) return null;
  return (
    <Presence.Provider value={{ visible, retain }}>
      {/* Controlled editors must receive visible=false to stop focus / saves.
          Their own MoeModal retains the outgoing picture. */}
      <MoeModalContent visible={controlled !== undefined || visible}>{children}</MoeModalContent>
    </Presence.Provider>
  );
}

function MotionLayer({ children, visible, retain, retainOwner, page, live, show }: {
  children: ReactNode;
  visible: boolean;
  retain: Retain;
  retainOwner?: Retain;
  page: boolean;
  live: boolean;
  show: ShowSignal;
}) {
  const reduced = useReducedMotion();
  const entered = useRef(false);
  const progress = useSharedValue(reduced ? 1 : 0);
  const opacity = useSharedValue(reduced ? 1 : 0);
  const layerStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: page && !reduced ? [
      { translateY: (1 - progress.value) * 68 },
      { scale: 0.975 + progress.value * 0.025 },
    ] : [],
  }));

  useLayoutEffect(() => () => retainOwner?.(false), [retainOwner]);
  useLayoutEffect(() => {
    let current = true;
    let frame: number | undefined;
    let fallback: ReturnType<typeof setTimeout> | undefined;
    const clearPending = () => {
      show.current = null;
      if (frame !== undefined) cancelAnimationFrame(frame);
      if (fallback !== undefined) clearTimeout(fallback);
    };
    const finish = () => {
      if (!current || visible) return;
      current = false;
      retain(false);
      retainOwner?.(false);
    };
    const settle = () => {
      clearPending();
      entered.current = visible;
      cancelAnimation(opacity);
      cancelAnimation(progress);
      progress.value = Number(visible);
      opacity.value = Number(visible);
      finish();
    };
    if (reduced || (!visible && !entered.current) || AppState.currentState === 'background' || AppState.currentState === 'inactive') {
      settle();
      return;
    }
    if (visible) {
      retain(true);
      retainOwner?.(true);
      const enter = () => {
        if (!current) return;
        clearPending();
        entered.current = true;
        requestMotionFrames(400);
        progress.value = withSpring(1, MOE_VISUAL.motion.sheetSpring);
        opacity.value = withTiming(1, { duration: page ? 245 : 190, easing: Easing.out(Easing.quad) });
      };
      // A held window reversing its exit does not receive a second onShow.
      if (Platform.OS === 'android' && process.env.NODE_ENV !== 'test' && !entered.current) {
        show.current = () => {
          show.current = null;
          frame = requestAnimationFrame(enter);
        };
        fallback = setTimeout(enter, SHOW_TIMEOUT_MS);
      } else enter();
    } else {
      requestMotionFrames(EXIT_MS);
      const exit = { duration: EXIT_MS, easing: Easing.quad };
      progress.value = withTiming(0, exit);
      opacity.value = withTiming(0, exit, (finished) => {
        if (finished) runOnJS(finish)();
      });
      // A paused UI scheduler must never leave a transparent native dialog
      // intercepting Back. Stale completions cannot dismiss a reopened window.
      fallback = setTimeout(finish, EXIT_MS + 110);
    }
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') settle();
    });
    return () => {
      current = false;
      clearPending();
      subscription.remove();
      cancelAnimation(opacity);
      cancelAnimation(progress);
    };
  }, [opacity, page, progress, reduced, retain, retainOwner, show, visible]);

  return (
    <Animated.View
      style={[{ flex: 1 }, layerStyle]}
      pointerEvents={visible ? 'auto' : 'none'}
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
    >
      <Presence.Provider value={null}>
        <Progress.Provider value={page || reduced ? null : progress}>
          <WindowActive.Provider value={visible}>
            <ToastDockProvider>
              <MoeModalContent visible={live || visible}>{children}</MoeModalContent>
            </ToastDockProvider>
          </WindowActive.Provider>
        </Progress.Provider>
      </Presence.Provider>
    </Animated.View>
  );
}

/** Keep Android's native back handling and keyboard window. The dim layer
 * fades in place while the card moves independently of its hit backdrop. */
export function MoeModal({
  children, visible = true, page = false, live = false, ...props
}: Omit<ModalProps, 'animationType'> & { page?: boolean; live?: boolean }) {
  const owner = useContext(Presence);
  const parentActive = useContext(WindowActive);
  const show = useRef<(() => void) | null>(null);
  const [held, retain] = useState(false);
  const active = parentActive && visible && owner?.visible !== false;
  const presented = active || held;
  const transparentPage = page && Platform.OS === 'android';
  return (
    <Modal
      {...props}
      visible={presented}
      animationType="none"
      transparent={transparentPage || props.transparent}
      presentationStyle={transparentPage ? undefined : props.presentationStyle}
      hardwareAccelerated={props.hardwareAccelerated ?? Platform.OS === 'android'}
      onShow={active ? (event) => {
        show.current?.();
        props.onShow?.(event);
      } : undefined}
      onRequestClose={active ? props.onRequestClose : undefined}
    >
      {presented && (
        <MotionLayer visible={active} retain={retain} retainOwner={owner?.retain} page={page} live={live} show={show}>
          {children}
        </MotionLayer>
      )}
    </Modal>
  );
}

type PanelProps = { sheet?: boolean; dragOffset?: SharedValue<number> } & (
  | ({ pressable: true } & Omit<PressableProps, 'style' | 'children'> & Pick<ViewProps, 'style' | 'children'>)
  | ({ pressable?: false } & ViewProps)
);

export function MoeModalPanel({ sheet = false, style, dragOffset, ...props }: PanelProps) {
  const progress = useContext(Progress);
  const motion = useAnimatedStyle(() => {
    const remaining = 1 - (progress?.value ?? 1);
    return {
      transform: [
        { translateY: sheet && progress ? remaining * 64 + (dragOffset?.value ?? 0) : 0 },
        { scale: 1 - remaining * (sheet ? 0.015 : 0.055) },
      ],
    };
  });
  const styles = [style, sheet && { transformOrigin: 'bottom' }, motion];
  if (props.pressable) {
    const { pressable: _, ...button } = props;
    return <AnimatedPressable unstable_pressDelay={0} {...button} style={styles} />;
  }
  return <Animated.View {...props} style={styles} />;
}
