import React from 'react';
import { ScrollView, TextInput } from 'react-native';
import { CommonActions, StackActions, StackRouter } from '@react-navigation/routers';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { zhHans } from '../../../../packages/core/src/i18n/locales/zh-Hans';
import SettingsPage from '@/app/(drawer)/settings';
import { adaptMobileEntityTerminology } from '@/moe/terminology';
import { MenuItem } from './settings.shell';

const route = vi.hoisted(() => ({ params: {}, push: vi.fn(), back: vi.fn(), canGoBack: () => true }));
vi.mock('expo-router', () => ({
    useRouter: () => route,
    useLocalSearchParams: () => route.params,
    useFocusEffect: (effect: React.EffectCallback) => React.useEffect(effect, [effect]),
}));
vi.mock('react-native-safe-area-context', () => ({
    SafeAreaView: ({ children }: React.PropsWithChildren) => children,
    useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
vi.mock('@/contexts/language-context', () => ({
    useLanguage: () => ({
        language: 'zh',
        t: (key: string) => adaptMobileEntityTerminology(key, zhHans[key] ?? key, 'zh'),
    }),
}));
vi.mock('@/hooks/use-theme-colors', () => ({ useThemeColors: () => ({}) }));
vi.mock('@/hooks/use-theme-tokens', () => ({ useThemeTokens: () => ({ isMaterial: false }) }));
vi.mock('@/hooks/use-mobile-sync-badge', () => ({ useMobileSyncBadge: () => ({ syncConfigured: false }) }));
vi.mock('@/moe/preferences', () => ({ useMoePreferences: () => ({}) }));
vi.mock('@/moe/MoeSettings', () => ({}));
vi.mock('@/lib/exact-alarm-permission', () => ({ isExactAlarmPermissionRelevant: () => true }));
vi.mock('@/lib/persistent-capture-notification', () => ({ isPersistentCaptureSupported: () => false }));
vi.mock('@/lib/app-search-preference', () => ({ isAppSearchSupported: () => false }));
vi.mock('./use-system-notification-permission', () => ({ useSystemNotificationPermission: () => ({}) }));
vi.mock('./about-settings-screen', () => ({}));
vi.mock('./ai-settings-screen', () => ({}));
vi.mock('./calendar-settings-screen', () => ({}));
vi.mock('./general-settings-screen', () => ({}));
vi.mock('./gtd-settings-screen', () => ({}));
vi.mock('./manage-settings-screen', () => ({}));
vi.mock('./notifications-settings-screen', () => ({}));
vi.mock('./sandbox-settings-screen', () => ({}));
vi.mock('./sync-settings-screen', () => ({}));

let tree: ReactTestRenderer;
afterEach(() => {
    if (tree) act(() => tree.unmount());
    route.params = {};
    route.push.mockClear();
});

describe('settings menu routing', () => {
    it.each([
        ['快照', '备份与恢复', 'data'], ['检查项', '任务与提醒', 'gtd-task-editor'],
        ['文件夹', '任务与提醒', 'manage'], ['提醒', '任务与提醒', 'notifications'],
        ['清单', '任务与提醒', 'gtd'], ['礼花', '动画与触感', 'motion'], ['液态玻璃', '外观', 'appearance'],
    ])('opens the matching page directly for %s and can clear the query in one tap', (query, row, target) => {
        act(() => { tree = create(<SettingsPage />); });
        const type = (value: string) => act(() => tree.root.findByType(TextInput).props.onChangeText(value));
        type('iCloud');
        expect(tree.root.findAllByType(MenuItem)).toHaveLength(0);
        act(() => tree.root.findByProps({ accessibilityLabel: '清除' }).props.onPress());
        expect(tree.root.findAllByType(MenuItem)).toHaveLength(7);
        expect(tree.root.findByType(ScrollView).props.keyboardShouldPersistTaps).toBe('handled');
        type(query);
        const result = tree.root.findAllByType(MenuItem).find(node => node.props.title === row)!;
        act(() => result.props.onPress());
        expect(route.push.mock.calls).toEqual([[{ pathname: '/settings', params: { settingsScreen: target } }]]);
        expect(tree.root.findByType(TextInput).props.value).toBe(query);
    });

    it.each([
        [['备份与恢复']], [['帮助与关于']], [['任务与提醒', '任务行为']], [['任务与提醒', '提醒与通知']],
    ])('keeps each visited screen in stack history for GO_BACK through %j', titles => {
        const router = StackRouter({ initialRouteName: '(tabs)' });
        const config = { routeNames: ['(tabs)', 'settings'], routeParamList: {}, routeGetIdList: {} };
        let state = router.getInitialState(config);
        const dispatch = (action: ReturnType<typeof StackActions.push | typeof CommonActions.goBack>) => {
            const next = router.getStateForAction(state, action, config);
            if (next?.stale !== false) throw new Error('Expected a complete stack');
            state = next;
        };
        dispatch(StackActions.push('settings'));
        const visited = [];
        for (const title of titles) {
            const current = state.routes[state.index];
            visited.push(current.key);
            route.params = current.params ?? {};
            const screen = <SettingsPage key={current.key} />;
            act(() => { if (visited.length === 1) tree = create(screen); else tree.update(screen); });
            const row = tree.root.findAllByType(MenuItem).find(node => node.props.title === title)!;
            act(() => row.props.onPress());
            const [{ pathname, params }] = route.push.mock.calls.at(-1)!;
            dispatch(StackActions.push(pathname.slice(1), params));
        }
        for (const key of visited.reverse()) {
            dispatch(CommonActions.goBack());
            expect(state.routes[state.index].key).toBe(key);
        }
        dispatch(CommonActions.goBack());
        expect(state.routes[state.index].name).toBe('(tabs)');
    });
});
