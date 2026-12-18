import React from 'react';
import { Platform, Pressable } from 'react-native';
import { NavigationContext } from '@react-navigation/core';
import * as Reanimated from 'react-native-reanimated';
import { Plus } from 'lucide-react-native';
import { act, create } from 'react-test-renderer';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import Index from '../app/index';
import DrawerLayout, { unstable_settings as drawerLayoutSettings } from '../app/(drawer)/_layout';
import TabLayout from '../app/(drawer)/(tabs)/_layout';
import { MoeTabBar } from '../moe/MoeTabBar';
import { MoeModal } from '../moe/MoeModal';
import { MoePageSheetHost } from '../moe/MoePageSheetHost';
import { useRegisterSelectionDock } from '../moe/MoeSelectionChrome';

const panCallbacks = vi.hoisted(() => ({ current: {} as Record<string, (...args: any[]) => void> }));
const nativeBarMode = vi.hoisted(() => ({ enabled: false }));
const dockRoute = vi.hoisted(() => ({ key: '' }));
function DockProbe() { useRegisterSelectionDock(); return null; }
vi.mock('../moe/glass/NativeLiquidTabBar', () => ({
  get NativeLiquidTabBar() { return nativeBarMode.enabled ? 'NativeLiquidTabBar' : null; },
}));
const sharedRuntime = vi.hoisted(() => {
  const state = { onUI: false, deferJSWrites: false, pending: [] as (() => void)[] };
  const onUI = <T,>(callback: () => T): T => {
    const previous = state.onUI;
    state.onUI = true;
    try { return callback(); } finally { state.onUI = previous; }
  };
  const onJS = <T,>(callback: () => T): T => {
    const previous = state.onUI;
    state.onUI = false;
    try { return callback(); } finally { state.onUI = previous; }
  };
  return { state, onUI, onJS, flush: () => onUI(() => { state.pending.splice(0).forEach(write => write()); }) };
});

vi.mock('react-native-reanimated', async importOriginal => {
  const original = await importOriginal<typeof import('react-native-reanimated')>();
  const react = await import('react');
  return {
    ...original,
    useSharedValue: <T,>(initial: T) => {
      const ref = react.useRef<{ value: T } | null>(null);
      if (!ref.current) {
        let current = initial;
        ref.current = {
          get value() { return current; },
          set value(next: T) {
            if (sharedRuntime.state.onUI || !sharedRuntime.state.deferJSWrites) current = next;
            else sharedRuntime.state.pending.push(() => { current = next; });
          },
        };
      }
      return ref.current;
    },
    runOnJS: (callback: (...args: unknown[]) => unknown) => (...args: unknown[]) => sharedRuntime.onJS(() => callback(...args)),
  };
});
vi.mock('react-native-worklets', async importOriginal => ({
  ...await importOriginal<typeof import('react-native-worklets')>(),
  runOnUISync: (callback: (...args: unknown[]) => unknown, ...args: unknown[]) => sharedRuntime.onUI(() => callback(...args)),
}));

vi.mock('@/moe/MoeCelebration', () => ({ MoeCelebration: () => null }));
vi.mock('@/moe/MoeSettings', () => ({ MoeSettings: (props: any) => React.createElement('MoeSettings', props) }));
vi.mock('@/moe/glass/GlassSurface', () => ({ GlassSurface: (props: any) => React.createElement('GlassSurface', props, props.children), glassCapabilities: () => ({ liquid: false }) }));
vi.mock('react-native-gesture-handler', () => ({
  GestureDetector: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  Gesture: { Pan: () => {
    panCallbacks.current = {};
    const gesture: Record<string, (...args: unknown[]) => unknown> = {};
    for (const name of ['enabled', 'activeOffsetX', 'failOffsetY', 'onStart', 'onUpdate', 'onEnd', 'onFinalize']) {
      gesture[name] = (handler) => {
        if (typeof handler === 'function') panCallbacks.current[name] = (...args) => sharedRuntime.onUI(() => handler(...args));
        return gesture;
      };
    }
    return gesture;
  } },
}));

const mockRouterPush = vi.hoisted(() => vi.fn());
const mockRouterNavigate = vi.hoisted(() => vi.fn());
const stackRoute = vi.hoisted(() => ({
  focused: true,
  listeners: new Map<string, (event: { data: { closing: boolean } }) => void>(),
  addListener(name: string, listener: (event: { data: { closing: boolean } }) => void) {
    this.listeners.set(name, listener);
    return () => this.listeners.delete(name);
  },
}));
const motion = vi.hoisted(() => ({ reduced: false }));
vi.mock('@/hooks/use-reduced-motion', () => ({ useReducedMotion: () => motion.reduced }));
const backHandlers = vi.hoisted(() => new Set<() => boolean>());
vi.mock('@/lib/hardware-back', () => ({
  addHardwareBackPressListener: (handler: () => boolean) => {
    backHandlers.add(handler);
    return { remove: () => backHandlers.delete(handler) };
  },
}));
const mockRouteQuickCapture = vi.hoisted(() => vi.fn());
const tabProviderValue = vi.hoisted(() => ({
  current: null as null | { openQuickCapture: (options?: Record<string, unknown>) => void },
}));
const mockRestorableRoute = vi.hoisted(() => ({
  current: null as null | { pathname: string; params?: Record<string, string> },
}));
const selectedAreaIdForNewTasksMock = vi.hoisted(() => ({ current: null as string | null | undefined }));
const mockTaskSettings = vi.hoisted(() => ({
  appearance: {} as Record<string, unknown>,
  gtd: {
    defaultCaptureMethod: 'text',
    defaultAreaMode: undefined as 'none' | 'fixed' | 'active' | undefined,
    defaultAreaId: undefined as string | undefined,
  },
  savedSearches: [] as { id: string; name: string }[],
}));
const mockThemeTokens = vi.hoisted(() => ({
  value: { isMaterial: false, roles: null, shape: { large: 16 } } as {
    isMaterial: boolean;
    roles: Record<string, string> | null;
    shape: { large: number };
  },
}));
const mockUseTaskStore = vi.hoisted(() => vi.fn());

