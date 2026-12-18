import { useEffect, useRef, useState } from 'react';
import { Alert, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { requireOptionalNativeModule } from 'expo-modules-core';

import {
    type AppData,
    canApplyInitialStorePreview,
    getPendingInitialStoreLoad,
    getStorageAdapter,
    hasActiveMobileNotificationFeature,
    SQLITE_SCHEMA_VERSION,
    useTaskStore,
} from '@mindwtr/core';

import { startMobileNotifications } from '@/lib/notification-service';
import { getMobileStartupSnapshotFromBackup } from '@/lib/storage-adapter';
import { updateMobileWidgetFromStore } from '@/lib/widget-service';
import { markStartupPhase, measureStartupPhase } from '@/lib/startup-profiler';
import { verifyPolyfills } from '@/utils/verify-polyfills';
import { logError, logInfo } from '@/lib/app-log';
import { coerceSupportedBackend, resolveBackend } from '@/lib/sync-service-utils';
import { SYNC_BACKEND_KEY } from '@/lib/sync-constants';
import { isCloudKitAvailable } from '@/lib/cloudkit-sync';
import { getMobileRecoveryText } from '@/moe/recovery-text';
import {
    getMobileStartupAnalyticsContext,
    sendMobileDailyHeartbeat,
} from '@/lib/analytics-heartbeat';

type UseRootLayoutStartupParams = {
    analyticsHeartbeatUrl: string;
    analyticsHeartbeatChannel?: string;
    appVersion: string;
    isExpoGo: boolean;
    isFossBuild: boolean;
    language?: string;
    sandboxMode?: boolean;
    storageInitError: Error | null;
};

const supportsNativeICloudSync = (): boolean =>
    Platform.OS === 'ios' && isCloudKitAvailable();

const getStartupLoggingReason = (loggingEnabled: boolean): string =>
    loggingEnabled ? 'user-enabled' : 'startup-force';

const hasRenderableStartupSnapshot = (data: AppData | null): data is AppData => {
    if (!data) return false;
    return [data.tasks, data.projects, data.sections, data.areas, data.people]
        .some((entities) => Array.isArray(entities) && entities.length > 0);
};

const applyStartupSnapshotToStore = (data: AppData): void => {
    const allTasks = Array.isArray(data.tasks) ? data.tasks : [];
    const allProjects = Array.isArray(data.projects) ? data.projects : [];
    const allSections = Array.isArray(data.sections) ? data.sections : [];
    const allAreas = Array.isArray(data.areas) ? data.areas : [];
    const settings = data.settings && typeof data.settings === 'object' ? data.settings : {};

    // Keep lastDataChangeAt untouched so the canonical storage fetch can still apply.
    useTaskStore.setState({
        settings,
        _allTasks: allTasks,
        _allProjects: allProjects,
        _allSections: allSections,
        _allAreas: allAreas,
        _allPeople: Array.isArray(data.people) ? data.people : [],
        isLoading: false,
        error: null,
    });
};

export function useRootLayoutStartup({
    analyticsHeartbeatUrl,
    analyticsHeartbeatChannel,
    appVersion,
    isExpoGo,
    isFossBuild,
    language = 'en',
    sandboxMode = false,
    storageInitError,
}: UseRootLayoutStartupParams) {
    const [dataReady, setDataReady] = useState(false);
    const [canonicalDataReady, setCanonicalDataReady] = useState(false);
    const [loadFailed, setLoadFailed] = useState(false);
    const [retry, setRetry] = useState(0);
    const retryLoadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const widgetRefreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const storageWarningShown = useRef(false);
    const recoveryAlertShown = useRef(false);
    const loadAttempts = useRef(0);
    const startupContextLogged = useRef(false);
    const previewShown = useRef(false);
    const languageRef = useRef(language);
    languageRef.current = language;

    useEffect(() => {
        if (storageInitError && !storageWarningShown.current) {
            storageWarningShown.current = true;
            Alert.alert(
                '⚠️ Storage Error',
                'Failed to initialize storage. Your data will NOT be saved. Please restart the app.\n\nError: ' + storageInitError.message,
                [{ text: 'OK' }]
            );
        }

        let cancelled = false;
        let canonical = false;
        loadAttempts.current = 0;
        setLoadFailed(false);
        const loadData = async () => {
            let applied = false;
            try {
                loadAttempts.current += 1;
                markStartupPhase('js.data_load.attempt_start', { attempt: loadAttempts.current });
                if (retryLoadTimer.current) {
                    clearTimeout(retryLoadTimer.current);
                    retryLoadTimer.current = null;
                }
                if (cancelled || storageInitError) {
                    return;
                }
                if (__DEV__) {
                    verifyPolyfills();
                }

                const store = useTaskStore.getState();
                const initialLoad = getPendingInitialStoreLoad();
                // Both the optional backup and SQLite can take time. Once the
                // write barrier is installed it is safe to start typing now.
                if (initialLoad && !sandboxMode) setDataReady(true);
                let canonicalFetchCompleted = false;
                const fetchPromise = measureStartupPhase('js.store.fetch_data', async () => {
                    await store.fetchData({
                        silent: true,
                        isResultStillRelevant: () => !cancelled,
                        onApplied: () => { applied = true; },
                    });
                    canonicalFetchCompleted = true;
                });
                if (!sandboxMode && !previewShown.current && initialLoad && canApplyInitialStorePreview(initialLoad) && loadAttempts.current === 1) {
                    void measureStartupPhase('js.store.backup_snapshot.read', async () =>
                        getMobileStartupSnapshotFromBackup()
                    ).then((startupSnapshot) => {
                        if (cancelled || canonicalFetchCompleted || !canApplyInitialStorePreview(initialLoad)) return;
                        if (hasRenderableStartupSnapshot(startupSnapshot)) {
                            previewShown.current = true;
                            applyStartupSnapshotToStore(startupSnapshot);
                            markStartupPhase('js.store.backup_snapshot.applied');
                        }
                    }).catch((error) => {
                        void logError(error, { scope: 'app', extra: { message: 'Failed to read startup backup snapshot' } });
                    });
                }
                await fetchPromise;
                if (cancelled) return;
                const loadedStore = useTaskStore.getState();
                setDataReady(true);
                // A second foreground reader can finish the same protected
                // load first. Only a fulfilled barrier proves it was applied.
                if (!applied && initialLoad && !getPendingInitialStoreLoad()) {
                    await initialLoad;
                    applied = true;
                }
                if (!applied) {
                    throw new Error(loadedStore.error ?? 'The authoritative local snapshot is not ready.');
                }
                const nextLoad = getPendingInitialStoreLoad();
                if (nextLoad && nextLoad !== initialLoad) {
                    setRetry((attempt) => attempt + 1);
                    return;
                }
                canonical = true;
                setCanonicalDataReady(true);
                setLoadFailed(false);
                recoveryAlertShown.current = false;
                markStartupPhase('js.local_data_ready');
                markStartupPhase('js.store.fetch_data.applied');
                if (!startupContextLogged.current) {
                    startupContextLogged.current = true;
                    if (sandboxMode) {
                        void logInfo('Sandbox workspace bootstrapped', {
                            scope: 'sandbox',
                            force: true,
                            extra: {
                                releaseCheck: 'v1.3.0/sandbox-workspace',
                                workspace: 'sandbox',
                            },
                        }).catch(() => {});
                    } else {
                    const rawBackend = await AsyncStorage.getItem(SYNC_BACKEND_KEY);
                    const syncBackend = coerceSupportedBackend(resolveBackend(rawBackend), supportsNativeICloudSync());
                    const analyticsContext = await getMobileStartupAnalyticsContext(
                        isFossBuild,
                        analyticsHeartbeatChannel
                    );
                    void logInfo('App started', {
                        scope: 'startup',
                        force: true,
                        extra: {
                            version: appVersion,
                            platform: analyticsContext.platform,
                            osMajor: analyticsContext.osMajor,
                            locale: analyticsContext.locale,
                            channel: analyticsContext.channel,
                            syncBackend,
                            schemaVersion: String(SQLITE_SCHEMA_VERSION),
                            deviceClass: analyticsContext.deviceClass,
                            buildType: isFossBuild ? 'foss' : 'standard',
                            loggingReason: getStartupLoggingReason(loadedStore.settings.diagnostics?.loggingEnabled === true),
                        },
                    }).catch(() => {});
                    if (Platform.OS === 'android') {
                        // #1150 proof: the native listener must have bounded OkHttp's connect
                        // before the first request, or an IPv6 blackhole still eats the 30 s timer.
                        const connectTimeoutMs = requireOptionalNativeModule<{ httpConnectTimeoutMs?: number }>('SyncFileLock')
                            ?.httpConnectTimeoutMs ?? 0;
                        void logInfo('Android HTTP connect timeout installed', {
                            scope: 'startup',
                            extra: {
                                releaseCheck: 'v1.2.8/android-http-connect-timeout',
                                connectTimeoutMs: String(connectTimeoutMs),
                            },
                        }).catch(() => {});
                    }
                    }
                }
                if (!sandboxMode && analyticsHeartbeatUrl) {
                    try {
                        await measureStartupPhase('js.analytics.heartbeat', async () => {
                            await sendMobileDailyHeartbeat(
                                {
                                    analyticsHeartbeatUrl,
                                    analyticsHeartbeatChannel,
                                    appVersion,
                                    isExpoGo,
                                    isFossBuild,
                                },
                                loadedStore.settings
                            );
                        });
                    } catch {
                        // Keep analytics heartbeat failures silent on mobile.
                    }
                }
                if (!sandboxMode && hasActiveMobileNotificationFeature(loadedStore.settings)) {
                    startMobileNotifications().catch((error) => {
                        void logError(error, { scope: 'app' });
                    });
                }
                if (!sandboxMode) {
                    updateMobileWidgetFromStore().catch((error) => {
                        void logError(error, { scope: 'app' });
                    });
                    if (widgetRefreshTimer.current) {
                        clearTimeout(widgetRefreshTimer.current);
                    }
                    widgetRefreshTimer.current = setTimeout(() => {
                        if (cancelled) return;
                        updateMobileWidgetFromStore().catch((error) => {
                            void logError(error, { scope: 'app' });
                        });
                    }, 800);
                }
                markStartupPhase('js.data_load.attempt_success', { attempt: loadAttempts.current });
            } catch (error) {
                markStartupPhase('js.data_load.attempt_error', { attempt: loadAttempts.current });
                void logError(error, { scope: 'app', extra: { message: 'Failed to load data' } });
                if (cancelled || applied || canonical) return;
                setDataReady(true);
                setLoadFailed(true);
                // SQLite can quarantine writes for a minute. Keep the same
                // waiting commands alive until a later direct read succeeds.
                const quickRetry = loadAttempts.current < 3;
                const delayMs = quickRetry ? 2000 : 60_000;
                retryLoadTimer.current = setTimeout(() => { void loadData(); }, delayMs);
                markStartupPhase('js.data_load.retry_scheduled', { attempt: loadAttempts.current, delayMs });
                if (quickRetry || recoveryAlertShown.current) return;
                recoveryAlertShown.current = true;
                // Android can present a capture sheet over the root retry button.
                const recoveryText = getMobileRecoveryText(languageRef.current);
                Alert.alert(
                    recoveryText.title,
                    recoveryText.detail,
                    [
                        { text: recoveryText.later, style: 'cancel' },
                        { text: recoveryText.retry, onPress: () => { if (!cancelled) setRetry((attempt) => attempt + 1); } },
                    ],
                );
            } finally {
                if (!cancelled) {
                    markStartupPhase('js.data_load.marked_ready');
                }
            }
        };

        const adapter = getStorageAdapter();
        const unsubscribe = adapter.subscribeRecoveryState?.(() => {
            if (!adapter.getRecoveryState?.().readOnly) {
                // A banner or another foreground reader may have supplied the
                // snapshot. The adapter notifies inside acknowledgeDataLoad,
                // before the store finishes applying its protected migration.
                const load = getPendingInitialStoreLoad();
                void load?.then(() => {
                    if (cancelled || getPendingInitialStoreLoad()) return;
                    canonical = true;
                    setCanonicalDataReady(true);
                    setLoadFailed(false);
                }).catch(() => {});
                return;
            }
            if (!canonical) return;
            canonical = false;
            setCanonicalDataReady(false);
            setLoadFailed(true);
            loadAttempts.current = 0;
            void loadData();
        });
        if (!storageInitError) {
            void loadData();
        }

        return () => {
            cancelled = true;
            unsubscribe?.();
            if (retryLoadTimer.current) {
                clearTimeout(retryLoadTimer.current);
                retryLoadTimer.current = null;
            }
            if (widgetRefreshTimer.current) {
                clearTimeout(widgetRefreshTimer.current);
                widgetRefreshTimer.current = null;
            }
        };
    }, [analyticsHeartbeatUrl, analyticsHeartbeatChannel, appVersion, isExpoGo, isFossBuild, retry, sandboxMode, storageInitError]);

    return { dataReady, canonicalDataReady, loadFailed, retryLoad: () => setRetry((attempt) => attempt + 1) };
}
