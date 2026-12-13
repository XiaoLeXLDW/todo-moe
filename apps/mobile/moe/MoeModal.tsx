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
import { cubicRelease } from './completion-motion';
import { requestMotionFrames } from './frame-rate';
import { MOE_VISUAL } from './visual-system';
import { ToastDockProvider } from './ToastDock';

type Retain = (retained: boolean) => void;
const Presence = createContext<{ visible: boolean; retain: Retain } | null>(null);
// A nested picker owns a separate Android window. The parent's pointerEvents
// cannot disable it while a closing editor is holding its last visible frame.
const WindowActive = createContext(true);
const Progress = createContext<SharedValue<number> | null>(null);
const CacheTexture = createContext(false);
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

function MotionLayer({ children, visible, retain, retainOwner, page, live, show, onDidEnter }: {
  children: ReactNode;
  visible: boolean;
  retain: Retain;
  retainOwner?: Retain;
  page: boolean;
  live: boolean;
  show: ShowSignal;
  onDidEnter?: () => void;
}) {
  const reduced = useReducedMotion();
  const entered = useRef(false);
  const didEnter = useRef(onDidEnter);
  useLayoutEffect(() => { didEnter.current = onDidEnter; }, [onDidEnter]);
  const [settled, setSettled] = useState(false);
  if (!visible && settled) setSettled(false);
  const animating = Platform.OS === 'android' && !reduced && !settled;
  const progress = useSharedValue(reduced ? 1 : 0);
  const opacity = useSharedValue(reduced ? 1 : 0);
  const layerStyle = useAnimatedStyle(() => ({
    opacity: page ? progress.value : opacity.value,
    transform: page && !reduced ? [{ translateY: (1 - progress.value) * 52 }] : [],
  }));

  useLayoutEffect(() => () => retainOwner?.(false), [retainOwner]);
  useLayoutEffect(() => {
    if (visible && settled) return;
    let current = true;
    let frame: number | undefined;
    let fallback: ReturnType<typeof setTimeout> | undefined;
    const clearPending = () => {
      show.current = null;
      if (frame !== undefined) cancelAnimationFrame(frame);
      if (fallback !== undefined) clearTimeout(fallback);
    };
    const finish = () => {
      if (!current) return;
      current = false;
      clearPending();
      if (visible) {
        setSettled(true);
        didEnter.current?.();
        return;
      }
      retain(false);
      retainOwner?.(false);
    };
    const settle = () => {
      if (!current) return;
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
      retainOwner?.(true);
      const enter = () => {
        if (!current) return;
        clearPending();
        entered.current = true;
        requestMotionFrames(400);
        if (process.env.NODE_ENV === 'test') {
          settle();
        } else if (page) {
          // One bounded clock drives both translation and alpha.
          progress.value = withTiming(1, { duration: 210, easing: cubicRelease }, (finished) => {
            if (finished) runOnJS(finish)();
          });
        } else {
          // A panel may still be moving when the backdrop finishes fading.
          let remaining = 2;
          const finishTrack = () => { if (--remaining === 0) finish(); };
          progress.value = withSpring(1, MOE_VISUAL.motion.sheetSpring, (finished) => {
            if (finished) runOnJS(finishTrack)();
          });
          opacity.value = withTiming(1, { duration: 190, easing: Easing.out(Easing.quad) }, (finished) => {
            if (finished) runOnJS(finishTrack)();
          });
        }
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
      if (!page) opacity.value = withTiming(0, exit);
      progress.value = withTiming(0, exit, (finished) => {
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
  }, [opacity, page, progress, reduced, retain, retainOwner, settled, show, visible]);

  return (
    <Animated.View
      renderToHardwareTextureAndroid={animating}
      needsOffscreenAlphaCompositing={animating}
      style={[{ flex: 1 }, layerStyle]}
      pointerEvents={visible ? 'auto' : 'none'}
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
    >
      <Presence.Provider value={null}>
        <Progress.Provider value={page || reduced ? null : progress}>
          <WindowActive.Provider value={visible}>
            <CacheTexture.Provider value={animating}>
              <ToastDockProvider>
                <MoeModalContent visible={live || visible}>{children}</MoeModalContent>
              </ToastDockProvider>
            </CacheTexture.Provider>
          </WindowActive.Provider>
        </Progress.Provider>
      </Presence.Provider>
    </Animated.View>
  );
}

/** Keep Android's native back handling and keyboard window. The dim layer
 * fades in place while the card moves independently of its hit backdrop. */
export function MoeModal({
  children, visible = true, page = false, live = false, onDidEnter, ...props
}: Omit<ModalProps, 'animationType'> & { page?: boolean; live?: boolean; onDidEnter?: () => void }) {
  const owner = useContext(Presence);
  const parentActive = useContext(WindowActive);
  const show = useRef<(() => void) | null>(null);
  const active = parentActive && visible && owner?.visible !== false;
  // Retain the outgoing content without a layout-effect commit on every open.
  const [held, retain] = useState(active);
  if (active && !held) retain(true);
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
        <MotionLayer visible={active} retain={retain} retainOwner={owner?.retain} page={page} live={live}
          show={show} onDidEnter={onDidEnter}>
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
  const animating = useContext(CacheTexture);
  const texture = { renderToHardwareTextureAndroid: animating, needsOffscreenAlphaCompositing: animating };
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
    return <AnimatedPressable unstable_pressDelay={0} {...button} {...texture} style={styles} />;
  }
  return <Animated.View {...props} {...texture} style={styles} />;
}
