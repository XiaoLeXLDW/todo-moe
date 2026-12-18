import React from 'react';
import { FlatList, TextInput } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AboutSettingsScreen } from './about-settings-screen';
import { findSettingsMenuMatch } from './settings.constants';
import { MoePageSheetHost } from '@/moe/MoePageSheetHost';

const controls = vi.hoisted(() => ({
    language: 'en', openURL: vi.fn().mockResolvedValue(undefined), backs: new Set<() => boolean>(),
}));

vi.mock('react-native', async (original) => ({
    ...await original<typeof import('react-native')>(),
    Linking: { openURL: controls.openURL },
    Platform: { OS: 'android', Version: 35 },
    BackHandler: {
        addEventListener: (_: string, listener: () => boolean) => {
            controls.backs.add(listener);
            return { remove: () => controls.backs.delete(listener) };
        },
    },
}));
vi.mock('@/contexts/language-context', () => ({ useLanguage: () => ({ language: controls.language, t: (key: string) => key }) }));
vi.mock('@/hooks/use-theme-tokens', () => ({ useThemeTokens: () => ({ isMaterial: false }) }));
vi.mock('@/contexts/toast-context', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('@/hooks/use-reduced-motion', () => ({ useReducedMotion: () => true }));
vi.mock('@/hooks/use-theme-colors', () => ({ useThemeColors: () => ({
    bg: '#fff', cardBg: '#fff', border: '#ddd', text: '#111', secondaryText: '#666',
}) }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { version: '0.2.0', extra: { todoMoe: { versionCode: 40 } } } } }));
vi.mock('expo-application', () => ({ nativeApplicationVersion: '0.2.0', nativeBuildVersion: '40' }));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: { multiRemove: vi.fn(() => Promise.resolve()) } }));
vi.mock('react-native-safe-area-context', () => ({ SafeAreaView: 'SafeAreaView' }));
vi.mock('@/lib/app-identity', () => ({
    getAppIdentity: () => ({ channel: 'development', packageName: 'io.github.xiaolexldw.todomoe.dev' }),
    TODO_MOE_RELEASES_URL: 'https://example.test/releases',
    TODO_MOE_ISSUES_URL: 'https://example.test/issues/new',
    TODO_MOE_REPOSITORY: 'https://example.test',
}));
vi.mock('./settings.hooks', () => ({ useSettingsScrollContent: () => ({}) }));
vi.mock('./settings.shell', () => ({ SettingsTopBar: ({ title }: { title: string }) => <>{title}</> }));
vi.mock('../../moe/brand/icon.png', () => ({ default: 1 }));

let tree: ReactTestRenderer | undefined;
afterEach(() => { if (tree) act(() => tree!.unmount()); tree = undefined; });
const rendered = () => tree!.root.findAllByType('Text' as any)
    .flatMap(node => [node.props.children].flat(Infinity))
    .filter(value => typeof value === 'string' || typeof value === 'number')
    .join(' ');
const pressRow = (title: string) => {
    let node = tree!.root.findAllByType('Text' as any).find(item => item.props.children === title);
    if (!node) throw new Error(`No text found for ${title}`);
    while (node.parent && typeof node.props.onPress !== 'function') node = node.parent;
    if (typeof node.props.onPress !== 'function') throw new Error(`No pressable row found for ${title}`);
    node.props.onPress();
};

describe('Todo Moe about localization', () => {
    it('consumes Android Back one document at a time, retaining search until the reader closes', () => {
        controls.language = 'zh-Hans';
        act(() => { tree = create(<MoePageSheetHost><AboutSettingsScreen onUpdateBadgeChange={vi.fn()} /></MoePageSheetHost>); });
        const back = () => act(() => { expect([...controls.backs].at(-1)?.()).toBe(true); });
        act(() => pressRow('使用帮助'));
        expect(rendered()).toContain('快速开始');
        back();
        expect(rendered()).not.toContain('快速开始');
        expect(controls.backs.size).toBe(0);

        act(() => pressRow('开源许可与致谢'));
        const list = () => tree!.root.findByType(FlatList);
        const input = () => tree!.root.findByType(TextInput);
        act(() => input().props.onChangeText('  AGPL-3.0-only '));
        expect(list().props.keyboardShouldPersistTaps).toBe('handled');
        const item = list().props.data[0];
        expect(item.title).toContain('AGPL-3.0-only');
        act(() => list().props.renderItem({ item }).props.onPress());
        expect(rendered()).toContain('GNU AFFERO GENERAL PUBLIC LICENSE');
        back();
        expect(input().props.value).toBe('  AGPL-3.0-only ');
        expect(controls.backs.size).toBe(1);
        back();
        expect(controls.backs.size).toBe(0);
        act(() => pressRow('开源许可与致谢'));
        expect(input().props.value).toBe('');
    });

    it('follows the selected English language instead of leaving the product UI in Chinese', () => {
        controls.language = 'en';
        act(() => { tree = create(<AboutSettingsScreen onUpdateBadgeChange={vi.fn()} />); });
        expect(rendered()).toContain('Download & updates');
        expect(rendered()).toContain('Report a problem');
        expect(rendered()).not.toContain('关于 Todo Moe');
        expect(rendered()).not.toContain('反馈问题');
        act(() => pressRow('Help'));
        expect(rendered()).toContain('Quick start');
        expect(rendered()).not.toContain('快速开始');
    });

    it('retains the Chinese product copy for a Chinese locale', () => {
        controls.language = 'zh-Hans';
        act(() => { tree = create(<AboutSettingsScreen onUpdateBadgeChange={vi.fn()} />); });
        expect(rendered()).toContain('下载与更新');
        expect(rendered()).toContain('反馈问题');
        const match = findSettingsMenuMatch('about', '帮助与关于', key => key, '反馈问题', 'zh');
        expect(match?.title).toBe('反馈问题');
        act(() => pressRow(match!.title));
        expect(controls.openURL).toHaveBeenCalledWith('https://example.test/issues/new');
        act(() => pressRow('使用帮助'));
        expect(rendered()).toContain('快速开始');
    });
});
