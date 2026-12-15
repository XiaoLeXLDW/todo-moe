import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { Platform, ScrollView, Text } from 'react-native';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { listLocalDataSnapshots } from '@/lib/data-transfer';
import { DataSettingsScreen, SyncSettingsScreen } from './sync-settings-screen';

vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: { isFossBuild: true } } } }));
vi.mock('expo-router', () => ({ useRouter: () => ({}) }));
vi.mock('react-native-safe-area-context', () => ({ SafeAreaView: 'SafeAreaView' }));
vi.mock('@/hooks/use-theme-colors', () => ({ useThemeColors: () => ({}) }));
vi.mock('@/hooks/use-mobile-sync-badge', () => ({ useMobileSyncBadge: () => ({ refreshSyncBadgeConfig: vi.fn() }) }));
vi.mock('@/contexts/toast-context', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('@/components/app-pressable', () => ({ AppPressable: 'AppPressable' }));
vi.mock('@/lib/cloudkit-sync', () => ({ isCloudKitAvailable: () => true }));
vi.mock('@/lib/dropbox-oauth', () => ({}));
vi.mock('@/lib/dropbox-auth', () => ({}));
vi.mock('@/lib/sandbox-workspace', () => ({}));
vi.mock('@/lib/settings-utils', () => ({ logSettingsError: vi.fn() }));
vi.mock('@/lib/sync-service-utils', () => ({ classifySyncFailure: () => undefined }));
vi.mock('@/lib/analytics-heartbeat', () => ({
    resolveMobileAnalyticsVersion: () => '1', isMobileAnalyticsHeartbeatConfigured: () => false,
}));
vi.mock('@/lib/data-transfer', () => ({ listLocalDataSnapshots: vi.fn() }));
vi.mock('@/lib/sync-encryption-state', () => ({
    getSyncEncryptionDiagnosticsLines: async () => null, logSyncEncryptionDiagnosticsBlock: async () => {},
}));
vi.mock('./settings.shell', () => ({ MenuItem: 'MenuItem', SettingsGuideLink: 'Guide', SettingsTopBar: 'TopBar' }));
vi.mock('./settings.hooks', () => ({
    useSettingsLocalization: () => ({ language: 'zh', t: (key: string) => key, tr: (key: string) => key }),
    useSettingsScrollContent: () => ({}),
}));
vi.mock('./sync-settings-encryption-card', () => ({ SyncEncryptionCard: 'Encryption' }));
vi.mock('./use-sync-settings-store-slice', () => ({
    useSyncSettingsStoreSlice: () => ({ settings: { attachments: { pendingRemoteDeletes: ['x'] } } }),
}));
vi.mock('./use-sync-settings-transport-actions', () => ({
    useSyncSettingsTransportActions: () => ({ syncBackend: 'off', backgroundSyncInterval: 'off' }),
}));
vi.mock('./use-sync-settings-backup-actions', () => ({
    useSyncSettingsBackupActions: () => ({ formatRecoverySnapshotLabel: (name: string) => name }),
}));
vi.mock('@/lib/apple-reminders-import', () => ({}));
vi.mock('@/moe/MoeModal', () => ({ MoeModal: 'MoeModal', MoeModalPanel: 'MoeModalPanel' }));

describe('Android backup and sync destinations', () => {
    const original = Platform.OS;
    let tree: ReactTestRenderer;
    afterEach(() => {
        Platform.OS = original;
        act(() => tree?.unmount());
        vi.clearAllMocks();
    });

    it('keeps snapshot reads on demand in Backup and remote cleanup in Sync', async () => {
        Platform.OS = 'android';
        const labels = () => tree.root.findAllByType(Text).map((node) => node.props.children);
        const disclosure = { testID: 'recovery-snapshots-disclosure' };
        await act(async () => { tree = create(<SyncSettingsScreen />); });
        expect(tree.root.findAllByProps(disclosure)).toHaveLength(0);
        expect(labels()).toContain('settings.syncMobile.pendingRemoteDeletes');
        expect(labels()).not.toContain('iCloud');
        expect(tree.root.findByType(ScrollView).props.keyboardShouldPersistTaps).toBe('handled');
        await act(async () => { tree.update(<DataSettingsScreen />); });
        expect(labels()).not.toContain('settings.syncMobile.pendingRemoteDeletes');
        expect(labels()).not.toContain('settings.appleRemindersImport.appleReminders');
        expect(tree.root.findAllByProps(disclosure)).toHaveLength(1);
        expect(listLocalDataSnapshots).not.toHaveBeenCalled();
        vi.mocked(listLocalDataSnapshots).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(['saved']);
        const toggle = () => act(async () => { tree.root.findByProps(disclosure).props.onPress(); });
        await toggle();
        expect(labels()).toContain('mobile.backup.loadFailed');
        await toggle();
        await toggle();
        expect(listLocalDataSnapshots).toHaveBeenCalledTimes(2);
        expect(labels()).not.toContain('mobile.backup.loadFailed');
        expect(tree.root.findByProps({ testID: 'recovery-snapshot-saved' })).toBeDefined();
    });
});
