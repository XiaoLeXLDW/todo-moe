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
import { MoePageSheetHost, MoePageSheetPortal, usePageForeground, usePageSheetStack, type PageSheetEntry } from './MoePageSheetHost';
import { requestMotionFrames } from './frame-rate';
import { MOE_VISUAL } from './visual-system';
import { ToastDockProvider } from './ToastDock';

type Retain = (retained: boolean) => void;
const Presence = createContext<{ visible: boolean; retain?: Retain } | null>(null);
// A nested picker owns a separate Android window. The parent's pointerEvents
// cannot disable it while a closing editor is holding its last visible frame.
const WindowActive = createContext(true);
export const useMoeWindowActive = () => useContext(WindowActive);
const Progress = createContext<SharedValue<number> | null>(null);
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const SHOW_TIMEOUT_MS = 360;
type ShowSignal = RefObject<(() => void) | null>;

// Blend cubic and quartic ease-out. The initial slope is 3.5 (~97 dp on
// an 869 dp screen at 120 Hz), with zero velocity and acceleration at rest.
function pageEase(t: number) {
  'worklet';
  const remaining = 1 - t;
  return 1 - remaining * remaining * remaining * (1 - 0.5 * t);
}

const PAGE_MS = 250;
const FIRST_TICK = 1000 / 120 / PAGE_MS;
const FIRST_POSITION = pageEase(FIRST_TICK);
function pageContinuation(t: number) {
  'worklet';
  return (pageEase(FIRST_TICK + (1 - FIRST_TICK) * t) - FIRST_POSITION) / (1 - FIRST_POSITION);
}

function PageSurface({ progress, show, children }: {
  progress: SharedValue<number>; show?: ShowSignal; children: ReactNode;
}) {
  const { height } = useWindowDimensions();
  const { bg } = useThemeColors();
  const scrim = useAnimatedStyle(() => ({ opacity: progress.value }));
  const slide = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - progress.value) * height }] }));
  return (
    <>
      <Animated.View testID="moe-page-scrim" pointerEvents="none"
        style={[StyleSheet.absoluteFillObject, { backgroundColor: 'rgba(0,0,0,0.48)' }, scrim]} />
      <Animated.View testID="moe-page-surface" onLayout={show ? () => show.current?.() : undefined} style={[{
        flex: 1, overflow: 'hidden', backgroundColor: bg,
        borderTopLeftRadius: 24, borderTopRightRadius: 24,
      }, slide]}>
        {children}
      </Animated.View>
    </>
  );
}

function DialogSurface({ opacity, children }: { opacity: SharedValue<number>; children: ReactNode }) {
  const layerStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return <Animated.View style={[{ flex: 1 }, layerStyle]}>{children}</Animated.View>;
}

// Closing can clear the draft/title in the same commit. Only retain the last
// visible children, never a second native window or a second copy of the draft.
export const MoeModalContent = memo(
  function MoeModalContent({ children }: { children: ReactNode; visible: boolean }) { return <>{children}</>; },
  (prev, next) => !next.visible || prev.children === next.children,
);

/** For owners that conditionally mount a dialog. A native date picker, for
 * example, never registers a MoeModal and therefore unmounts immediately. */
export function MoeModalPresence({ children, visible: controlled, freezeOnExit = false, pageEntry }: {
  children: ReactNode;
  visible?: boolean;
  freezeOnExit?: boolean;
  pageEntry?: PageSheetEntry;
}) {
  const [held, retain] = useState(false);
  const parent = useContext(Presence);
  const visible = parent?.visible !== false && (controlled ?? (Array.isArray(children) ? children.some(Boolean) : Boolean(children)));
  // A reopen before exit completes must not reuse a closing controller
  // (e.g. the inbox session that already consumed its final task).
  const generation = useRef(0);
  useLayoutEffect(() => {
    if (freezeOnExit && !visible) generation.current++;
  }, [freezeOnExit, visible]);
  // A direct entry already owns its lifetime until MoeModal dismisses it.
  // It needs no additional layout-effect update on the first frame.
  if (!visible && !held && !pageEntry) return null;
  return (
    <Presence.Provider value={{ visible, retain: pageEntry ? undefined : retain }}>
      {/* The owner can signal exit to MoeModal through context without
          rendering the entire session with an empty draft. */}
      <MoeModalContent visible={visible || (controlled !== undefined && !freezeOnExit)}>
        {freezeOnExit ? <React.Fragment key={generation.current}>{children}</React.Fragment> : children}
      </MoeModalContent>
    </Presence.Provider>
  );
}

