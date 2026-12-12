import React, {
  createContext, memo, useContext, useLayoutEffect, useState, type ReactNode,
} from 'react';
import {
  AppState, Modal, Platform, Pressable, type ModalProps, type PressableProps, type ViewProps,
} from 'react-native';
import Animated, {
  cancelAnimation, Easing, runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming, type SharedValue,
} from 'react-native-reanimated';

import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { requestMotionFrames } from './frame-rate';
import { ToastDockProvider } from './ToastDock';

type Retain = (retained: boolean) => void;
const Presence = createContext<{ visible: boolean; retain: Retain } | null>(null);
// A nested picker owns a separate Android window. The parent's pointerEvents
// cannot disable it while a closing editor is holding its last visible frame.
const WindowActive = createContext(true);
const Progress = createContext<SharedValue<number> | null>(null);
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const EXIT_MS = 118;

// Closing can clear the draft/title in the same commit. Only retain the last
// visible children, never a second native window or a second copy of the draft.
export const MoeModalContent = memo(
  function MoeModalContent({ children }: { children: ReactNode; visible: boolean }) { return <>{children}</>; },
  (prev, next) => !next.visible || prev.children === next.children,
);

/** For owners that conditionally mount a dialog. A native date picker, for
 * example, never registers a MoeModal and therefore unmounts immediately. */
export function MoeModalPresence({ children }: { children: ReactNode }) {
  const [held, retain] = useState(false);
  const visible = Array.isArray(children) ? children.some(Boolean) : Boolean(children);
  if (!visible && !held) return null;
  return (
    <Presence.Provider value={{ visible, retain }}>
      <MoeModalContent visible={visible}>{children}</MoeModalContent>
    </Presence.Provider>
  );
}

function MotionLayer({ children, visible, retain, retainOwner, page, live }: {
  children: ReactNode;
  visible: boolean;
  retain: Retain;
  retainOwner?: Retain;
  page: boolean;
  live: boolean;
}) {
  const reduced = useReducedMotion();
  const progress = useSharedValue(reduced ? 1 : 0);
  const opacity = useSharedValue(reduced ? 1 : 0);
  const layerStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: page && !reduced ? Math.max(0, 1 - progress.value) * 24 : 0 }],
  }));

  useLayoutEffect(() => () => retainOwner?.(false), [retainOwner]);
  useLayoutEffect(() => {
    let current = true;
    const finish = () => {
      if (!current || visible) return;
      current = false;
      retain(false);
      retainOwner?.(false);
    };
    const settle = () => {
      cancelAnimation(opacity);
      cancelAnimation(progress);
      progress.value = Number(visible);
      opacity.value = Number(visible);
      finish();
    };
    if (reduced || AppState.currentState === 'background' || AppState.currentState === 'inactive') {
      settle();
      return;
    }
    requestMotionFrames(visible ? 410 : EXIT_MS);
    if (visible) {
      retain(true);
      retainOwner?.(true);
      progress.value = withSpring(1, { stiffness: 475, damping: 26, mass: 0.8 });
      opacity.value = withTiming(1, { duration: 142, easing: Easing.out(Easing.quad) });
    } else {
      const exit = { duration: EXIT_MS, easing: Easing.quad };
      progress.value = withTiming(0, exit);
      opacity.value = withTiming(0, exit, (finished) => {
        if (finished) runOnJS(finish)();
      });
    }
    // A paused UI scheduler must never leave a transparent native dialog
    // intercepting Back. A queued completion from a previous exit is inert.
    const fallback = visible ? null : setTimeout(finish, EXIT_MS + 150);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') settle();
    });
    return () => {
      current = false;
      if (fallback !== null) clearTimeout(fallback);
      subscription.remove();
      cancelAnimation(opacity);
      cancelAnimation(progress);
    };
  }, [opacity, progress, reduced, retain, retainOwner, visible]);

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
      onShow={active ? props.onShow : undefined}
      onRequestClose={active ? props.onRequestClose : undefined}
    >
      {presented && (
        <MotionLayer visible={active} retain={retain} retainOwner={owner?.retain} page={page} live={live}>
          {children}
        </MotionLayer>
      )}
    </Modal>
  );
}

type PanelProps = { sheet?: boolean } & (
  | ({ pressable: true } & Omit<PressableProps, 'style' | 'children'> & Pick<ViewProps, 'style' | 'children'>)
  | ({ pressable?: false } & ViewProps)
);

export function MoeModalPanel({ sheet = false, style, ...props }: PanelProps) {
  const progress = useContext(Progress);
  const motion = useAnimatedStyle(() => {
    const remaining = 1 - (progress?.value ?? 1);
    return {
      transform: [
        { translateY: sheet ? Math.max(0, remaining) * 36 : 0 },
        { scale: 1 - remaining * (sheet ? 0.04 : 0.08) },
      ],
    };
  });
  const styles = [style, sheet && { transformOrigin: 'bottom' }, motion];
  if (props.pressable) {
    const { pressable: _, ...button } = props;
    return <AnimatedPressable {...button} style={styles} />;
  }
  return <Animated.View {...props} style={styles} />;
}
