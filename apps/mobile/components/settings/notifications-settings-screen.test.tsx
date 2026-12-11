import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NotificationsSettingsScreen } from './notifications-settings-screen';
import { SettingRow, SettingToggleRow } from './setting-row';

const native = vi.hoisted(() => ({
    permission: vi.fn(async (): Promise<{ granted: boolean | null; canAskAgain: boolean }> => ({ granted: false, canAskAgain: true })),
    request: vi.fn(async () => ({ granted: false, canAskAgain: false })),
    intent: vi.fn(async () => undefined),
    appSettings: vi.fn(async () => undefined),
    exact: vi.fn(async (): Promise<boolean | null> => false),
    openExact: vi.fn(async () => undefined),
    start: vi.fn(async () => undefined),
    send: vi.fn(async (): Promise<Awaited<ReturnType<typeof import('@/lib/notification-service').sendMobileImmediateNotification>>> => 'submitted'),
    toast: vi.fn(),
    update: vi.fn(async () => undefined),
    listeners: new Set<(state: string) => void>(),
}));
vi.mock('react-native', async (importOriginal) => {
    const actual = await importOriginal<typeof import('react-native')>();
    return {
        ...actual,
        Platform: { ...actual.Platform, OS: 'android', Version: 34 },
        Linking: { openSettings: native.appSettings, sendIntent: native.intent },
        AppState: { addEventListener: (_: string, listener: (state: string) => void) => {
            native.listeners.add(listener);
            return { remove: () => native.listeners.delete(listener) };
        } },
    };
});
vi.mock('expo-application', () => ({ applicationId: 'com.example.dev' }));
vi.mock('@mindwtr/core', async (importOriginal) => ({
    ...await importOriginal<typeof import('@mindwtr/core')>(),
    useTaskStore: () => ({ settings: { notificationsEnabled: false }, updateSettings: native.update }),
}));
vi.mock('@react-native-community/datetimepicker', () => ({ default: () => null }));
vi.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: React.PropsWithChildren) => children }));
vi.mock('@/contexts/language-context', () => ({ useLanguage: () => ({ language: 'zh', t: (key: string) => key }) }));
vi.mock('@/contexts/toast-context', () => ({ useToast: () => ({ showToast: native.toast }) }));
vi.mock('@/hooks/use-theme-colors', () => ({ useThemeColors: () => ({}) }));
vi.mock('@/hooks/use-theme-tokens', () => ({ useThemeTokens: () => ({ isMaterial: false }) }));
vi.mock('./settings.shell', () => ({ SettingsTopBar: () => null }));
vi.mock('./settings.hooks', async () => {
    const { zhHans } = await import('../../../../packages/core/src/i18n/locales/zh-Hans');
    return {
        useSettingsScrollContent: () => ({}),
        useSettingsLocalization: () => ({ language: 'zh', t: (key: string) => zhHans[key] ?? key }),
    };
});
vi.mock('@/lib/notification-service', () => ({
    getNotificationPermissionStatus: native.permission,
    requestNotificationPermission: native.request,
    startMobileNotifications: native.start,
    sendMobileImmediateNotification: native.send,
}));
vi.mock('@/lib/persistent-capture-notification', () => ({ isPersistentCaptureSupported: () => false }));
vi.mock('@/lib/exact-alarm-permission', () => ({
    isExactAlarmPermissionRelevant: () => true,
    refreshExactAlarmPermission: native.exact,
    openExactAlarmSettings: native.openExact,
}));

