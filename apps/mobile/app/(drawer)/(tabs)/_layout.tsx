import { Link, Tabs, useFocusEffect, useRouter } from 'expo-router';
import { Search, Inbox, Calendar, Circle, ClipboardCheck, Folder, Menu, Settings, Target } from 'lucide-react-native';
import { Animated, Easing, PanResponder, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import React, { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { IconSymbol } from '@/components/ui/icon-symbol';
import { MobileAreaSwitcher } from '@/components/mobile-area-switcher';
import { useMobileAreaFilter } from '@/hooks/use-mobile-area-filter';
import { useMobileSyncBadge } from '@/hooks/use-mobile-sync-badge';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { useThemeColors } from '@/hooks/use-theme-colors';
import { MOBILE_HOME_TAB_ROUTE } from '@/lib/home-route';
import { addHardwareBackPressListener } from '@/lib/hardware-back';
import { useLanguage } from '../../../contexts/language-context';
import { QuickCaptureSheet } from '@/components/quick-capture-sheet';
import { beginCaptureProfile, endCaptureProfile } from '@/lib/capture-profiler';
import { QuickCaptureProvider, useQuickCapture, type QuickCaptureOptions } from '../../../contexts/quick-capture-context';
import { useToastBottomOffset } from '../../../contexts/toast-context';
import { getDefaultTaskAreaMode, useTaskStore, type SavedSearch, type Task } from '@mindwtr/core';
import {
  MOBILE_QUICK_ACCESS_STACK_ROUTE,
} from '@/lib/mobile-quick-access-view';
import { COMPACT_NAV_TEXT_MAX_SCALE } from '@/constants/text-scale';
import { AppPressable } from '@/components/app-pressable';
import { MOE_VISUAL } from '@/moe/visual-system';
import { GlassSurface } from '@/moe/glass/GlassSurface';
import { useMoePreferences } from '@/moe/preferences';
import { useThemeTokens } from '@/hooks/use-theme-tokens';
import { requestMotionFrames } from '@/moe/frame-rate';
import { MoeTabBar } from '@/moe/MoeTabBar';
import { MoeSelectionChromeProvider } from '@/moe/MoeSelectionChrome';
import { moeTabLabel, tabHeaderLayout } from '@/moe/navigation';
import { MoeTabScene } from '@/moe/MoeTabScene';
import { MOE_TAB_BOTTOM_PADDING, MOE_TAB_OCCUPIED, MoeTabInsetContext } from '@/moe/tab-insets';

type IconSymbolName = Parameters<typeof IconSymbol>[0]['name'];
type Translate = (key: string) => string;

type MoreDestination = {
  id: string;
  label: string;
  icon: IconSymbolName;
  iconColor: string;
  route: string;
};

function MoreSheetTile({
  item,
  onNavigate,
  tc,
}: {
  item: MoreDestination;
  onNavigate: (route: string) => void;
  tc: ReturnType<typeof useThemeColors>;
}) {
  return (
    <AppPressable
      accessibilityRole="button"
      accessibilityLabel={item.label}
      onPress={() => onNavigate(item.route)}
      style={({ pressed }) => [
        styles.moreTile,
        {
          backgroundColor: pressed ? tc.filterBg : tc.cardBg,
          borderColor: tc.border,
        },
      ]}
    >
      <View style={[styles.moreTileIcon, { backgroundColor: item.iconColor + '24' }]}>
        <IconSymbol name={item.icon} size={24} color={item.iconColor} />
      </View>
      <Text
        style={[styles.moreTileLabel, { color: tc.text }]}
        numberOfLines={2}
        adjustsFontSizeToFit
        minimumFontScale={0.78}
        maxFontSizeMultiplier={COMPACT_NAV_TEXT_MAX_SCALE}
      >
        {item.label}
      </Text>
    </AppPressable>
  );
}

function MoreSheetCompactItem({
  itemStyle,
  item,
  onNavigate,
  tc,
}: {
  itemStyle?: ViewStyle;
  item: MoreDestination;
  onNavigate: (route: string) => void;
  tc: ReturnType<typeof useThemeColors>;
}) {
  return (
    <AppPressable
      accessibilityRole="button"
      accessibilityLabel={item.label}
      onPress={() => onNavigate(item.route)}
      style={({ pressed }) => [
        styles.moreCompactItem,
        itemStyle,
        { backgroundColor: pressed ? tc.filterBg : 'transparent' },
      ]}
    >
      <IconSymbol name={item.icon} size={18} color={item.iconColor} />
      <Text
        style={[styles.moreCompactLabel, { color: tc.secondaryText }]}
        numberOfLines={2}
        adjustsFontSizeToFit
        minimumFontScale={0.72}
        maxFontSizeMultiplier={1}
      >
        {item.label}
      </Text>
    </AppPressable>
  );
}

function MoreNavigationSheet({
  closeRequestId,
  onClose,
  savedSearches,
  t,
  tabBarHeight,
  tc,
}: {
  closeRequestId: number;
  onClose: (route?: string) => void;
  savedSearches: SavedSearch[];
  t: Translate;
  tabBarHeight: number;
  tc: ReturnType<typeof useThemeColors>;
}) {
  const reducedMotion = useReducedMotion();
  const { glass } = useMoePreferences();
  const { isDark } = useThemeTokens();
  const { width } = useWindowDimensions();
  const { left, right, top } = useSafeAreaInsets();
  const sideInset = Math.max(left, right);
  const narrow = width - 2 * sideInset < 376;
  const hiddenTranslateY = 88;
  const [sheetTranslateY] = useState(() => new Animated.Value(reducedMotion ? 0 : hiddenTranslateY));
  const lastCloseRequestIdRef = useRef(closeRequestId);
  const closing = useRef(false);
  const destination = useRef<string | undefined>(undefined);
  const mounted = useRef(true);
  const iconColors = {
    board: '#4F8CF7',
    calendar: '#35B8B1',
    projects: '#10B981',
    contexts: '#8B5CF6',
    waiting: isDark ? '#F2B705' : '#A86A07',
    someday: '#6366F1',
    saved: '#4F8CF7',
  };

  const animateClosed = useCallback((route?: string) => {
    if (closing.current) {
      // Back or a tab change supersedes a pending destination. Ignore double taps.
      if (!route) destination.current = undefined;
      return;
    }
    closing.current = true;
    destination.current = route;
    if (reducedMotion) {
      onClose(route);
      return;
    }
    requestMotionFrames(150);
    Animated.timing(sheetTranslateY, {
      toValue: hiddenTranslateY,
      duration: 150, easing: Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(result => {
      if (!mounted.current) return;
      if (result?.finished !== false) onClose(destination.current);
      else closing.current = false;
    });
  }, [hiddenTranslateY, onClose, reducedMotion, sheetTranslateY]);
  const restoreOpenPosition = useCallback(() => {
    if (closing.current) return;
    if (reducedMotion) {
      sheetTranslateY.setValue(0);
      return;
    }
    requestMotionFrames(370);
    Animated.spring(sheetTranslateY, {
      toValue: 0, ...MOE_VISUAL.motion.sheetSpring,
      useNativeDriver: true,
    }).start();
  }, [reducedMotion, sheetTranslateY]);
  const closeSheet = useCallback(() => {
    animateClosed();
  }, [animateClosed]);
  const settleSheetGesture = useCallback((gestureState: { dy: number; vy: number }) => {
    if (gestureState.dy > 72 || (gestureState.dy > 24 && gestureState.vy > 0.75)) {
      closeSheet();
      return;
    }
    restoreOpenPosition();
  }, [closeSheet, restoreOpenPosition]);
  const sheetPanResponder = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_event, gestureState) => (
      !closing.current && gestureState.dy > 12
      && gestureState.dy > Math.abs(gestureState.dx)
    ),
    onPanResponderMove: (_event, gestureState) => {
      if (!reducedMotion && !closing.current) sheetTranslateY.setValue(hiddenTranslateY * (1 - Math.exp(-Math.max(0, gestureState.dy) / 95)));
    },
    onPanResponderRelease: (_event, gestureState) => settleSheetGesture(gestureState),
    onPanResponderTerminate: restoreOpenPosition,
  }), [hiddenTranslateY, reducedMotion, restoreOpenPosition, settleSheetGesture, sheetTranslateY]);

  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      sheetTranslateY.stopAnimation();
    };
  }, [sheetTranslateY]);
  useLayoutEffect(restoreOpenPosition, [restoreOpenPosition]);

  useFocusEffect(useCallback(() => {
    const subscription = addHardwareBackPressListener(() => {
      closeSheet();
      return true;
    });
    return () => {
      destination.current = undefined;
      subscription.remove();
    };
  }, [closeSheet]));

  useLayoutEffect(() => {
    if (lastCloseRequestIdRef.current === closeRequestId) return;
    lastCloseRequestIdRef.current = closeRequestId;
    animateClosed();
  }, [animateClosed, closeRequestId]);

  const primaryItems: MoreDestination[] = [
    { id: 'waiting', label: t('nav.waiting'), icon: 'pause.circle.fill', iconColor: iconColors.waiting, route: '/waiting' },
    { id: 'board', label: t('nav.board'), icon: 'square.grid.2x2.fill', iconColor: iconColors.board, route: '/board' },
    { id: 'projects', label: t('nav.projects'), icon: 'folder.fill', iconColor: iconColors.projects, route: '/(drawer)/(tabs)/projects' },
    { id: 'someday', label: t('nav.someday'), icon: 'arrow.up.circle.fill', iconColor: iconColors.someday, route: '/someday' },
    { id: 'contexts', label: t('nav.contexts'), icon: 'circle', iconColor: iconColors.contexts, route: MOBILE_QUICK_ACCESS_STACK_ROUTE.contexts },
    { id: 'calendar', label: t('nav.calendar'), icon: 'calendar', iconColor: iconColors.calendar, route: MOBILE_QUICK_ACCESS_STACK_ROUTE.calendar },
  ];
  const secondaryItems: MoreDestination[] = [
    { id: 'done', label: t('nav.done'), icon: 'checkmark.circle.fill', iconColor: tc.secondaryText, route: '/done' },
    { id: 'reference', label: t('nav.reference'), icon: 'book.closed.fill', iconColor: tc.secondaryText, route: '/reference' },
    { id: 'review', label: t('nav.review'), icon: 'clipboard.fill', iconColor: tc.secondaryText, route: MOBILE_QUICK_ACCESS_STACK_ROUTE.review },
    { id: 'archived', label: t('nav.archived'), icon: 'archivebox.fill', iconColor: tc.secondaryText, route: '/archived' },
    { id: 'trash', label: t('nav.trash'), icon: 'trash.fill', iconColor: tc.secondaryText, route: '/trash' },
    { id: 'settings', label: t('nav.settings'), icon: 'gearshape.fill', iconColor: tc.secondaryText, route: '/settings' },
  ];

  return (
    <>
      <View pointerEvents="box-none" style={[styles.moreOverlayContainer, { bottom: tabBarHeight, top }]}>
        <Animated.View style={[styles.moreBackdrop, { opacity: sheetTranslateY.interpolate({
          inputRange: [0, hiddenTranslateY], outputRange: [1, 0], extrapolate: 'clamp',
        }) }]} pointerEvents="none" />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.close')}
          style={StyleSheet.absoluteFill}
          onPress={closeSheet}
        />
        <Animated.View
          accessibilityRole="menu"
          style={[
            styles.moreSheet,
            {
              borderColor: tc.border,
              left: sideInset + 12,
              right: sideInset + 12,
              bottom: 8,
              opacity: reducedMotion ? 1 : sheetTranslateY.interpolate({ inputRange: [0, hiddenTranslateY], outputRange: [1, 0], extrapolate: 'clamp' }),
              transform: reducedMotion ? [] : [{ translateY: sheetTranslateY }],
            },
          ]}
          {...sheetPanResponder.panHandlers}
        >
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <GlassSurface mode={glass} dark={isDark} reducedMotion={reducedMotion} cornerRadius={MOE_VISUAL.panelRadius} style={StyleSheet.absoluteFill} />
          </View>
          <View style={[styles.moreSheetHandle, { backgroundColor: tc.border }]} />
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.moreSheetContent}
          >
            <View style={styles.morePrimaryGrid}>
              {primaryItems.map((item) => (
                <MoreSheetTile key={item.id} item={item} onNavigate={animateClosed} tc={tc} />
              ))}
            </View>
            <View style={[styles.moreDivider, { backgroundColor: tc.border }]} />
            <View style={styles.moreUtilityRow}>
              {secondaryItems.map((item) => (
                <MoreSheetCompactItem
                  key={item.id}
                  item={item}
                  itemStyle={narrow ? styles.moreUtilityWrappedItem : styles.moreUtilityRowItem}
                  onNavigate={animateClosed}
                  tc={tc}
                />
              ))}
            </View>

            {savedSearches.length > 0 ? (
              <View style={styles.moreSavedSection}>
                <Text style={[styles.moreSectionTitle, { color: tc.secondaryText }]}>
                  {t('search.savedSearches')}
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.moreUtilityStripContent}
                >
                  {savedSearches.map((search) => (
                    <MoreSheetCompactItem
                      key={search.id}
                      item={{
                        id: search.id,
                        label: search.name,
                        icon: 'tray.fill',
                        iconColor: iconColors.saved,
                        route: `/saved-search/${search.id}`,
                      }}
                      itemStyle={styles.moreUtilityScrollItem}
                      onNavigate={animateClosed}
                      tc={tc}
                    />
                  ))}
                </ScrollView>
              </View>
            ) : null}

          </ScrollView>
        </Animated.View>
      </View>

    </>
  );
}

