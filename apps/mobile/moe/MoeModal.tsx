import React, {
  createContext, memo, useContext, useLayoutEffect, useRef, useState, type ReactNode, type RefObject,
} from 'react';
import {
  AppState, Modal, Platform, Pressable, StyleSheet, useWindowDimensions, View, type ModalProps, type PressableProps, type ViewProps,
} from 'react-native';
import Animated, {
  cancelAnimation, Easing, runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming, type SharedValue,
} from 'react-native-reanimated';

import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { useThemeColors } from '@/hooks/use-theme-colors';
import { MoePageSheetHost, MoePageSheetPortal, usePageSheetStack } from './MoePageSheetHost';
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
const SHOW_TIMEOUT_MS = 360;
type ShowSignal = RefObject<(() => void) | null>;

// Normalized critically damped step response. A single bounded clock moves
// the page and dims the list without ever compositing the two sets of text.
function pageEase(t: number) {
  'worklet';
  const x = 6.5 * t;
  return (1 - (1 + x) * Math.exp(-x)) / (1 - 7.5 * Math.exp(-6.5));
}

function PageSurface({ progress, settled, children }: { progress: SharedValue<number>; settled: boolean; children: ReactNode }) {
  const { height } = useWindowDimensions();
  const { bg } = useThemeColors();
  const scrim = useAnimatedStyle(() => ({ opacity: progress.value }));
  const slide = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - progress.value) * height }] }));
  return (
    <>
      <Animated.View testID="moe-page-scrim" pointerEvents="none"
        style={[StyleSheet.absoluteFillObject, { backgroundColor: 'rgba(0,0,0,0.48)' }, scrim]} />
      <Animated.View testID="moe-page-surface" style={[{
        flex: 1, overflow: 'hidden', backgroundColor: bg,
        borderTopLeftRadius: settled ? 0 : 24, borderTopRightRadius: settled ? 0 : 24,
      }, slide]}>
        {children}
      </Animated.View>
    </>
  );
}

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

function MotionLayer({ children, visible, retain, retainOwner, page, live, show, onDidEnter, inWindow }: {
  children: ReactNode;
  visible: boolean;
  retain: Retain;
  retainOwner?: Retain;
  page: boolean;
  inWindow: boolean;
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
  const progress = useSharedValue(reduced ? 1 : 0);
  const opacity = useSharedValue(reduced ? 1 : 0);
  const layerStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));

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
      let started = false;
      const enter = () => {
        if (!current || started) return;
        started = true;
        clearPending();
        entered.current = true;
        requestMotionFrames(400);
        if (process.env.NODE_ENV === 'test') {
          settle();
        } else if (page) {
          progress.value = withTiming(1, { duration: 280, easing: pageEase }, (finished) => {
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
        // Commit the offscreen page before starting its clock. Dialogs first
        // wait for the native window, then use the same one-frame warmup.
        const schedule = () => {
          show.current = null;
          frame = requestAnimationFrame(enter);
        };
        if (inWindow && page) schedule();
        else show.current = schedule;
        fallback = setTimeout(enter, SHOW_TIMEOUT_MS);
      } else enter();
    } else {
      const duration = page ? 210 : MOE_VISUAL.motion.exitMs;
      requestMotionFrames(duration);
      const exit = { duration, easing: Easing.quad };
      if (!page) opacity.value = withTiming(0, exit);
      progress.value = withTiming(0, exit, (finished) => {
        if (finished) runOnJS(finish)();
      });
      // A paused UI scheduler must never leave a transparent native dialog
      // intercepting Back. Stale completions cannot dismiss a reopened window.
      fallback = setTimeout(finish, duration + 110);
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
  }, [inWindow, opacity, page, progress, reduced, retain, retainOwner, settled, show, visible]);

  const content = (
    <Presence.Provider value={null}>
      <Progress.Provider value={page || reduced ? null : progress}>
        <WindowActive.Provider value={visible}>
          <ToastDockProvider>
            <MoeModalContent visible={live || visible}>{children}</MoeModalContent>
          </ToastDockProvider>
        </WindowActive.Provider>
      </Progress.Provider>
    </Presence.Provider>
  );
  return (
    <View
      style={{ flex: 1 }}
      pointerEvents={visible ? 'auto' : 'none'}
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
    >
      {page ? <PageSurface progress={progress} settled={settled}>{content}</PageSurface>
        : <Animated.View style={[{ flex: 1 }, layerStyle]}>{content}</Animated.View>}
    </View>
  );
}

type MoeModalProps = Omit<ModalProps, 'animationType' | 'onRequestClose'> & { live?: boolean; onDidEnter?: () => void } & (
  | { page: true; onRequestClose?: () => void }
  | { page?: false; onRequestClose?: ModalProps['onRequestClose'] }
);

/** Full pages share their window. Secondary pickers retain their native
 * keyboard/back behavior and always appear above the containing page. */
export function MoeModal(options: MoeModalProps) {
  const { children, visible = true, page = false, live = false, onDidEnter, ...props } = options;
  const stack = usePageSheetStack();
  const nativeBack = useRef<(() => boolean) | null>(null);
  const owner = useContext(Presence);
  const parentActive = useContext(WindowActive);
  const show = useRef<(() => void) | null>(null);
  const active = parentActive && visible && owner?.visible !== false;
  // Retain the outgoing content without a layout-effect commit on every open.
  const [held, retain] = useState(active);
  if (active && !held) retain(true);
  const presented = active || held;
  const transparentPage = page && Platform.OS === 'android';
  const inWindow = transparentPage && !!stack;
  const layer = presented && (
    <MotionLayer visible={active} retain={retain} retainOwner={owner?.retain} page={page} live={live}
      show={show} onDidEnter={onDidEnter} inWindow={inWindow}>
      {children}
    </MotionLayer>
  );
  if (options.page && inWindow) {
    return presented ? (
      <MoePageSheetPortal close={active ? options.onRequestClose : undefined} onShow={active ? props.onShow : undefined}>
        {layer}
      </MoePageSheetPortal>
    ) : null;
  }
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
      onRequestClose={!active ? undefined : stack ? event => {
        if (!nativeBack.current?.()) props.onRequestClose?.(event);
      } : props.onRequestClose}
    >
      {stack && presented ? <MoePageSheetHost nativeBack={nativeBack}>{layer}</MoePageSheetHost> : layer}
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