vi.mock('expo-router', () => {
  function RedirectMock(props: { href: unknown; withAnchor?: boolean }) {
    return React.createElement('Redirect', props);
  }
  function LinkMock({ children }: { children: React.ReactNode }) {
    return <>{children}</>;
  }
  function TabsScreenMock() {
    return null;
  }
  const Tabs = ({ children, tabBar, ...props }: any) => React.createElement(
    'Tabs',
    props,
    props.screenOptions.headerLeft?.(),
    props.screenOptions.headerRight?.(),
    tabBar({
      state: {
        index: 0,
        key: 'tabs',
        routes: [
          { key: 'focus-key', name: 'focus' },
          { key: 'inbox-key', name: 'inbox' },
          { key: 'capture-key', name: 'capture' },
          { key: 'projects-key', name: 'projects' },
          { key: 'calendar-key', name: 'calendar-tab' },
          { key: 'contexts-key', name: 'contexts-tab' },
          { key: 'review-key', name: 'review-tab' },
          { key: 'menu-key', name: 'menu' },
        ],
      },
      descriptors: {
        'inbox-key': { options: { title: 'Inbox' } },
        'focus-key': { options: { title: 'Focus' } },
        'capture-key': { options: { title: 'Add task' } },
        'projects-key': { options: { title: 'Projects' } },
        'calendar-key': { options: { title: 'Calendar' } },
        'contexts-key': { options: { title: 'Contexts' } },
        'review-key': { options: { title: 'Review' } },
        'menu-key': { options: { title: 'Menu', tabBarAccessibilityLabel: 'Menu' } },
      },
      navigation: {
        getParent: () => stackRoute,
        emit: vi.fn(() => ({ defaultPrevented: false })),
        dispatch: vi.fn(),
      },
    }),
    dockRoute.key && props.screenLayout({ route: { key: dockRoute.key }, children: <DockProbe /> }),
    children,
  );
  Tabs.Screen = TabsScreenMock;
  return {
    Stack: Object.assign((props: any) => React.createElement('Stack', props), {
      Screen: (props: any) => React.createElement('StackScreen', props),
    }),
    usePathname: () => '/contexts',
    useGlobalSearchParams: () => ({}),
    Link: LinkMock,
    Redirect: RedirectMock,
    Tabs,
    useFocusEffect: (effect: React.EffectCallback) => React.useEffect(effect, [effect]),
    useRouter: () => ({ push: mockRouterPush, navigate: mockRouterNavigate }),
  };
});

vi.mock('@/lib/session-restore', () => ({
  readRestorableRoute: vi.fn(async () => mockRestorableRoute.current),
}));

vi.mock('@react-navigation/native', () => ({
  NavigationContext: React.createContext(undefined),
  useIsFocused: () => stackRoute.focused,
  CommonActions: {
    navigate: vi.fn((route) => ({ type: 'NAVIGATE', payload: route })),
  },
}));

vi.mock('@react-navigation/elements', () => ({
  getHeaderTitle: (_options: unknown, fallback: string) => fallback,
}));

vi.mock('@mindwtr/core', async (importOriginal) => {
  const { mockCore } = await import('../test-support/mock-core');
  // This suite drives the store hook itself, so it supplies its own.
  return mockCore(importOriginal, () => ({}), { useTaskStore: mockUseTaskStore });
});

vi.mock('@/components/haptic-tab', () => ({
  HapticTab: (props: any) => React.createElement('HapticTab', props, props.children),
}));

vi.mock('@/components/ui/icon-symbol', () => ({
  IconSymbol: (props: any) => React.createElement('IconSymbol', props, props.children),
}));

vi.mock('@/components/mobile-area-switcher', () => ({
  MobileAreaSwitcher: (props: { maxWidth?: number }) => React.createElement('MobileAreaSwitcher', props),
}));

vi.mock('@/components/quick-capture-sheet', () => ({
  QuickCaptureSheet: (props: any) => React.createElement('QuickCaptureSheet', props),
}));

vi.mock('@/hooks/use-mobile-area-filter', () => ({
  useMobileAreaFilter: () => ({ selectedAreaIdForNewTasks: selectedAreaIdForNewTasksMock.current }),
}));

vi.mock('@/hooks/use-mobile-sync-badge', () => ({
  useMobileSyncBadge: () => ({ syncBadgeAccessibilityLabel: '', syncBadgeColor: '' }),
}));

vi.mock('@/hooks/use-theme-colors', () => ({
  useThemeColors: () => ({
    bg: '#0f172a',
    border: '#334155',
    cardBg: '#111827',
    filterBg: '#1f2937',
    onTint: '#ffffff',
    secondaryText: '#94a3b8',
    tabIconDefault: '#94a3b8',
    tabIconSelected: '#f8fafc',
    text: '#f8fafc',
    tint: '#3b82f6',
    danger: '#ef4444',
  }),
}));

vi.mock('@/hooks/use-theme-tokens', () => ({
  useThemeTokens: () => mockThemeTokens.value,
}));

vi.mock('../contexts/language-context', () => ({
  useLanguage: () => ({
    language: 'en',
    t: (key: string) => ({
      'nav.addTask': 'Add task',
      'nav.archived': 'Archived',
      'nav.board': 'Board View',
      'nav.calendar': 'Calendar',
      'nav.contexts': 'Contexts',
      'nav.done': 'Done',
      'nav.projects': 'Projects',
      'nav.reference': 'Reference',
      'nav.review': 'Review',
      'nav.settings': 'Settings',
      'nav.sectionArchive': 'Archive',
      'nav.sectionLists': 'Lists',
      'nav.sectionOrganize': 'Organize',
      'nav.someday': 'Someday',
      'nav.trash': 'Trash',
      'nav.waiting': 'Waiting For',
      'quickAdd.audioCaptureLabel': 'Audio capture',
      'quickAdd.holdForText': 'Hold for text capture',
      'quickAdd.holdForVoice': 'Hold for voice capture',
      'search.title': 'Search',
      'search.savedSearches': 'Saved searches',
      'tab.inbox': 'Inbox',
      'tab.menu': 'Menu',
      'tab.next': 'Focus',
      'tab.review': 'Review',
      'common.close': 'Close',
    }[key] ?? key),
  }),
}));

