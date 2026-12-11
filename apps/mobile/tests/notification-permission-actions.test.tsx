import React from 'react';
import { act, create } from 'react-test-renderer';
import { flushPendingSave, useTaskStore } from '@mindwtr/core';
import { expect, it, vi } from 'vitest';

import { useRootLayoutNotificationOpenHandler } from '@/hooks/root-layout/use-root-layout-notification-open-handler';
import { useRootLayoutSyncEffects } from '@/hooks/root-layout/use-root-layout-sync-effects';
import { startMobileNotifications, stopMobileNotifications } from '@/lib/notification-service';

const device = vi.hoisted(() => ({
  granted: true,
  resumeListeners: new Set<(state: 'background' | 'active') => void>(),
  notificationListeners: new Map<string, (payload: unknown) => void>(),
  schedule: vi.fn(async (_details: { data: Record<string, string> }) => ({ id: 41 })),
  cancel: vi.fn(),
}));

vi.mock('react-native', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-native')>();
  return {
    ...actual,
    Platform: { ...actual.Platform, OS: 'android', Version: 32 },
    AppState: {
      currentState: 'active',
      addEventListener: (_event: string, listener: (state: 'background' | 'active') => void) => {
        device.resumeListeners.add(listener);
        return { remove: () => device.resumeListeners.delete(listener) };
      },
    },
    NativeModules: { RNAlarmNotification: {} },
    NativeEventEmitter: class {
      addListener(event: string, listener: (payload: unknown) => void) {
        device.notificationListeners.set(event, listener);
        return { remove: () => device.notificationListeners.delete(event) };
      }
    },
  };
});
vi.mock('react-native-alarm-notification', () => ({
  default: {
    parseDate: (date: Date) => date.toISOString(),
    scheduleAlarm: device.schedule,
    deleteAlarm: device.cancel,
    deleteRepeatingAlarm: vi.fn(),
    removeFiredNotification: vi.fn(),
    removeAllFiredNotifications: vi.fn(),
  },
}));
vi.mock('@/modules/notification-open-intents', () => ({
  areSystemNotificationsEnabled: () => device.granted,
  consumePendingNotificationOpenPayload: async () => null,
  ensureReminderNotificationChannel: vi.fn(),
  restorePersistentCaptureNotification: vi.fn(),
}));
vi.mock('expo-constants', () => ({ default: { expoConfig: {} } }));
vi.mock('@react-native-async-storage/async-storage', () => {
  const entries = new Map<string, string>();
  return { default: {
    getItem: async (key: string) => entries.get(key) ?? null,
    setItem: async (key: string, value: string) => { entries.set(key, value); },
    removeItem: async (key: string) => { entries.delete(key); },
  } };
});
vi.mock('@/lib/app-log', () => ({ isLoggingEnabled: () => false, logInfo: vi.fn(), logWarn: vi.fn(), logError: vi.fn() }));
vi.mock('@/lib/calendar-push-sync', () => ({ getCalendarPushEnabled: async () => false, stopCalendarPushSync: vi.fn() }));
vi.mock('@/lib/sync-service', () => ({ abortMobileSync: vi.fn(), performMobileSync: vi.fn(async () => ({ success: true })) }));
vi.mock('@/lib/background-sync-task', () => ({ syncMobileBackgroundSyncRegistration: async () => undefined }));
vi.mock('@/lib/cloudkit-sync', () => ({ subscribeToCloudKitChanges: () => () => undefined }));
vi.mock('@/lib/widget-service', () => ({ updateMobileWidgetFromStore: async () => true }));

function RootHooks({ router }: { router: { push: () => void } }) {
  useRootLayoutNotificationOpenHandler({ appReady: true, pathname: '/inbox', router });
  useRootLayoutSyncEffects({
    resolveText: (_key, fallback) => fallback,
    openNotificationsSettings: vi.fn(),
    openSyncSettings: vi.fn(),
    showToast: vi.fn(),
  });
  return null;
}

async function resumeWithPermission(granted: boolean) {
  await act(async () => {
    device.resumeListeners.forEach((listener) => listener('background'));
    device.granted = granted;
    device.resumeListeners.forEach((listener) => listener('active'));
  });
}

it('opens and completes a reminder after permission is disabled and restored on Android 12', async () => {
  const previousState = useTaskStore.getState();
  const dueDate = new Date(Date.now() + 3_600_000).toISOString();
  await previousState.addTask('Reminder', { status: 'next', dueDate });
  const taskId = useTaskStore.getState().tasks[0].id;
  const router = { push: vi.fn() };
  let root: ReturnType<typeof create> | undefined;
  try {
    await act(async () => { root = create(<RootHooks router={router} />); });
    await startMobileNotifications();
    expect(device.schedule).toHaveBeenCalledOnce();

    await resumeWithPermission(false);
    await vi.waitFor(() => expect(device.cancel).toHaveBeenCalledWith(41));
    expect(device.notificationListeners.size).toBe(0);

    await resumeWithPermission(true);
    await vi.waitFor(() => expect(device.schedule).toHaveBeenCalledTimes(2));
    const [{ data }] = device.schedule.mock.calls[1];
    expect(data.taskId).toBe(taskId);
    const tap = (actionIdentifier: string) =>
      device.notificationListeners.get('OnNotificationOpened')!({ data, actionIdentifier });
    await act(async () => { tap('open'); });
    expect.soft(router.push).toHaveBeenCalledWith({
      pathname: '/focus', params: { taskId, taskTab: 'view', openToken: expect.any(String) },
    });
    await act(async () => { tap('complete'); });
    expect.soft(useTaskStore.getState()._tasksById.get(taskId)?.status).toBe('done');

    await act(async () => root?.unmount());
    root = undefined;
    router.push.mockClear();
    tap('open');
    expect(router.push).not.toHaveBeenCalled();
  } finally {
    await act(async () => root?.unmount());
    await stopMobileNotifications();
    await flushPendingSave();
    useTaskStore.setState(previousState);
  }
});
