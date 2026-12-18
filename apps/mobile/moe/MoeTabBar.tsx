import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CommonActions, useIsFocused, type ParamListBase } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { CalendarDays, Folder, Inbox, Mic, Plus } from 'lucide-react-native';
import { AppState, Keyboard, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { runOnUISync } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Task } from '@mindwtr/core';
import { AppPressable } from '../components/app-pressable';
import { useLanguage } from '../contexts/language-context';
import { useThemeColors } from '../hooks/use-theme-colors';
import { useThemeTokens } from '../hooks/use-theme-tokens';
import { useReducedMotion } from '../hooks/use-reduced-motion';
import { GlassSurface, glassCapabilities } from './glass/GlassSurface';
import { NativeLiquidTabBar } from './glass/NativeLiquidTabBar';
import { useMoePreferences } from './preferences';
import { moeHaptic } from './haptics';
import { MOE_TABS, moeTabLabel } from './navigation';
import { MOE_VISUAL } from './visual-system';
import { cubicRelease } from './completion-motion';
import { requestMotionFrames } from './frame-rate';
import { useHasOpenPageSheet } from './MoePageSheetHost';
import { useTabHasSelection } from './MoeSelectionChrome';
import { clampLensCenter, lensSlotAt, lensSlotCenter } from './tab-lens';

type Props = BottomTabBarProps & {
  tabBarBottomInset: number;
  openQuickCapture: (options?: { initialProps?: Partial<Task>; autoRecord?: boolean }) => void;
  closeMoreSheet: () => void;
  defaultAutoRecord: boolean;
  captureVisible?: boolean;
};
const BAR = MOE_VISUAL.bar;
const SPRING = MOE_VISUAL.motion.lensSpring;
const TAB_COUNT = MOE_TABS.length;

function useTabsCovered(navigation: BottomTabBarProps['navigation'], reduced: boolean) {
  const focused = useIsFocused();
  const stack = navigation.getParent<NativeStackNavigationProp<ParamListBase> | undefined>();
  const [covered, setCovered] = useState(!focused);
  // Focus returns before the native pop has finished. Keep the last backdrop
  // through the slide, including a direct link that started above the tabs.
  useEffect(() => {
    if (!stack || Platform.OS !== 'android') return;
    const start = stack.addListener('transitionStart', ({ data }) => {
      if (data.closing) setCovered(true);
    });
    const end = stack.addListener('transitionEnd', ({ data }) => {
      if (!data.closing) setCovered(false);
    });
    return () => { start(); end(); };
  }, [stack]);
  useEffect(() => {
    if (!focused || !covered || !stack || Platform.OS !== 'android') return;
    // A cancelled transition or a frozen route can miss onAppear. Never
    // leave the refocused tabs permanently disabled in that case.
    const timeout = setTimeout(() => setCovered(false), 500);
    return () => clearTimeout(timeout);
  }, [covered, focused, stack]);
  return !focused || (Platform.OS === 'android' && !!stack && !reduced && covered);
}