vi.mock('../contexts/quick-capture-context', () => ({
  QuickCaptureProvider: ({ value, children }: { value: unknown; children: React.ReactNode }) => {
    tabProviderValue.current = value as typeof tabProviderValue.current;
    return <>{children}</>;
  },
  useQuickCapture: () => ({ openQuickCapture: mockRouteQuickCapture }),
}));

vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

const getAddTaskButton = (tree: ReturnType<typeof create>) => {
  const button = tree.root.findAll((node) => String(node.type) === 'Pressable' && node.props.testID === 'moe-capture')[0];
  if (!button) throw new Error('Add task button not found');
  return button;
};

const flattenStyle = (style: unknown): Record<string, unknown> => {
  if (typeof style === 'function') {
    return flattenStyle(style({ pressed: false }));
  }
  if (Array.isArray(style)) {
    return style.reduce<Record<string, unknown>>((acc, item) => ({
      ...acc,
      ...flattenStyle(item),
    }), {});
  }
  return style && typeof style === 'object' ? style as Record<string, unknown> : {};
};

const getMoreSheetButtonLabelNode = (tree: ReturnType<typeof create>, label: string) => {
  const button = getMoreSheetButtons(tree, label)[0];
  if (!button) throw new Error(`${label} button not found`);
  const text = button.findAll((node) => (
    String(node.type) === 'Text'
    && node.children.includes(label)
  ))[0];
  if (!text) throw new Error(`${label} label not found`);
  return text;
};

const getMoreSheetButtonLabelStyle = (tree: ReturnType<typeof create>, label: string) => {
  return flattenStyle(getMoreSheetButtonLabelNode(tree, label).props.style);
};

const getCaptureButtonInnerStyle = (tree: ReturnType<typeof create>) => flattenStyle(getAddTaskButton(tree).props.style);

const getCaptureIcon = (tree: ReturnType<typeof create>) => {
  const icon = getAddTaskButton(tree).findAllByType(Plus)[0];
  if (!icon) throw new Error('Capture plus icon not found');
  return icon;
};

const getMenuButton = (tree: ReturnType<typeof create>) => {
  const button = tree.root.findAllByType(Pressable).find(
    (node) => node.props.accessibilityLabel === 'Advanced GTD views'
  );
  if (!button) throw new Error('Menu button not found');
  return button;
};

const getTabButton = (tree: ReturnType<typeof create>, label: string) => {
  const button = tree.root.findAll((node) => String(node.type) === 'Pressable' && node.props.accessibilityRole === 'tab' && node.props.accessibilityLabel === label)[0];
  if (!button) throw new Error(label + ' tab button not found');
  return button;
};
const getBottomTabLabels = (tree: ReturnType<typeof create>) => tree.root.findAll((node) => String(node.type) === 'Pressable' && node.props.accessibilityRole === 'tab').map((node) => node.props.accessibilityLabel);
const getBottomTabTextLabels = (tree: ReturnType<typeof create>) => tree.root.findAll((node) => String(node.type) === 'Text').map((node) => node.children.join('')).filter((text) => ['Today', 'Lists', 'Inbox'].includes(text));

const getQuickCaptureSheets = (tree: ReturnType<typeof create>) => (
  tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheet')
);

const getMoreSheetButtons = (tree: ReturnType<typeof create>, label: string) => (
  tree.root.findAll((node) => (
    String(node.type) === 'Pressable'
    && node.props.accessibilityLabel === label
    && node.props.accessibilityRole === 'button'
    && typeof node.props.onPress === 'function'
  ))
);

const getMoreSheetButtonIconName = (tree: ReturnType<typeof create>, label: string) => {
  const button = getMoreSheetButtons(tree, label)[0];
  if (!button) throw new Error(`${label} button not found`);
  const icon = button.findAll((node) => String(node.type) === 'IconSymbol')[0];
  if (!icon) throw new Error(`${label} icon not found`);
  return icon.props.name;
};

const moreDestinationLabels = [
  'Waiting For',
  'Board View',
  'Projects',
  'Someday',
  'Contexts',
  'Calendar',
  'Done',
  'Reference',
  'Review',
  'Archived',
  'Trash',
  'Settings',
];

const hasHiddenAccessibilityAncestor = (node: any) => {
  let parent = node.parent;
  while (parent) {
    if (
      parent.props?.accessibilityElementsHidden
      || parent.props?.importantForAccessibility === 'no-hide-descendants'
    ) {
      return true;
    }
    parent = parent.parent;
  }
  return false;
};

const getVisibleMoreDestinationLabels = (tree: ReturnType<typeof create>) => (
  tree.root
    .findAll((node) => typeof node.type === 'string' && node.props.accessibilityRole === 'menu')
    .flatMap((menu) => menu.findAll((node) => (
      String(node.type) === 'Pressable'
      && node.props.accessibilityRole === 'button'
      && typeof node.props.onPress === 'function'
      && moreDestinationLabels.includes(node.props.accessibilityLabel)
      && !hasHiddenAccessibilityAncestor(node)
    )))
    .map((node) => node.props.accessibilityLabel)
);

const getMoreSheetMenu = (tree: ReturnType<typeof create>) => {
  const menu = tree.root.findAll((node) => (
    typeof node.type === 'string' && node.props.accessibilityRole === 'menu'
  ))[0];
  if (!menu) throw new Error('More sheet menu not found');
  return menu;
};