describe('Android reminder permission recovery', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        native.listeners.clear();
        native.permission.mockResolvedValue({ granted: false, canAskAgain: true });
        native.request.mockResolvedValue({ granted: false, canAskAgain: false });
        native.exact.mockResolvedValue(false);
        native.send.mockResolvedValue('submitted');
    });

    it('opens app-specific notification settings after permanent denial, then refreshes both independent permissions on return', async () => {
        let tree!: ReactTestRenderer;
        await act(async () => { tree = create(<NotificationsSettingsScreen />); });
        try {
            expect(native.request).not.toHaveBeenCalled();
            const ordinary = () => tree.root.findAllByType(SettingRow).find(row => row.props.label === '系统通知权限');
            expect(ordinary()?.props.description).toBe('未授权');
            const taskReminders = tree.root.findAllByType(SettingToggleRow).find(row => row.props.label === '任务提醒')!;
            await act(async () => { taskReminders.props.onChange(true); });
            expect(native.update).not.toHaveBeenCalled();
            expect(ordinary()?.props.description).toBe('已拒绝');
            const buttons = (label: string) => tree.root.findAll(node => node.props.accessibilityLabel === label && typeof node.props.onPress === 'function');
            expect(buttons('打开系统通知设置').length).toBeGreaterThan(0);
            await act(async () => { await buttons('打开系统通知设置')[0].props.onPress(); });
            expect(native.intent).toHaveBeenCalledWith('android.settings.APP_NOTIFICATION_SETTINGS', [
                { key: 'android.provider.extra.APP_PACKAGE', value: 'com.example.dev' },
            ]);
            expect(native.openExact).not.toHaveBeenCalled();
            native.permission.mockResolvedValue({ granted: true, canAskAgain: true });
            await act(async () => { native.listeners.forEach(listener => listener('active')); });
            expect(buttons('打开系统通知设置')).toHaveLength(0);
            expect(ordinary()?.props.description).toBe('已授权');
            const testNotification = tree.root.findAllByType(SettingRow).find(row => row.props.label === '发送测试通知')!;
            expect(testNotification.props.description).toBe('仅测试即时通知。');
            await act(async () => { await testNotification.props.onPress(); });
            expect(native.send).toHaveBeenCalledWith('测试通知', '仅测试即时通知。', { kind: 'test' });
            expect(native.toast).toHaveBeenCalledWith(expect.objectContaining({ message: '已提交通知请求，请查看系统通知栏。' }));
            expect(buttons('允许').length).toBeGreaterThan(0);
            await act(async () => { await buttons('允许')[0].props.onPress(); });
            expect(native.openExact).toHaveBeenCalledOnce();
            native.exact.mockResolvedValue(true);
            await act(async () => { native.listeners.forEach(listener => listener('active')); });
            const exact = tree.root.findAllByType(SettingRow).find(row => row.props.label === '精确闹钟权限');
            expect(exact?.props.description).toBe('已授权');
            expect(native.update).not.toHaveBeenCalled();
        } finally {
            act(() => tree.unmount());
        }
        expect(native.listeners.size).toBe(0);
    });

    it.each([
        ['unavailable', '即时通知模块不可用。'],
        ['permission-denied', '系统通知权限已关闭，请查看系统设置。'],
        ['permission-unknown', '无法读取权限状态'],
        ['failed', '未能提交通知请求，请重试。'],
    ] as const)('explains the %s test notification result and refreshes stale permission', async (result, message) => {
        native.permission.mockResolvedValue({ granted: true, canAskAgain: true });
        let tree!: ReactTestRenderer;
        await act(async () => { tree = create(<NotificationsSettingsScreen />); });
        try {
            const row = () => tree.root.findAllByType(SettingRow).find(node => node.props.label === '发送测试通知');
            const permissionChanged = result === 'permission-denied' || result === 'permission-unknown';
            if (permissionChanged) native.permission.mockResolvedValue({ granted: result === 'permission-denied' ? false : null, canAskAgain: false });
            native.send.mockResolvedValue(result);
            await act(async () => { await row()!.props.onPress(); });
            expect(native.toast).toHaveBeenCalledWith(expect.objectContaining({ title: '测试通知', message }));
            expect(Boolean(row())).toBe(!permissionChanged);
            expect(native.request).not.toHaveBeenCalled();
        } finally {
            act(() => tree.unmount());
        }
    });

    it('offers system settings when ordinary permission is unknown and refreshes to a grant on return', async () => {
        native.permission.mockResolvedValue({ granted: null, canAskAgain: false });
        let tree!: ReactTestRenderer;
        await act(async () => { tree = create(<NotificationsSettingsScreen />); });
        try {
            const row = (label: string) => tree.root.findAllByType(SettingRow).find(node => node.props.label === label);
            expect(row('系统通知权限')?.props.description).toBe('无法读取权限状态');
            expect(row('发送测试通知')).toBeUndefined();
            const settings = tree.root.findAll(node => node.props.accessibilityLabel === '打开系统通知设置' && typeof node.props.onPress === 'function');
            await act(async () => { await settings[0].props.onPress(); });
            expect(native.intent).toHaveBeenCalledOnce();
            native.permission.mockResolvedValue({ granted: true, canAskAgain: false });
            await act(async () => { native.listeners.forEach(listener => listener('active')); });
            expect(row('系统通知权限')?.props.description).toBe('已授权');
            expect(row('发送测试通知')).toBeDefined();
        } finally {
            act(() => tree.unmount());
        }
    });

    it('does not start another permission read if a submission finishes after leaving settings', async () => {
        type Result = Awaited<ReturnType<typeof native.send>>;
        let finish!: (result: Result) => void;
        native.send.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
        native.permission.mockResolvedValue({ granted: true, canAskAgain: true });
        let tree!: ReactTestRenderer;
        await act(async () => { tree = create(<NotificationsSettingsScreen />); });
        const row = tree.root.findAllByType(SettingRow).find(node => node.props.label === '发送测试通知')!;
        const submission: Promise<void> = row.props.onPress();
        act(() => tree.unmount());
        await act(async () => {
            finish('permission-denied');
            await submission;
        });
        expect(native.permission).toHaveBeenCalledOnce();
    });

    it('keeps a newer permission request visible when startup and foreground reads finish late', async () => {
        type Permission = Awaited<ReturnType<typeof native.permission>>;
        const pending: ((value: Permission) => void)[] = [];
        native.permission.mockImplementation(() => new Promise(resolve => pending.push(resolve)));
        native.request.mockResolvedValue({ granted: true, canAskAgain: true });
        let tree!: ReactTestRenderer;
        await act(async () => { tree = create(<NotificationsSettingsScreen />); });
        try {
            await act(async () => { native.listeners.forEach(listener => listener('active')); });
            expect(pending).toHaveLength(2);
            const reminders = tree.root.findAllByType(SettingToggleRow).find(row => row.props.label === '任务提醒')!;
            await act(async () => { reminders.props.onChange(true); });
            await act(async () => {
                pending[1]({ granted: false, canAskAgain: false });
                pending[0]({ granted: false, canAskAgain: true });
            });
            const ordinary = tree.root.findAllByType(SettingRow).find(row => row.props.label === '系统通知权限')!;
            expect(ordinary.props.description).toBe('已授权');
            await act(async () => { native.listeners.forEach(listener => listener('active')); });
        } finally {
            act(() => tree.unmount());
        }
        expect(native.listeners.size).toBe(0);
        await act(async () => { pending[2]({ granted: false, canAskAgain: false }); });
        expect(native.update).toHaveBeenCalledOnce();
    });

    it('falls back to app details on a device without the notification settings intent', async () => {
        native.permission.mockResolvedValue({ granted: false, canAskAgain: false });
        native.intent.mockRejectedValueOnce(new Error('Activity not found'));
        native.exact.mockResolvedValue(null);
        let tree!: ReactTestRenderer;
        await act(async () => { tree = create(<NotificationsSettingsScreen />); });
        try {
            const exact = tree.root.findAllByType(SettingRow).find(row => row.props.label === '精确闹钟权限');
            expect(exact?.props.description).toBe('无法读取权限状态');
            const reminders = tree.root.findAllByType(SettingToggleRow).find(row => row.props.label === '任务提醒')!;
            await act(async () => { reminders.props.onChange(true); });
            expect(native.appSettings).toHaveBeenCalledOnce();
            expect(native.request).not.toHaveBeenCalled();
            expect(native.update).not.toHaveBeenCalled();
        } finally {
            act(() => tree.unmount());
        }
    });

    it('discards grants from a disabled permission reader until a fresh read finishes', async () => {
        const { useSystemNotificationPermission } = await import('./use-system-notification-permission');
        type Permission = Awaited<ReturnType<typeof native.permission>>;
        const pending: ((permission: Permission) => void)[] = [];
        native.permission.mockImplementation(() => new Promise(resolve => pending.push(resolve)));
        let current: Permission | null = null;
        const Reader = ({ enabled }: { enabled: boolean }) => {
            current = useSystemNotificationPermission(enabled).permission;
            return null;
        };
        let tree!: ReactTestRenderer;
        await act(async () => { tree = create(<Reader enabled />); });
        try {
            await act(async () => { pending[0]({ granted: true, canAskAgain: false }); });
            expect(current).toEqual({ granted: true, canAskAgain: false });
            await act(async () => { native.listeners.forEach(listener => listener('active')); });
            await act(async () => { tree.update(<Reader enabled={false} />); });
            expect(current).toBeNull();
            expect(native.listeners.size).toBe(0);
            await act(async () => { tree.update(<Reader enabled />); });
            await act(async () => { pending[1]({ granted: true, canAskAgain: false }); });
            expect(current).toBeNull();
            await act(async () => { pending[2]({ granted: false, canAskAgain: false }); });
            expect(current).toEqual({ granted: false, canAskAgain: false });
        } finally {
            act(() => tree.unmount());
        }
    });
});
