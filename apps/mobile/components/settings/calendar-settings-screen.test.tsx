import React from 'react';
import { Alert, ScrollView } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { zhHans } from '../../../../packages/core/src/i18n/locales/zh-Hans';
import { CalendarSettingsScreen } from './calendar-settings-screen';

const mock = vi.hoisted(() => ({
    feed: { id: 'work', name: '工作', url: 'https://example.test/work.ics', enabled: true },
    update: vi.fn(), save: vi.fn(), toast: vi.fn(), fetch: vi.fn(),
}));
vi.mock('@mindwtr/core', async original => ({
    ...await original<typeof import('@mindwtr/core')>(),
    useTaskStore: () => ({ settings: {}, updateSettings: mock.update }),
}));
vi.mock('expo-document-picker', () => ({}));
vi.mock('@/lib/external-calendar', () => ({
    getExternalCalendars: async () => [mock.feed],
    getSystemCalendarSettings: async () => ({ enabled: false, selectAll: true, selectedCalendarIds: [] }),
    getSystemCalendarPermissionStatus: async () => 'denied',
    saveExternalCalendars: mock.save,
    fetchExternalCalendarEvents: mock.fetch,
}));
vi.mock('@/lib/calendar-push-sync', () => ({
    getCalendarPushEnabled: async () => false,
    getCalendarWritePermissionStatus: async () => 'denied',
    getCalendarPushTargetCalendarId: async () => null,
}));
vi.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: React.PropsWithChildren) => children }));
vi.mock('@/contexts/toast-context', () => ({ useToast: () => ({ showToast: mock.toast }) }));
vi.mock('@/contexts/theme-context', () => ({ useTheme: () => ({ themePreset: 'system' }) }));
vi.mock('@/hooks/use-theme-tokens', () => ({ useThemeTokens: () => ({ isMaterial: false }) }));
vi.mock('@/hooks/use-theme-colors', () => ({ useThemeColors: () => ({}) }));
vi.mock('@/hooks/use-filled-button-colors', () => ({ useFilledButtonColors: () => ({}) }));
vi.mock('./settings.shell', () => ({ SettingsTopBar: () => null, SettingsGuideLink: () => null }));
vi.mock('./settings.hooks', () => {
    const t = (key: string) => zhHans[key] ?? key;
    return {
        useSettingsLocalization: () => ({ isChineseLanguage: true, t, tr: t }),
        useSettingsScrollContent: () => ({}),
    };
});

describe('calendar subscription actions', () => {
    let tree: ReactTestRenderer;
    beforeEach(async () => {
        vi.clearAllMocks();
        await act(async () => { tree = create(<CalendarSettingsScreen />); });
    });
    afterEach(() => {
        if (tree) act(() => tree.unmount());
        vi.restoreAllMocks();
    });

    it('leaves unsaved URLs untouched when counting events from enabled sources', async () => {
        expect(tree.root.findByType(ScrollView).props.keyboardShouldPersistTaps).toBe('handled');
        expect(tree.root.findByProps({ testID: 'calendar-guide-link' }).props.title).toBe('日历设置指南');
        const input = () => tree.root.findByProps({ accessibilityLabel: 'ICS 地址' });
        expect(input().props.keyboardType).toBe('url');
        act(() => input().props.onChangeText('https://example.test/new.ics'));
        mock.fetch.mockResolvedValueOnce({ events: [] });
        await act(async () => tree.root.findByProps({ accessibilityLabel: '统计本月日程' }).props.onPress());
        expect(mock.fetch).toHaveBeenCalledWith(expect.any(Date), expect.any(Date));
        expect(mock.toast).toHaveBeenCalledWith(expect.objectContaining({ tone: 'info', message: expect.stringContaining('不含尚未添加的地址') }));
        expect(mock.save).not.toHaveBeenCalled();
        expect(input().props.value).toBe('https://example.test/new.ics');
    });

    it('requires explicit confirmation to remove a subscription', async () => {
        const alert = vi.spyOn(Alert, 'alert');
        const button = tree.root.findByProps({ accessibilityLabel: '移除 工作' });
        expect(button.props.style.minHeight).toBeGreaterThanOrEqual(44);
        const color = tree.root.findAll(node => node.props.accessibilityLabel?.startsWith('工作 #') && node.props.hitSlop === 4)[0];
        expect(color.props.style.width + 2 * color.props.hitSlop).toBeGreaterThanOrEqual(40);
        act(() => button.props.onPress());
        const [title, message, actions] = alert.mock.calls[0];
        expect(title).toContain('工作');
        expect(message).toContain('来源日历中的日程会保留');
        expect(actions?.[0].style).toBe('cancel');
        expect(mock.save).not.toHaveBeenCalled();
        expect(mock.update).not.toHaveBeenCalled();
        await act(async () => actions?.find(action => action.style === 'destructive')?.onPress?.());
        expect(mock.save).toHaveBeenCalledWith([]);
        expect(mock.update).toHaveBeenCalledWith({ externalCalendars: [] });
    });
});