describe('mobile tab quick capture', () => {
  beforeEach(() => {
    dockRoute.key = '';
    nativeBarMode.enabled = false;
    sharedRuntime.state.onUI = false;
    sharedRuntime.state.deferJSWrites = false;
    sharedRuntime.state.pending.length = 0;
    mockRouterPush.mockClear();
    mockRouterNavigate.mockClear();
    stackRoute.focused = true;
    stackRoute.listeners.clear();
    motion.reduced = false;
    backHandlers.clear();
    mockRouteQuickCapture.mockClear();
    tabProviderValue.current = null;
    mockUseTaskStore.mockImplementation((selector?: (state: { settings: typeof mockTaskSettings }) => unknown) => {
      const state = { settings: mockTaskSettings };
      return selector ? selector(state) : state;
    });
    mockRestorableRoute.current = null;
    mockTaskSettings.appearance = {};
    mockTaskSettings.gtd.defaultCaptureMethod = 'text';
    mockTaskSettings.gtd.defaultAreaMode = undefined;
    mockTaskSettings.gtd.defaultAreaId = undefined;
    mockTaskSettings.savedSearches = [];
    selectedAreaIdForNewTasksMock.current = null;
    mockThemeTokens.value = { isMaterial: false, roles: null, shape: { large: 16 } };
  });

  it.each([
    ['text', 'Add task', 'Hold for voice capture', true],
    ['audio', 'Audio capture', 'Hold for text capture', false],
  ] as const)('describes the short and long press for the %s capture default', (mode, label, hint, alternateAudio) => {
    mockTaskSettings.gtd.defaultCaptureMethod = mode;
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(<TabLayout />); });
    const button = getAddTaskButton(tree);
    expect(button.props.accessibilityLabel).toBe(label);
    expect(button.props.accessibilityHint).toBe(hint);
    act(() => { button.props.onLongPress(); button.props.onPress(); });
    expect(getQuickCaptureSheets(tree)[0]?.props.autoRecord).toBe(alternateAudio);
    act(() => tree.unmount());
  });

  it('subscribes the tab navigator only to settings', () => {
    act(() => {
      create(<TabLayout />);
    });

    const selector = mockUseTaskStore.mock.calls[0]?.[0] as
      | ((state: { settings: typeof mockTaskSettings; tasks: unknown[] }) => unknown)
      | undefined;

    expect(selector).toBeTypeOf('function');
    expect(selector?.({ settings: mockTaskSettings, tasks: [{ id: 'unrelated-sync-update' }] }))
      .toBe(mockTaskSettings);
  });

  it('retains capture for its exit then unmounts it so the next plus tap gets a fresh modal', () => {
    let tree!: ReturnType<typeof create>;

    act(() => {
      tree = create(<TabLayout />);
    });

    expect(getQuickCaptureSheets(tree)).toHaveLength(0);

    act(() => {
      getAddTaskButton(tree).props.onPress();
    });

    let sheets = getQuickCaptureSheets(tree);
    expect(sheets).toHaveLength(1);
    expect(sheets[0]?.props.visible).toBe(true);

    act(() => {
      sheets[0]?.props.onClose();
    });

    expect(getQuickCaptureSheets(tree)).toHaveLength(1);
    expect(getQuickCaptureSheets(tree)[0]?.props.visible).toBe(false);
    const finishOldExit = getQuickCaptureSheets(tree)[0]?.props.onDidHide;
    act(() => finishOldExit());
    expect(getQuickCaptureSheets(tree)).toHaveLength(0);

    act(() => {
      getAddTaskButton(tree).props.onPress();
    });

    sheets = getQuickCaptureSheets(tree);
    expect(sheets).toHaveLength(1);
    expect(sheets[0]?.props.visible).toBe(true);
    act(() => finishOldExit());
    expect(getQuickCaptureSheets(tree)[0]?.props.visible).toBe(true);
  });

  it('routes a returnTo capture through the root capture screen instead of the tab sheet', () => {
    // The tab sheet opens in place with no route change, so a caller that
    // dismissed its own UI expecting a focus event on return (project quick
    // add, #938) would be stranded on its base screen.
    let tree!: ReturnType<typeof create>;

    act(() => {
      tree = create(<TabLayout />);
    });

    act(() => {
      tabProviderValue.current?.openQuickCapture({
        initialProps: { projectId: 'project-1', status: 'next' },
        returnTo: '/projects-screen?projectId=project-1',
      });
    });

    expect(mockRouteQuickCapture).toHaveBeenCalledWith(expect.objectContaining({
      initialProps: { projectId: 'project-1', status: 'next' },
      returnTo: '/projects-screen?projectId=project-1',
    }));
    expect(getQuickCaptureSheets(tree)).toHaveLength(0);

    // A plain capture still uses the in-place sheet.
    act(() => {
      tabProviderValue.current?.openQuickCapture();
    });

    expect(getQuickCaptureSheets(tree)).toHaveLength(1);
    expect(mockRouteQuickCapture).toHaveBeenCalledTimes(1);
  });

  it('passes the selected area filter into quick capture initial props in active area mode', () => {
    mockTaskSettings.gtd.defaultAreaMode = 'active';
    selectedAreaIdForNewTasksMock.current = 'area-work';
    let tree!: ReturnType<typeof create>;

    act(() => {
      tree = create(<TabLayout />);
    });

    act(() => {
      getAddTaskButton(tree).props.onPress();
    });

    const sheets = getQuickCaptureSheets(tree);
    expect(sheets).toHaveLength(1);
    expect(sheets[0]?.props.initialProps).toEqual({ areaId: 'area-work' });
  });

  it('defaults cold tab startup to Focus', () => {
    let tree!: ReturnType<typeof create>;

    act(() => {
      tree = create(<TabLayout />);
    });

    const tabs = tree.root.find((node) => String(node.type) === 'Tabs');
    expect(tabs.props.screenOptions.animation).toBe('none');
    expect(tabs.props.screenOptions.freezeOnBlur).toBe(false);
    expect(tabs.props.screenOptions.sceneStyle.backgroundColor).toBe('#0f172a');
    expect(tabs.props.screenOptions.headerTitleContainerStyle.width).toBe(80);
    expect(tree.root.find(node => String(node.type) === 'MobileAreaSwitcher').props.maxWidth).toBeLessThan(100);
    expect(tabs.props.initialRouteName).toBe('focus');
    expect(getBottomTabLabels(tree)).toEqual(['Today', 'Lists', 'Inbox']);
    expect(getBottomTabTextLabels(tree)).toEqual(['Today', 'Lists', 'Inbox']);
    expect(getAddTaskButton(tree).props.accessibilityRole).toBe('button');
  });

  it('anchors restored stack screens above tabs so Back stays available', () => {
    expect(drawerLayoutSettings).toEqual({ anchor: '(tabs)' });
  });

  it('lets the native drawer stack reverse slide_from_right via goBack for the shared header', () => {
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(<DrawerLayout />); });
    const stack = tree.root.find(node => String(node.type) === 'Stack');
    expect(stack.props.screenOptions.animation).toBe('slide_from_right');
    expect(stack.findAll(node => String(node.type) === 'StackScreen').map(node => node.props.name))
      .toEqual(['(tabs)', 'board', 'calendar', 'review', 'contexts', 'waiting', 'someday', 'reference',
        'done', 'projects-screen', 'archived', 'trash', 'settings', 'saved-search/[id]']);
    const navigation = { canGoBack: () => true, goBack: vi.fn() };
    const header = stack.props.screenOptions.header({ navigation, route: { name: 'contexts' }, options: {}, back: {} });
    act(() => tree.update(header));
    act(() => tree.root.findByType(Pressable).props.onPress());
    expect(navigation.goBack).toHaveBeenCalledOnce();
    expect(mockRouterPush).not.toHaveBeenCalled();
    expect(mockRouterNavigate).not.toHaveBeenCalled();
    act(() => tree.unmount());
  });

  it('shrinks mobile header titles before React Navigation truncates them', () => {
    let tree!: ReturnType<typeof create>;

    act(() => {
      tree = create(<TabLayout />);
    });

    const tabs = tree.root.find((node) => String(node.type) === 'Tabs');
    const screenOptions = tabs.props.screenOptions;
    const headerTitle = screenOptions.headerTitle({ children: 'Projects' });

    expect(headerTitle.props.children).toBe('Projects');
    expect(headerTitle.props.numberOfLines).toBe(1);
    expect(headerTitle.props.adjustsFontSizeToFit).toBe(true);
    expect(headerTitle.props.minimumFontScale).toBe(0.72);
    expect(headerTitle.props.maxFontSizeMultiplier).toBe(1.15);
  });

  it('redirects root cold launch to Focus when no recent session is stored', async () => {
    let tree!: ReturnType<typeof create>;

    // Session restore reads storage asynchronously before redirecting.
    await act(async () => {
      tree = create(<Index />);
    });

    const redirect = tree.root.find((node) => String(node.type) === 'Redirect');
    expect(redirect.props.href).toBe('/focus');
    expect(redirect.props.withAnchor).toBe(true);
  });

  it('anchors a restored Calendar route so iOS Back survives a force-quit restart', async () => {
    mockRestorableRoute.current = { pathname: '/calendar' };
    let tree!: ReturnType<typeof create>;

    await act(async () => {
      tree = create(<Index />);
    });

    const redirect = tree.root.find((node) => String(node.type) === 'Redirect');
    expect(redirect.props.href).toEqual({ pathname: '/calendar', params: {} });
    expect(redirect.props.withAnchor).toBe(true);
  });

  it('increments the open request id without key-remounting the sheet', () => {
    let tree!: ReturnType<typeof create>;

    act(() => {
      tree = create(<TabLayout />);
    });

    act(() => {
      getAddTaskButton(tree).props.onPress();
    });

    let sheets = getQuickCaptureSheets(tree);
    expect(sheets).toHaveLength(1);
    expect(sheets[0]?.props.openRequestId).toBe(1);

    act(() => {
      getAddTaskButton(tree).props.onPress();
    });

    sheets = getQuickCaptureSheets(tree);
    expect(sheets).toHaveLength(1);
    expect(sheets[0]?.props.openRequestId).toBe(2);
  });

  it('routes native bar selection through the existing preventable navigation and blocks hidden or invalid events', () => {
    nativeBarMode.enabled = true;
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(<TabLayout />); });
    const nativeBar = () => tree.root.find(node => String(node.type) === 'NativeLiquidTabBar');
    const { dispatch, emit } = tree.root.findByType(MoeTabBar).props.navigation;
    expect(tree.root.findAll(node => node.props.testID === 'moe-tab-gesture-surface')).toHaveLength(0);
    act(() => {
      nativeBar().props.onSelect({ nativeEvent: { index: -1 } });
      nativeBar().props.onSelect({ nativeEvent: { index: 1.5 } });
      nativeBar().props.onSelect({ nativeEvent: { index: 3 } });
    });
    expect(dispatch).not.toHaveBeenCalled();
    emit.mockReturnValueOnce({ defaultPrevented: true });
    act(() => nativeBar().props.onSelect({ nativeEvent: { index: 2 } }));
    expect(dispatch).not.toHaveBeenCalled();
    expect(nativeBar().props.selectionRevision).toBe(1);
    act(() => nativeBar().props.onSelect({ nativeEvent: { index: 2 } }));
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ payload: expect.objectContaining({ name: 'inbox' }) }));
    act(() => getAddTaskButton(tree).props.onPress());
    expect(nativeBar().props.samplingEnabled).toBe(false);
    act(() => nativeBar().props.onSelect({ nativeEvent: { index: 1 } }));
    expect(dispatch).toHaveBeenCalledTimes(1);
    act(() => tree.unmount());
  });

  it.each([true, false])('freezes the stationary bar and capture only through focused page exit (native=%s)', (native) => {
    nativeBarMode.enabled = native;
    const originalOS = Platform.OS;
    Object.assign(Platform, { OS: 'android' });
    const listeners = new Map<string, () => void>();
    const navigation = {
      isFocused: () => true,
      addListener: (name: string, listener: () => void) => {
        listeners.set(name, listener);
        return () => listeners.delete(name);
      },
    };
    const route = vi.fn(() => <TabLayout />);
    const Route = route;
    const tabs = <Route />;
    const render = (visible: boolean) => (
      <MoePageSheetHost>
        {tabs}
        <NavigationContext.Provider value={navigation as never}>
          <MoeModal page visible={visible} />
        </NavigationContext.Provider>
      </MoePageSheetHost>
    );
    let tree!: ReturnType<typeof create>;
    const check = (sampling: boolean) => {
      const surfaces = tree.root.findByType(MoeTabBar).findAll(node =>
        typeof node.type === 'string' && ['NativeLiquidTabBar', 'GlassSurface'].includes(node.type));
      expect(surfaces.map(node => node.props.samplingEnabled)).toEqual([sampling, sampling]);
      expect(surfaces.map(node => Boolean(node.props.retainBackdrop))).toEqual([!sampling, !sampling]);
      expect(tree.root.findByType(MoeTabBar).findByProps({ accessibilityElementsHidden: false }).props.pointerEvents).toBe('auto');
    };
    let finish!: () => void;
    const timing = vi.spyOn(Reanimated, 'withTiming').mockImplementation((value, config, callback) => {
      if (config?.duration === 210) finish = () => callback?.(true);
      return value;
    });
    try {
      act(() => { tree = create(render(false)); });
      check(true);
      act(() => tree.update(render(true)));
      check(false);
      expect(tree.root.findByProps({ nativeID: 'moe-glass-foreground-overlay' })).toBeTruthy();
      act(() => listeners.get('blur')!());
      check(true);
      act(() => listeners.get('focus')!());
      check(false);
      act(() => tree.update(render(false)));
      check(false);
      act(() => finish());
      check(true);
      expect(route).toHaveBeenCalledOnce();
    } finally {
      act(() => tree?.unmount());
      timing.mockRestore();
      Object.assign(Platform, { OS: originalOS });
    }
  });

  it.each([true, false])('pauses both glass surfaces while covered and through native pop (native=%s)', (native) => {
    const originalOS = Platform.OS;
    Object.assign(Platform, { OS: 'android' });
    nativeBarMode.enabled = native;
    let tree!: ReturnType<typeof create>;
    const check = (enabled: boolean) => {
      const surfaces = tree.root.findByType(MoeTabBar).findAll(node =>
        typeof node.type === 'string' && ['NativeLiquidTabBar', 'GlassSurface'].includes(node.type));
      expect(surfaces.map(node => node.props.samplingEnabled)).toEqual([enabled, enabled]);
      expect(surfaces.map(node => node.props.retainBackdrop)).toEqual([!enabled, !enabled]);
    };
    const transition = (name: string, closing: boolean) =>
      act(() => stackRoute.listeners.get(name)!({ data: { closing } }));
    try {
      act(() => { tree = create(<TabLayout />); });
      check(true);
      stackRoute.focused = false;
      act(() => tree.update(<TabLayout />));
      check(false);
      transition('transitionStart', true);
      transition('transitionEnd', true);
      stackRoute.focused = true;
      act(() => tree.update(<TabLayout />));
      transition('transitionStart', false);
      check(false);
      transition('transitionEnd', false);
      check(true);
    } finally {
      act(() => tree?.unmount());
      Object.assign(Platform, { OS: originalOS });
    }
    expect(stackRoute.listeners.size).toBe(0);
  });

  it('hides the native tab capsule and capture controls only for the active selection route', () => {
    nativeBarMode.enabled = true;
    dockRoute.key = 'inbox-key';
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(<TabLayout />); });
    const nativeBar = () => tree.root.find(node => String(node.type) === 'NativeLiquidTabBar');
    expect(nativeBar().props.samplingEnabled).toBe(true); // The mock navigator starts on Focus.
    dockRoute.key = 'focus-key';
    act(() => tree.update(<TabLayout />));
    expect(nativeBar().props.samplingEnabled).toBe(false);
    const shell = tree.root.findAll(node => node.props.accessibilityElementsHidden === true && node.props.pointerEvents === 'none')[0];
    expect(shell.findByProps({ testID: 'moe-capture' })).toBeTruthy();
    dockRoute.key = '';
    act(() => tree.update(<TabLayout />));
    expect(nativeBar().props.samplingEnabled).toBe(true);
    act(() => tree.unmount());
  });

  it('does not navigate for a cancelled active drag, but commits one successful release', () => {
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(<TabLayout />); });
    act(() => tree.root.findAll((node) => String(node.type) === 'View' && node.props.testID === 'moe-tab-gesture-surface')[0].props.onLayout({ nativeEvent: { layout: { width: 300 } } }));
    const dispatch = tree.root.findByType(MoeTabBar).props.navigation.dispatch;
    act(() => {
      panCallbacks.current.onStart();
      panCallbacks.current.onEnd({ x: 280, y: 32 }, false);
      panCallbacks.current.onFinalize({}, false);
    });
    expect(dispatch).not.toHaveBeenCalled();
    act(() => {
      panCallbacks.current.onStart();
      panCallbacks.current.onEnd({ x: 280, y: 32 }, true);
      panCallbacks.current.onFinalize({}, true);
    });
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ payload: expect.objectContaining({ name: 'inbox' }) }));
  });

  it.each([false, true])('accepts the first zero-gap pointer tap after a drag finishes with success=%s', succeeded => {
    sharedRuntime.state.deferJSWrites = true;
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(<TabLayout />); });
    act(() => tree.root.findAll(node => String(node.type) === 'View' && node.props.testID === 'moe-tab-gesture-surface')[0].props.onLayout({ nativeEvent: { layout: { width: 300 } } }));
    sharedRuntime.flush();
    const dispatch = tree.root.findByType(MoeTabBar).props.navigation.dispatch;
    act(() => {
      panCallbacks.current.onStart();
      panCallbacks.current.onEnd({ x: 280, y: 32 }, succeeded);
      panCallbacks.current.onFinalize({}, succeeded);
    });
    expect(dispatch).toHaveBeenCalledTimes(succeeded ? 1 : 0);
    dispatch.mockClear();
    const tab = tree.root.findAll(node => String(node.type) === 'Pressable' && node.props.testID === 'moe-tab-projects')[0];
    act(() => { tab.props.onPressIn(); tab.props.onPress(); });
    // Deliberately do not flush JS writes between Pressability's callbacks.
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ payload: expect.objectContaining({ name: 'projects' }) }));
    sharedRuntime.flush();
    expect(dispatch).toHaveBeenCalledTimes(1);
    act(() => tree.unmount());
  });

  it('does not turn a live pan or its trailing press into a second navigation', () => {
    sharedRuntime.state.deferJSWrites = true;
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(<TabLayout />); });
    act(() => tree.root.findAll(node => String(node.type) === 'View' && node.props.testID === 'moe-tab-gesture-surface')[0].props.onLayout({ nativeEvent: { layout: { width: 300 } } }));
    sharedRuntime.flush();
    const dispatch = tree.root.findByType(MoeTabBar).props.navigation.dispatch;
    const tab = getTabButton(tree, 'Lists');
    act(() => {
      panCallbacks.current.onStart();
      tab.props.onPressIn();
      sharedRuntime.flush();
      tab.props.onPress();
    });
    expect(dispatch).not.toHaveBeenCalled();
    act(() => {
      panCallbacks.current.onEnd({ x: 280, y: 32 }, true);
      panCallbacks.current.onFinalize({}, true);
      tab.props.onPress();
    });
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ payload: expect.objectContaining({ name: 'inbox' }) }));
    act(() => tree.unmount());
  });

  it('activates a tab accessibly after pointer cancellation without needing press-in to clear its gate', () => {
    sharedRuntime.state.deferJSWrites = true;
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(<TabLayout />); });
    act(() => tree.root.findAll(node => String(node.type) === 'View' && node.props.testID === 'moe-tab-gesture-surface')[0].props.onLayout({ nativeEvent: { layout: { width: 300 } } }));
    sharedRuntime.flush();
    const { dispatch, emit } = tree.root.findByType(MoeTabBar).props.navigation;
    act(() => {
      panCallbacks.current.onStart();
      panCallbacks.current.onEnd({ x: 280, y: 32 }, false);
      panCallbacks.current.onFinalize({}, false);
    });
    const tab = getTabButton(tree, 'Lists');
    expect(tab.props.accessibilityRole).toBe('tab');
    expect(tab.props.accessibilityState).toEqual({ selected: false });
    expect(tab.props.accessibilityActions).toContainEqual({ name: 'activate' });
    act(() => tab.props.onAccessibilityAction({ nativeEvent: { actionName: 'activate' } }));
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ payload: expect.objectContaining({ name: 'projects' }) }));
    emit.mockReturnValueOnce({ defaultPrevented: true });
    act(() => tab.props.onAccessibilityAction({ nativeEvent: { actionName: 'activate' } }));
    expect(dispatch).toHaveBeenCalledTimes(1);
    act(() => tree.unmount());
  });

  it('keeps capture a separate action with a generous square touch target', () => {
    let tree!: ReturnType<typeof create>;

    act(() => {
      tree = create(<TabLayout />);
    });

    const captureStyle = getCaptureButtonInnerStyle(tree);
    expect(captureStyle.width).toBeGreaterThanOrEqual(48);
    expect(captureStyle.height).toBe(captureStyle.width);
    expect(getCaptureIcon(tree)).toBeDefined();

    expect(getAddTaskButton(tree).props.accessibilityRole).toBe('button');
  });

  it('routes the header to the single settings page while retaining search', () => {
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(<TabLayout />); });
    const tabs = tree.root.find((node) => String(node.type) === 'Tabs');
    const headerRight = tabs.props.screenOptions.headerRight();
    expect(headerRight.props.children).toHaveLength(2);
    const settings = tree.root.findAllByType(Pressable).find((node) => node.props.accessibilityLabel === 'Settings')!;
    act(() => { settings.props.onPress(); });
    expect(mockRouterPush).toHaveBeenCalledWith('/settings');
    expect(mockRouterNavigate).not.toHaveBeenCalled();
    expect(tree.root.findAll((node) => String(node.type) === 'MoeSettings')).toHaveLength(0);
  });

  it.each([
    ['Waiting For', '/waiting'], ['Board View', '/board'], ['Someday', '/someday'],
    ['Contexts', '/contexts'], ['Done', '/done'], ['Reference', '/reference'],
    ['Archived', '/archived'], ['Trash', '/trash'], ['Settings', '/settings'], ['My search', '/saved-search/s1'],
  ])('pushes %s above the current tab', (label, route) => {
    mockTaskSettings.savedSearches = [{ id: 's1', name: 'My search' }];
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(<TabLayout />); });
    act(() => getMenuButton(tree).props.onPress());
    act(() => getMoreSheetButtons(tree, label)[0].props.onPress());
    expect(mockRouterPush.mock.calls).toEqual([[route]]);
    expect(mockRouterNavigate).not.toHaveBeenCalled();
    act(() => tree.unmount());
  });

  it('opens the restored compact More grid and navigates to Calendar', () => {
    let tree!: ReturnType<typeof create>;

    act(() => {
      tree = create(<TabLayout />);
    });

    expect(getMoreSheetButtons(tree, 'Calendar')).toHaveLength(0);

    act(() => {
      getMenuButton(tree).props.onPress();
    });

    expect(getVisibleMoreDestinationLabels(tree)).toEqual(moreDestinationLabels);
    expect(getMoreSheetButtonIconName(tree, 'Board View')).toBe('square.grid.2x2.fill');
    expect(getMoreSheetButtonIconName(tree, 'Someday')).toBe('arrow.up.circle.fill');
    const trashLabel = getMoreSheetButtonLabelNode(tree, 'Trash');
    expect(trashLabel.props.numberOfLines).toBe(2);
    expect(trashLabel.props.adjustsFontSizeToFit).toBe(true);
    expect(trashLabel.props.maxFontSizeMultiplier).toBe(1);
    expect(flattenStyle(getMoreSheetButtons(tree, 'Trash')[0]?.props.style)).toEqual(expect.objectContaining({
      flex: 1,
      minWidth: 48,
    }));
    expect(flattenStyle(getMoreSheetButtons(tree, 'Trash')[0]?.props.style)).not.toHaveProperty('flexBasis');

    const calendarButtons = getMoreSheetButtons(tree, 'Calendar');
    expect(calendarButtons.length).toBeGreaterThan(0);

    act(() => {
      calendarButtons[0]?.props.onPress();
    });

    expect(mockRouterPush).toHaveBeenCalledWith('/calendar');
    expect(getMoreSheetButtons(tree, 'Calendar')).toHaveLength(0);
  });

  it('keeps Review reachable below the six primary destinations', () => {
    mockTaskSettings.appearance = { mobileQuickAccessView: 'projects' };
    let tree!: ReturnType<typeof create>;

    act(() => {
      tree = create(<TabLayout />);
    });

    expect(getTabButton(tree, 'Lists')).toBeTruthy();

    act(() => {
      getMenuButton(tree).props.onPress();
    });

    expect(getVisibleMoreDestinationLabels(tree)).toEqual(moreDestinationLabels);
    expect(getMoreSheetButtons(tree, 'Projects')).toHaveLength(1);

    const reviewButtons = getMoreSheetButtons(tree, 'Review');
    expect(reviewButtons.length).toBeGreaterThan(0);
    expect(getMoreSheetButtonLabelStyle(tree, 'Projects')).toEqual(expect.objectContaining({
      includeFontPadding: false,
    }));
    expect(getMoreSheetButtonLabelStyle(tree, 'Projects')).not.toHaveProperty('minHeight');

    act(() => {
      reviewButtons[0]?.props.onPress();
    });

    expect(mockRouterPush).toHaveBeenCalledWith('/review');
  });

  it('navigates to the mounted Lists tab without pushing a duplicate page or translating a reduced sheet', () => {
    motion.reduced = true;
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(<TabLayout />); });
    act(() => getMenuButton(tree).props.onPress());
    expect(flattenStyle(getMoreSheetMenu(tree).props.style).transform).toEqual([]);
    act(() => getMoreSheetButtons(tree, 'Projects')[0].props.onPress());
    expect(mockRouterNavigate).toHaveBeenCalledWith('/(drawer)/(tabs)/projects');
    expect(mockRouterPush).not.toHaveBeenCalled();
    act(() => tree.unmount());
  });

  it.each(['finish', 'back', 'unmount'])('waits for exit, ignores repeated taps and handles %s before navigation', (outcome) => {
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(<TabLayout />); });
    act(() => getMenuButton(tree).props.onPress());
    let finish!: () => void;
    const timing = vi.spyOn(Reanimated, 'withTiming').mockImplementationOnce((value, _config, callback) => {
      finish = () => callback?.(true);
      return value;
    });
    try {
      act(() => {
        getMoreSheetButtons(tree, 'Calendar')[0].props.onPress();
        getMoreSheetButtons(tree, 'Trash')[0].props.onPress();
      });
      expect(mockRouterPush).not.toHaveBeenCalled();
      expect(getMoreSheetButtons(tree, 'Calendar')).toHaveLength(1);
      if (outcome === 'back') act(() => { Array.from(backHandlers).at(-1)?.(); });
      if (outcome === 'unmount') act(() => tree.unmount());
      act(() => finish());
      expect(mockRouterPush.mock.calls).toEqual(outcome === 'finish' ? [['/calendar']] : []);
      if (outcome !== 'unmount') act(() => tree.unmount());
    } finally {
      timing.mockRestore();
    }
  });

  it('closes the More sheet from the menu tab toggle and ignores a short downward drag', () => {
    let tree!: ReturnType<typeof create>;

    act(() => {
      tree = create(<TabLayout />);
    });

    act(() => {
      getMenuButton(tree).props.onPress();
    });
    expect(getVisibleMoreDestinationLabels(tree)).toEqual(moreDestinationLabels);

    act(() => {
      getMenuButton(tree).props.onPress();
    });
    expect(getVisibleMoreDestinationLabels(tree)).toHaveLength(0);

    act(() => {
      getMenuButton(tree).props.onPress();
    });
    const menu = getMoreSheetMenu(tree);
    expect(menu.props.onMoveShouldSetResponder?.({}, { dx: 2, dy: 13 })).toBe(true);

    act(() => {
      menu.props.onResponderRelease?.({}, { dx: 4, dy: 24, vy: 0.2 });
    });
    expect(getVisibleMoreDestinationLabels(tree)).toEqual(moreDestinationLabels);

    act(() => {
      menu.props.onResponderRelease?.({}, { dx: 4, dy: 32, vy: 1 });
    });
    expect(getVisibleMoreDestinationLabels(tree)).toHaveLength(0);
  });

  it('keeps the full More menu under the finger past 88dp, then exits past the measured bottom', () => {
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(<TabLayout />); });
    act(() => getMenuButton(tree).props.onPress());
    const menu = getMoreSheetMenu(tree);
    act(() => {
      menu.props.onLayout?.({ nativeEvent: { layout: { height: 430 } } });
      menu.props.onResponderMove({}, { dx: 0, dy: 250 });
      tree.update(<TabLayout />);
    });
    const position = () => (flattenStyle(getMoreSheetMenu(tree).props.style).transform as { translateY: number }[])[0].translateY;
    expect(flattenStyle(getMoreSheetMenu(tree).props.style).opacity).toBe(1);
    expect(position()).toBe(250);
    const timing = vi.spyOn(Reanimated, 'withTiming').mockImplementation((value) => value);
    try {
      act(() => {
        menu.props.onResponderRelease({}, { dx: 0, dy: 250, vy: 0.8 });
        tree.update(<TabLayout />);
      });
      expect(position()).toBeGreaterThanOrEqual(430);
    } finally {
      timing.mockRestore();
      act(() => tree.unmount());
    }
  });

  it('dismisses the full More sheet on a long downward swipe', () => {
    let tree!: ReturnType<typeof create>;

    act(() => {
      tree = create(<TabLayout />);
    });

    act(() => {
      getMenuButton(tree).props.onPress();
    });
    expect(getVisibleMoreDestinationLabels(tree)).toEqual(moreDestinationLabels);

    act(() => {
      getMoreSheetMenu(tree).props.onResponderRelease?.({}, { dx: 4, dy: 240, vy: 0.2 });
    });
    expect(getVisibleMoreDestinationLabels(tree)).toHaveLength(0);
  });

  it('consumes Android back only while the advanced menu is open and keeps the active tab mounted', () => {
    const navigateBack = vi.fn();
    const pressBack = () => {
      if (!Array.from(backHandlers).reverse().some(handler => handler())) navigateBack();
    };
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(<TabLayout />); });
    const tabs = tree.root.find(node => String(node.type) === 'Tabs');
    expect(backHandlers.size).toBe(0);
    act(() => getMenuButton(tree).props.onPress());
    expect(getMenuButton(tree).props.accessibilityState.expanded).toBe(true);
    act(pressBack);
    expect(navigateBack).not.toHaveBeenCalled();
    expect(getMenuButton(tree).props.accessibilityState.expanded).toBe(false);
    expect(getVisibleMoreDestinationLabels(tree)).toHaveLength(0);
    expect(tree.root.find(node => String(node.type) === 'Tabs')).toBe(tabs);
    expect(getTabButton(tree, 'Today').props.accessibilityState.selected).toBe(true);
    expect(mockRouterPush).not.toHaveBeenCalled();
    act(pressBack);
    expect(navigateBack).toHaveBeenCalledOnce();

    act(() => getMenuButton(tree).props.onPress());
    act(() => tree.unmount());
    expect(backHandlers.size).toBe(0);
  });
});
