import React from 'react';
import renderer from 'react-test-renderer';
import { Alert } from 'react-native';
import { describe, expect, it, vi } from 'vitest';

import { MenuItem, SettingsGuideLink, SettingsTopBar, useSettingsNavigation } from './settings.shell';

const openURL = vi.hoisted(() => vi.fn(async () => true));

vi.mock('@/contexts/theme-context', () => ({ useTheme: () => ({ isDark: false }) }));
vi.mock('react-native', async () => {
    const actual = await vi.importActual<typeof import('react-native')>('react-native');
    return {
        ...actual,
        Linking: {
            ...(actual.Linking ?? {}),
            openURL,
        },
    };
});

vi.mock('lucide-react-native', async () => {
    const ReactModule = await vi.importActual<typeof import('react')>('react');
    const Icon = (props: Record<string, unknown>) => ReactModule.createElement('Icon', props);
    return {
        ChevronRight: Icon,
        ExternalLink: Icon,
    };
});

const router = vi.hoisted(() => ({ back: vi.fn(), canGoBack: vi.fn(() => true), push: vi.fn() }));
const focus = vi.hoisted(() => ({ active: true }));
vi.mock('expo-router', () => ({
    useRouter: () => router,
    useFocusEffect: (effect: React.EffectCallback) => {
        const active = focus.active;
        React.useEffect(() => active ? effect() : undefined, [active, effect]);
    },
}));

vi.mock('@/hooks/use-theme-colors', () => ({
    useThemeColors: () => ({
        bg: '#0f172a',
        cardBg: '#111827',
        border: '#334155',
        text: '#f8fafc',
        secondaryText: '#94a3b8',
        tint: '#3b82f6',
    }),
}));

vi.mock('@/contexts/language-context', () => ({
    useLanguage: () => ({
        t: (key: string) => key,
        language: 'zh',
    }),
}));

vi.mock('react-native-safe-area-context', () => ({
    useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

describe('SettingsGuideLink', () => {
    it('localizes the browser hint and shows the guide address if no browser can open it', async () => {
        const alert = vi.spyOn(Alert, 'alert');
        openURL.mockRejectedValueOnce(new Error('No browser'));
        const url = 'https://example.test/guide';
        let tree!: renderer.ReactTestRenderer;
        renderer.act(() => { tree = renderer.create(<SettingsGuideLink title="日历设置指南" url={url} />); });
        const link = tree.root.findByProps({ accessibilityRole: 'link' });
        expect(link.props.accessibilityHint).toContain('浏览器');
        await renderer.act(async () => link.props.onPress());
        expect(alert).toHaveBeenCalledWith('无法打开指南', url);
        alert.mockRestore();
        renderer.act(() => tree.unmount());
    });

    it('opens the configured external guide URL', () => {
        let tree!: renderer.ReactTestRenderer;

        renderer.act(() => {
            tree = renderer.create(
                <SettingsGuideLink
                    title="Import guide"
                    description="Import setup details."
                    url="https://docs.mindwtr.app/import/"
                    testID="guide-link"
                />,
            );
        });

        renderer.act(() => {
            const link = tree.root.findAll((node) => (
                node.props.testID === 'guide-link' && typeof node.props.onPress === 'function'
            ))[0];
            link?.props.onPress();
        });

        expect(openURL).toHaveBeenCalledWith(
            'https://docs.mindwtr.app/import/',
        );
    });
});

describe('MenuItem', () => {
    it('exposes and visually reflects its disabled state', () => {
        let tree!: renderer.ReactTestRenderer;

        renderer.act(() => {
            tree = renderer.create(
                <MenuItem
                    disabled
                    onPress={vi.fn()}
                    title="Open sandbox"
                />,
            );
        });

        const button = tree.root.find((node) => node.props.accessibilityRole === 'button');
        expect(button.props.disabled).toBe(true);
        expect(button.props.accessibilityState).toEqual({ disabled: true });
        expect(button.props.style).toEqual(expect.arrayContaining([
            expect.objectContaining({ opacity: 0.5 }),
        ]));
    });
});

describe('native settings history', () => {
    it('pushes one new child, ignores a duplicate tap and accepts another selection after returning', () => {
        let open!: ReturnType<typeof useSettingsNavigation>['open'];
        function Menu() {
            open = useSettingsNavigation('main').open;
            return null;
        }
        let tree!: renderer.ReactTestRenderer;
        renderer.act(() => { tree = renderer.create(<Menu />); });
        renderer.act(() => { open('main'); open('appearance'); open('appearance'); });
        expect(router.push.mock.calls).toEqual([[{ pathname: '/settings', params: { settingsScreen: 'appearance' } }]]);
        focus.active = false;
        renderer.act(() => tree.update(<Menu />));
        renderer.act(() => open('tasks'));
        expect(router.push).toHaveBeenCalledTimes(1);
        focus.active = true;
        renderer.act(() => tree.update(<Menu />));
        renderer.act(() => open('motion'));
        expect(router.push).toHaveBeenLastCalledWith({ pathname: '/settings', params: { settingsScreen: 'motion' } });
        renderer.act(() => tree.unmount());
    });

    it('pops instead of adding a main route, including from the header of a deeply linked subpage', () => {
        router.push.mockClear();
        router.back.mockClear();
        let open!: ReturnType<typeof useSettingsNavigation>['open'];
        function Child() {
            open = useSettingsNavigation('gtd').open;
            return null;
        }
        let tree!: renderer.ReactTestRenderer;
        renderer.act(() => { tree = renderer.create(<Child />); });
        renderer.act(() => { open('gtd'); open('main'); open('main'); });
        expect(router.back).toHaveBeenCalledTimes(1);
        renderer.act(() => tree.update(<SettingsTopBar title="Motion" />));
        const back = tree.root.findByProps({ accessibilityLabel: 'common.back' }).props.onPress;
        renderer.act(() => { back(); back(); });
        expect(router.back).toHaveBeenCalledTimes(2);
        expect(router.push).not.toHaveBeenCalled();
        renderer.act(() => tree.unmount());
    });
});