function MotionLayer({ children, visible, retain, retainOwner, page, live, show, onDidEnter, inWindow, directPage }: {
  children: ReactNode;
  visible: boolean;
  retain: Retain;
  retainOwner?: Retain;
  page: boolean;
  inWindow: boolean;
  directPage: boolean;
  live: boolean;
  show: ShowSignal;
  onDidEnter?: () => void;
}) {
  const reduced = useReducedMotion();
  const entered = useRef(false);
  const didEnter = useRef(onDidEnter);
  useLayoutEffect(() => { didEnter.current = onDidEnter; }, [onDidEnter]);
  const settled = useRef(false);
  const progress = useSharedValue(reduced ? 1 : directPage ? FIRST_POSITION : 0);
  const opacity = useSharedValue(reduced ? 1 : 0);

  useLayoutEffect(() => () => retainOwner?.(false), [retainOwner]);
  useLayoutEffect(() => {
    if (visible && settled.current) return;
    settled.current = false;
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
        settled.current = true;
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
      const firstLayout = directPage && !entered.current;
      let started = false;
      const enter = () => {
        if (!current || started) return;
        started = true;
        clearPending();
        entered.current = true;
        if (!firstLayout) requestMotionFrames(400);
        if (process.env.NODE_ENV === 'test') {
          settle();
        } else if (page) {
          const timing = firstLayout
            ? { duration: PAGE_MS * (1 - FIRST_TICK), easing: pageContinuation }
            : { duration: PAGE_MS, easing: pageEase };
          progress.value = withTiming(1, timing, (finished) => {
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
      if (firstLayout && process.env.NODE_ENV !== 'test') {
        // The initial Fabric tree is already one tick on screen. Continue
        // from exactly that pose once it has layout, so the clock cannot
        // run ahead while the page is still mounting. No JS frame hold.
        requestMotionFrames(400);
        show.current = enter;
        fallback = setTimeout(enter, 80);
      } else if (!inWindow && Platform.OS === 'android' && process.env.NODE_ENV !== 'test' && !entered.current) {
        // Only a new native Dialog needs to wait for its window. An in-window
        // page already has a surface and can start during this layout pass.
        show.current = () => {
          show.current = null;
          frame = requestAnimationFrame(enter);
        };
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
  }, [directPage, inWindow, opacity, page, progress, reduced, retain, retainOwner, show, visible]);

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
      {page ? <PageSurface progress={progress} show={directPage ? show : undefined}>
        {content}
      </PageSurface>
        : <DialogSurface opacity={opacity}>{content}</DialogSurface>}
    </View>
  );
}

type MoeModalProps = Omit<ModalProps, 'animationType' | 'onRequestClose'> & { live?: boolean; onDidEnter?: () => void } & (
  | { page: true; pageEntry?: PageSheetEntry; onRequestClose?: () => void }
  | { page?: false; pageEntry?: never; onRequestClose?: ModalProps['onRequestClose'] }
);

/** Full pages share their window. Secondary pickers retain their native
 * keyboard/back behavior and always appear above the containing page. */
export function MoeModal(options: MoeModalProps) {
  const { children, visible = true, page = false, pageEntry, live = false, onDidEnter, ...props } = options;
  const stack = usePageSheetStack();
  const nativeBack = useRef<(() => boolean) | null>(null);
  const owner = useContext(Presence);
  const parentActive = useContext(WindowActive);
  const show = useRef<(() => void) | null>(null);
  const transparentPage = page && Platform.OS === 'android';
  const inWindow = transparentPage && !!stack;
  // Android Dialog is a separate window: display:none on an unfocused
  // page cannot hide it. Suspend only the child Dialog, never its page.
  const foreground = usePageForeground();
  const suspended = !inWindow && !foreground;
  const active = !suspended && parentActive && visible && owner?.visible !== false;
  // Retain the outgoing content without a layout-effect commit on every open.
  const [held, retain] = useState(active);
  if (active && !held) retain(true);
  if (suspended && held) retain(false);
  const presented = !suspended && (active || held);
  const closePage = options.page && active ? options.onRequestClose : undefined;
  useLayoutEffect(() => {
    if (!pageEntry) return;
    pageEntry.back.current = closePage;
    if (!presented) pageEntry.dismiss();
    return () => { pageEntry.back.current = undefined; };
  }, [closePage, pageEntry, presented]);
  const layer = presented && (
    <MotionLayer visible={active} retain={retain} retainOwner={owner?.retain} page={page} live={live} directPage={inWindow && !!pageEntry}
      show={show} onDidEnter={onDidEnter} inWindow={inWindow}>
      {children}
    </MotionLayer>
  );
  if (options.page && inWindow) {
    if (pageEntry) return layer;
    return presented ? (
      <MoePageSheetPortal close={closePage} onShow={active ? props.onShow : undefined}>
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