export default function TabLayout() {
  const tc = useThemeColors();
  const { t, language = 'en' } = useLanguage();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const header = tabHeaderLayout(width, Math.max(insets.left, insets.right));
  // The root layout's provider, which presents capture as a pushed route.
  const { openQuickCapture: openRouteQuickCapture } = useQuickCapture();
  const settings = useTaskStore((state) => state.settings);
  const { selectedAreaIdForNewTasks } = useMobileAreaFilter();
  const defaultAreaMode = getDefaultTaskAreaMode(settings);
  const tabBarBottomInset = Math.max(0, insets.bottom);
  const tabBarHeight = MOE_TAB_OCCUPIED + tabBarBottomInset;
  // Undo toasts must sit above the tab bar, not on top of it (#1044).
  useToastBottomOffset(tabBarHeight);
  const [captureState, setCaptureState] = useState<{
    visible: boolean;
    presented: boolean;
    openRequestId: number;
    initialValue?: string;
    initialProps?: Partial<Task> | null;
    autoRecord?: boolean;
  }>({
    visible: false,
    presented: false,
    openRequestId: 0,
    initialValue: '',
    initialProps: null,
    autoRecord: false,
  });
  const [moreSheetVisible, setMoreSheetVisible] = useState(false);
  const [moreSheetCloseRequestId, setMoreSheetCloseRequestId] = useState(0);
  const withSelectedArea = useCallback((initialProps?: Partial<Task> | null): Partial<Task> | undefined => {
    const nextInitialProps = initialProps ? { ...initialProps } : {};
    const hasProject = typeof nextInitialProps.projectId === 'string' && nextInitialProps.projectId.trim().length > 0;
    const hasArea = Object.prototype.hasOwnProperty.call(nextInitialProps, 'areaId');
    if (!hasProject && !hasArea && defaultAreaMode === 'active' && selectedAreaIdForNewTasks) {
      nextInitialProps.areaId = selectedAreaIdForNewTasks;
    }
    return Object.keys(nextInitialProps).length > 0 ? nextInitialProps : undefined;
  }, [defaultAreaMode, selectedAreaIdForNewTasks]);

  const openQuickCapture = useCallback((options?: QuickCaptureOptions) => {
    // A capture that promises to return somewhere (project quick add, #938)
    // needs a real route change: its caller dismisses UI and restores it on
    // the focus event when capture pops. The tab sheet opens in place — no
    // blur, no focus — so returnTo captures go through the root capture
    // screen instead of stranding the caller on its base screen.
    if (options?.returnTo) {
      openRouteQuickCapture({ ...options, initialProps: withSelectedArea(options.initialProps) });
      return;
    }
    beginCaptureProfile();
    setCaptureState((prev) => ({
      visible: true,
      presented: true,
      openRequestId: prev.openRequestId + 1,
      initialValue: options?.initialValue ?? '',
      initialProps: withSelectedArea(options?.initialProps) ?? null,
      autoRecord: options?.autoRecord ?? false,
    }));
  }, [openRouteQuickCapture, withSelectedArea]);

  const closeQuickCapture = useCallback(() => {
    endCaptureProfile();
    setCaptureState((prev) => ({ ...prev, visible: false }));
  }, []);
  const finishQuickCaptureExit = useCallback((openRequestId: number) => {
    setCaptureState((prev) => {
      if (prev.visible || prev.openRequestId !== openRequestId) return prev;
      return { ...prev, presented: false, initialValue: '', initialProps: null, autoRecord: false };
    });
  }, []);
  const closeMoreSheet = useCallback(() => {
    if (moreSheetVisible) setMoreSheetCloseRequestId((prev) => prev + 1);
  }, [moreSheetVisible]);
  const toggleMoreSheet = useCallback(() => {
    if (moreSheetVisible) closeMoreSheet();
    else setMoreSheetVisible(true);
  }, [closeMoreSheet, moreSheetVisible]);
  const finishMoreSheetExit = useCallback((route?: string) => {
    setMoreSheetVisible(false);
    if (route === '/(drawer)/(tabs)/projects') router.navigate(route);
    else if (route) router.push(route as never);
  }, [router]);

  const iconTint = tc.tabIconSelected;
  const inactiveTint = tc.tabIconDefault;
  const defaultCapture = settings.gtd?.defaultCaptureMethod ?? 'text';
  const defaultAutoRecord = defaultCapture === 'audio';
  const { syncBadgeAccessibilityLabel, syncBadgeColor } = useMobileSyncBadge();

  return (
    <QuickCaptureProvider value={{ openQuickCapture }}>
    <MoeSelectionChromeProvider>
    <MoeTabInsetContext.Provider value={MOE_TAB_BOTTOM_PADDING + Math.max(0, insets.bottom)}>
      <Tabs
        initialRouteName={MOBILE_HOME_TAB_ROUTE}
        screenLayout={MoeTabScene}
        tabBar={(props) => (
          <MoeTabBar
            {...props}
            tabBarBottomInset={tabBarBottomInset}
            openQuickCapture={openQuickCapture}
            closeMoreSheet={closeMoreSheet}
            defaultAutoRecord={defaultAutoRecord}
            captureVisible={captureState.visible}
          />
        )}
        screenOptions={{
        animation: 'none',
        sceneStyle: { backgroundColor: tc.bg },
        tabBarActiveTintColor: iconTint,
        tabBarInactiveTintColor: inactiveTint,
        tabBarShowLabel: false,
        headerShown: true,
        headerTitleAlign: 'center',
        headerShadowVisible: false,
        headerStyle: {
          backgroundColor: tc.bg,
          borderBottomWidth: 0,
        },
        headerBackground: () => (
          <View
            style={[
              StyleSheet.absoluteFillObject,
              {
                backgroundColor: tc.bg,
                borderBottomWidth: StyleSheet.hairlineWidth,
                borderBottomColor: tc.border,
              },
            ]}
          />
        ),
        headerLeft: () => (
          <View style={{ flexDirection: 'row', alignItems: 'center', flexShrink: 1 }}>
            <TouchableOpacity onPress={toggleMoreSheet} style={styles.headerIconButton} accessibilityRole="button"
              accessibilityLabel={language.startsWith('zh') ? '高级 GTD 视图' : 'Advanced GTD views'} accessibilityState={{ expanded: moreSheetVisible }}>
              <Menu size={22} color={tc.text} />
              {syncBadgeColor ? <View style={[styles.menuSyncDot, { backgroundColor: syncBadgeColor, borderColor: tc.bg }]} /> : null}
            </TouchableOpacity>
            <MobileAreaSwitcher maxWidth={header.areaWidth} />
          </View>
        ),
        headerLeftContainerStyle: {
          marginStart: header.side,
        },
        headerTitleContainerStyle: {
          width: header.titleWidth,
          marginHorizontal: header.gap,
        },
        headerTintColor: tc.text,
        headerTitle: ({ children }) => (
          <Text
            style={[styles.headerTitle, { color: tc.text }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.72}
            maxFontSizeMultiplier={COMPACT_NAV_TEXT_MAX_SCALE}
          >
            {children}
          </Text>
        ),
        headerTitleStyle: {
          fontSize: 17,
          fontWeight: '700',
        },
        headerRight: () => (
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Link href="/global-search" asChild>
              <TouchableOpacity style={styles.headerIconButton} accessibilityLabel={t('search.title')} accessibilityRole="button">
                <Search size={22} color={tc.text} />
              </TouchableOpacity>
            </Link>
            <TouchableOpacity onPress={() => router.navigate('/settings')} style={styles.headerIconButton}
              accessibilityLabel={t('nav.settings')} accessibilityRole="button">
              <Settings size={22} color={tc.text} />
            </TouchableOpacity>
          </View>
        ),
        headerRightContainerStyle: {
          marginEnd: header.side,
        },
      }}
      >
      <Tabs.Screen
        name={MOBILE_HOME_TAB_ROUTE}
        options={{
          title: moeTabLabel('focus', language.startsWith('zh')),
          tabBarIcon: ({ color, focused }) => (
            <Target size={focused ? 26 : 24} color={color} strokeWidth={2} opacity={focused ? 1 : 0.8} />
          ),
        }}
      />
      <Tabs.Screen
        name="inbox"
        options={{
          title: moeTabLabel('inbox', language.startsWith('zh')),
          tabBarIcon: ({ color, focused }) => (
            <Inbox size={focused ? 26 : 24} color={color} strokeWidth={2} opacity={focused ? 1 : 0.8} />
          ),
        }}
      />
      <Tabs.Screen name="capture" options={{ href: null }} />
      <Tabs.Screen
        name="capture-quick"
        options={{
          href: null,
        }}
      />
      <Tabs.Screen
        name="projects"
        options={{
          title: moeTabLabel('projects', language.startsWith('zh')),
          href: undefined,
          tabBarIcon: ({ color, focused }) => (
            <Folder size={focused ? 26 : 24} color={color} strokeWidth={2} opacity={focused ? 1 : 0.8} />
          ),
        }}
      />
      <Tabs.Screen
        name="calendar-tab"
        options={{
          title: t('nav.calendar'),
          href: null,
          tabBarIcon: ({ color, focused }) => (
            <Calendar size={focused ? 26 : 24} color={color} strokeWidth={2} opacity={focused ? 1 : 0.8} />
          ),
        }}
      />
      <Tabs.Screen
        name="contexts-tab"
        options={{
          title: t('nav.contexts'),
          href: null,
          tabBarIcon: ({ color, focused }) => (
            <Circle size={focused ? 26 : 24} color={color} strokeWidth={2} opacity={focused ? 1 : 0.8} />
          ),
        }}
      />
      <Tabs.Screen
        name="review-tab"
        options={{
          title: t('tab.review'),
          href: null,
          tabBarIcon: ({ color, focused }) => (
            <ClipboardCheck size={focused ? 26 : 24} color={color} strokeWidth={2} opacity={focused ? 1 : 0.8} />
          ),
        }}
      />
      <Tabs.Screen
        name="menu"
        options={{
          title: t('tab.menu'),
          tabBarAccessibilityLabel: syncBadgeAccessibilityLabel
            ? `${t('tab.menu')}, ${syncBadgeAccessibilityLabel}`
            : t('tab.menu'),
          tabBarIcon: ({ color, focused }) => (
            <Menu size={focused ? 26 : 24} color={color} strokeWidth={2} opacity={focused ? 1 : 0.8} />
          ),
        }}
      />
    </Tabs>
    {captureState.presented && <QuickCaptureSheet
        visible={captureState.visible}
        openRequestId={captureState.openRequestId}
        initialValue={captureState.initialValue}
        initialProps={captureState.initialProps ?? undefined}
        autoRecord={captureState.autoRecord}
        onClose={closeQuickCapture}
        onDidHide={() => finishQuickCaptureExit(captureState.openRequestId)}
      />}
    {moreSheetVisible && <MoreNavigationSheet
      closeRequestId={moreSheetCloseRequestId}
      onClose={finishMoreSheetExit}
      savedSearches={settings?.savedSearches ?? []}
      t={t}
      tabBarHeight={tabBarHeight}
      tc={tc}
    />}
    </MoeTabInsetContext.Provider>
    </MoeSelectionChromeProvider>
    </QuickCaptureProvider>
  );
}

const styles = StyleSheet.create({
  menuSyncDot: {
    position: 'absolute',
    top: 10,
    right: 8,
    width: 7,
    height: 7,
    borderRadius: 3.5,
    borderWidth: 1.5,
    opacity: 0.85,
  },
  headerIconButton: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
    minWidth: 0,
  },
  moreOverlayContainer: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 20,
    elevation: 20,
    overflow: 'hidden',
  },
  moreBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.36)',
  },
  moreSheet: {
    position: 'absolute',
    borderRadius: MOE_VISUAL.panelRadius,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    maxHeight: '82%',
    paddingTop: 10,
    paddingHorizontal: 18,
    paddingBottom: 16,
  },
  moreSheetHandle: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: 3,
    marginBottom: 18,
  },
  moreSheetContent: {
    paddingBottom: 8,
  },
  morePrimaryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  moreTile: {
    borderRadius: MOE_VISUAL.cardRadius,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    flexBasis: '30%',
    flexGrow: 1,
    minHeight: 104,
    paddingHorizontal: 8,
    paddingVertical: 12,
  },
  moreTileIcon: {
    width: 44,
    height: 44,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  moreTileLabel: {
    fontSize: 12,
    fontWeight: '700',
    includeFontPadding: false,
    lineHeight: 15,
    textAlign: 'center',
  },
  moreDivider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 12,
  },
  moreUtilityRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
  },
  moreUtilityStripContent: {
    flexDirection: 'row',
    gap: 10,
    paddingRight: 2,
  },
  moreCompactItem: {
    borderRadius: MOE_VISUAL.controlRadius,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 58,
    paddingHorizontal: 2,
    paddingVertical: 4,
  },
  moreUtilityRowItem: {
    flex: 1,
    minWidth: 48,
  },
  moreUtilityWrappedItem: {
    flexGrow: 1,
    flexBasis: '30%',
    minWidth: 48,
  },
  moreUtilityScrollItem: {
    width: 76,
  },
  moreCompactLabel: {
    fontSize: 10,
    fontWeight: '700',
    lineHeight: 12,
    marginTop: 4,
    minHeight: 16,
    textAlign: 'center',
  },
  moreSavedSection: {
    marginTop: 18,
  },
  moreSectionTitle: {
    fontSize: 12,
    fontWeight: '800',
    marginBottom: 8,
    textTransform: 'uppercase',
  },
});