export function MoeTabBar({ state, navigation, tabBarBottomInset, openQuickCapture, closeMoreSheet, defaultAutoRecord, captureVisible = false }: Props) {
  const tc = useThemeColors();
  const safeArea = useSafeAreaInsets();
  const { isDark } = useThemeTokens();
  const { language, t } = useLanguage();
  const chinese = language.startsWith('zh');
  const preferences = useMoePreferences();
  const reduced = useReducedMotion();
  const materialLens = preferences.glass === 'liquid' && !reduced && glassCapabilities().liquid;
  const longPress = useRef(false);
  const [keyboardVisible, setKeyboardVisible] = useState(() => Keyboard.isVisible?.() ?? false);
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const [measuredWidth, setMeasuredWidth] = useState(1);
  const previousWidth = useRef(1);
  const [selectionRevision, setSelectionRevision] = useState(0);
  const selectionVisible = useTabHasSelection(state.routes[state.index]?.key);
  const unavailable = keyboardVisible || captureVisible || selectionVisible || !appActive;
  const pageSheetOpen = useHasOpenPageSheet();
  const covered = useTabsCovered(navigation, reduced);
  const retainBackdrop = pageSheetOpen || covered;
  const samplingEnabled = !unavailable && !retainBackdrop;
  const disabled = unavailable || covered;
  const selectedIndex = Math.max(0, MOE_TABS.findIndex((name) => name === state.routes[state.index]?.name));
  const width = useSharedValue(1);
  const center = useSharedValue(lensSlotCenter(selectedIndex, 1, TAB_COUNT, BAR.inset));
  const lensWidth = useSharedValue(1 / TAB_COUNT);
  const capturePress = useSharedValue(0);
  const captureCenter = useSharedValue(0.5);
  const captureWidth = useSharedValue(0.94);
  const captureVelocity = useSharedValue(0);
  const captureLens = useMemo(() => ({ center: captureCenter, width: captureWidth, height: 0.94,
    press: capturePress, velocity: captureVelocity }), [captureCenter, captureWidth, capturePress, captureVelocity]);
  const press = useSharedValue(0);
  const velocity = useSharedValue(0);
  const selected = useSharedValue(selectedIndex);
  const dragging = useSharedValue(false);
  const suppressTap = useSharedValue(false);
  const hidden = useSharedValue(Number(unavailable));
  const wasUnavailable = useRef(unavailable);

  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setKeyboardVisible(true));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setKeyboardVisible(false));
    const app = AppState.addEventListener('change', (next) => {
      if (next === 'active') setKeyboardVisible(Keyboard.isVisible?.() ?? false);
      setAppActive(next === 'active');
    });
    return () => { show.remove(); hide.remove(); app.remove(); };
  }, []);

  useLayoutEffect(() => {
    const resized = previousWidth.current !== measuredWidth;
    previousWidth.current = measuredWidth;
    width.value = measuredWidth;
    lensWidth.value = Math.max(1, (measuredWidth - 2 * BAR.inset) / TAB_COUNT) / Math.max(1, measuredWidth);
    selected.value = selectedIndex;
    dragging.value = false;
    velocity.value = 0;
    const destination = lensSlotCenter(selectedIndex, measuredWidth, TAB_COUNT, BAR.inset);
    center.value = reduced || resized ? destination : withSpring(destination, SPRING);
  }, [center, dragging, lensWidth, measuredWidth, reduced, selected, selectedIndex, velocity, width]);

  useEffect(() => {
    dragging.value = false;
    press.value = 0;
    velocity.value = 0;
    const destination = lensSlotCenter(selected.value, width.value, TAB_COUNT, BAR.inset);
    center.value = reduced || unavailable ? destination : withSpring(destination, SPRING);
    if (reduced || unavailable) capturePress.value = 0;
    if (!reduced && appActive && wasUnavailable.current !== unavailable) requestMotionFrames(MOE_VISUAL.motion.keyboardMs);
    wasUnavailable.current = unavailable;
    hidden.value = reduced || !appActive ? Number(unavailable) :
      withTiming(Number(unavailable), { duration: MOE_VISUAL.motion.keyboardMs, easing: cubicRelease });
  }, [appActive, capturePress, center, dragging, hidden, press, reduced, selected, unavailable, velocity, width]);

  const selectTab = useCallback((index: number) => {
    const name = MOE_TABS[index];
    const route = state.routes.find((item) => item.name === name);
    if (!route) return;
    const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
    if (event.defaultPrevented) {
      const destination = lensSlotCenter(selectedIndex, measuredWidth, TAB_COUNT, BAR.inset);
      center.value = reduced ? destination : withSpring(destination, SPRING);
      return;
    }
    closeMoreSheet();
    if (state.routes[state.index]?.key === route.key) return;
    moeHaptic('tabSelected');
    navigation.dispatch({ ...CommonActions.navigate(route), target: state.key });
  }, [center, closeMoreSheet, measuredWidth, navigation, reduced, selectedIndex, state]);

  const pan = useMemo(() => Gesture.Pan()
    .enabled(!disabled && measuredWidth > 1)
    .activeOffsetX([-8, 8])
    .failOffsetY([-16, 16])
    .onStart(() => {
      if (!reduced) runOnJS(requestMotionFrames)(600);
      dragging.value = true;
      suppressTap.value = true;
      press.value = reduced ? 0 : withTiming(1, { duration: MOE_VISUAL.motion.pressMs });
    })
    .onUpdate((event) => {
      if (!dragging.value) return;
      if (!reduced) center.value = clampLensCenter(event.x, width.value, TAB_COUNT, BAR.inset);
      velocity.value = reduced ? 0 : Math.max(-3, Math.min(3, event.velocityX / width.value));
    })
    .onEnd((event, succeeded) => {
      if (!succeeded || !dragging.value) return;
      const index = lensSlotAt(event.x, width.value, TAB_COUNT, BAR.inset);
      const destination = lensSlotCenter(index, width.value, TAB_COUNT, BAR.inset);
      center.value = reduced ? destination : withSpring(destination, SPRING);
      runOnJS(selectTab)(index);
    })
    .onFinalize((_event, succeeded) => {
      if (!succeeded) {
        const destination = lensSlotCenter(selected.value, width.value, TAB_COUNT, BAR.inset);
        center.value = reduced ? destination : withSpring(destination, SPRING);
      }
      dragging.value = false;
      press.value = reduced ? 0 : withTiming(0, { duration: MOE_VISUAL.motion.settleMs });
      velocity.value = reduced ? 0 : withSpring(0, SPRING);
    }), [center, disabled, dragging, measuredWidth, press, reduced, selectTab, selected, suppressTap, velocity, width]);

  const captureIconStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${reduced ? 0 : -12 * capturePress.value}deg` },
      { scale: reduced ? 1 : 1 - 0.09 * capturePress.value }],
  }));
  const shellStyle = useAnimatedStyle(() => ({
    opacity: 1 - hidden.value,
    transform: [{ translateY: reduced ? 0 : hidden.value * (BAR.height + tabBarBottomInset + 24) }],
  }));
  const lensStyle = useAnimatedStyle(() => ({
    width: lensWidth.value * width.value,
    transform: [
      { translateX: center.value * width.value - lensWidth.value * width.value / 2 },
      { scaleX: reduced ? 1 : 1 + Math.min(0.10, Math.abs(velocity.value) * 0.025) + (materialLens ? 0 : press.value * 0.025) },
      { scaleY: reduced || materialLens ? 1 : 1 - Math.min(0.045, Math.abs(velocity.value) * 0.012) + press.value * 0.015 },
    ],
  }));
  const lens = useMemo(() => ({ center, width: lensWidth, press, velocity, height: (BAR.height - BAR.inset * 2) / BAR.height }), [center, lensWidth, press, velocity]);
  const capture = (audio: boolean) => { closeMoreSheet(); moeHaptic(); openQuickCapture({ autoRecord: audio }); };

  return (
    <View pointerEvents="box-none" style={[styles.container, {
      paddingBottom: BAR.bottomGap + tabBarBottomInset, paddingLeft: Math.max(MOE_VISUAL.pageGutter, safeArea.left), paddingRight: Math.max(MOE_VISUAL.pageGutter, safeArea.right),
    }]}>
      <Animated.View style={[styles.shell, shellStyle]} pointerEvents={disabled ? 'none' : 'auto'}
        accessibilityElementsHidden={disabled} importantForAccessibility={disabled ? 'no-hide-descendants' : 'auto'}>
        {NativeLiquidTabBar ? (
          <NativeLiquidTabBar labels={MOE_TABS.map(name => moeTabLabel(name, chinese))}
            selectedIndex={selectedIndex} selectionRevision={selectionRevision} dark={isDark} accentColor={tc.tint}
            surfaceColor={tc.cardBg} contentColor={tc.text}
            mode={preferences.glass} reducedMotion={reduced} samplingEnabled={samplingEnabled} retainBackdrop={retainBackdrop}
            style={styles.barFrame}
            onSelect={({ nativeEvent }) => {
              if (!disabled && Number.isInteger(nativeEvent.index)
                  && nativeEvent.index >= 0 && nativeEvent.index < TAB_COUNT) {
                selectTab(nativeEvent.index);
                setSelectionRevision(revision => revision + 1);
              }
            }} />
        ) : <GestureDetector gesture={pan}>
          <View testID="moe-tab-gesture-surface" style={styles.barFrame} onLayout={(event) => setMeasuredWidth(event.nativeEvent.layout.width)} collapsable={false}>
            <GlassSurface mode={preferences.glass} dark={isDark} reducedMotion={reduced} samplingEnabled={samplingEnabled} retainBackdrop={retainBackdrop}
              cornerRadius={BAR.height / 2} lens={lens} style={styles.glass}>
              <Animated.View pointerEvents="none" style={[styles.lens, lensStyle, {
                backgroundColor: materialLens ? 'transparent' : (isDark ? '#FFFFFF18' : '#515CC714'),
                borderColor: materialLens ? 'transparent' : isDark ? '#FFFFFF1C' : '#FFFFFF80',
              }]} />
              <View style={styles.tabs}>
                {MOE_TABS.map((name, index) => {
                  const route = state.routes.find((item) => item.name === name);
                  if (!route) return null;
                  const focused = state.routes[state.index]?.key === route.key;
                  const Icon = name === 'focus' ? CalendarDays : name === 'projects' ? Folder : Inbox;
                  return (
                    <Pressable key={name} unstable_pressDelay={0} accessibilityRole="tab" accessibilityState={{ selected: focused }} accessibilityLabel={moeTabLabel(name, chinese)}
                      accessibilityActions={[{ name: 'activate' }]}
                      onAccessibilityAction={({ nativeEvent }) => { if (nativeEvent.actionName === 'activate') selectTab(index); }}
                      testID={`moe-tab-${name}`} style={styles.tab}
                      onPressIn={() => {
                        if (!reduced) requestMotionFrames(360);
                        // Pressability may deliver press-in and press in one JS turn.
                        // Clear the previous pointer's gate on UI before press reads it.
                        runOnUISync((isDragging, blockedTap) => {
                          'worklet';
                          if (!isDragging.value) blockedTap.value = false;
                        }, dragging, suppressTap);
                        press.value = reduced ? 0 : withTiming(1, { duration: MOE_VISUAL.motion.pressMs, easing: cubicRelease });
                      }}
                      onPressOut={() => { if (!dragging.value) press.value = reduced ? 0 : withSpring(0, MOE_VISUAL.motion.controlSpring); }}
                      onPress={() => { if (!suppressTap.value) selectTab(index); }}
                      onLongPress={() => navigation.emit({ type: 'tabLongPress', target: route.key })}>
                      <Icon size={22} strokeWidth={focused ? 2.5 : 2.15} opacity={focused ? 1 : 0.78} color={focused ? tc.tint : tc.secondaryText} />
                      <Text numberOfLines={1} maxFontSizeMultiplier={1.35} style={[styles.label, { color: focused ? tc.tint : tc.secondaryText }]}>{moeTabLabel(name, chinese)}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </GlassSurface>
          </View>
        </GestureDetector>}
        <AppPressable accessibilityRole="button"
          accessibilityLabel={defaultAutoRecord ? t('quickAdd.audioCaptureLabel') : t('nav.addTask')}
          accessibilityHint={defaultAutoRecord ? t('quickAdd.holdForText') : t('quickAdd.holdForVoice')}
          testID="moe-capture" style={[styles.capture, { shadowColor: tc.tint }]}
          onPressIn={() => {
            longPress.current = false;
            capturePress.value = reduced ? 0 : withTiming(1, { duration: MOE_VISUAL.motion.pressMs, easing: cubicRelease });
          }}
          onPressOut={() => { capturePress.value = reduced ? 0 : withSpring(0, MOE_VISUAL.motion.controlSpring); }}
          onPress={() => { if (!longPress.current) capture(defaultAutoRecord); }}
          onLongPress={() => { longPress.current = true; capture(!defaultAutoRecord); }}>
          <GlassSurface mode={preferences.glass} dark={isDark} reducedMotion={reduced} samplingEnabled={samplingEnabled} retainBackdrop={retainBackdrop}
            accent lens={captureLens} cornerRadius={BAR.captureSize / 2} style={styles.captureGlass}>
            <View pointerEvents="none" style={styles.captureRim} />
            <Animated.View pointerEvents="none" style={captureIconStyle}>{defaultAutoRecord
              ? <Mic size={26} strokeWidth={2.2} color={tc.onTint} />
              : <Plus size={28} strokeWidth={2.5} color={tc.onTint} />}</Animated.View>
          </GlassSurface>
        </AppPressable>
      </Animated.View>
    </View>
  );
}
const styles = StyleSheet.create({
  container: { position: 'absolute', bottom: 0, left: 0, right: 0, paddingTop: 8, alignItems: 'center' },
  shell: { width: '100%', maxWidth: BAR.maxWidth, flexDirection: 'row', gap: BAR.gap, alignItems: 'center' },
  barFrame: { flex: 1, height: BAR.height },
  glass: { flex: 1, height: BAR.height, borderRadius: BAR.height / 2, overflow: 'hidden' },
  tabs: { flex: 1, flexDirection: 'row', padding: BAR.inset },
  lens: { position: 'absolute', left: 0, top: BAR.inset, height: BAR.height - BAR.inset * 2, borderRadius: BAR.height / 2, borderWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', minWidth: 0 },
  label: { fontSize: 11, marginTop: 1, fontWeight: '500' },
  captureGlass: { width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' },
  captureRim: { ...StyleSheet.absoluteFillObject, margin: 1.5, borderRadius: BAR.captureSize / 2,
    borderWidth: 1, borderColor: '#FFFFFF14', borderTopColor: '#FFFFFF94', borderBottomColor: '#D8F6FF66' },
  capture: { height: BAR.captureSize, width: BAR.captureSize, borderRadius: BAR.captureSize / 2, alignItems: 'center', justifyContent: 'center',
    shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.26, shadowRadius: 10, elevation: 5 },
});
