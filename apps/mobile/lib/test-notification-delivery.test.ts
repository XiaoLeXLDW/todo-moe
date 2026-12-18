import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sendMobileImmediateNotification, setNotificationOpenHandler } from './notification-service';
import { __localNotificationTestUtils } from './notification-service-local';

const native = vi.hoisted(() => ({
  canSend: true,
  send: vi.fn<(details: { data: Record<string, string> }) => void>(),
  schedule: vi.fn(),
  check: vi.fn(async () => true),
  request: vi.fn(async () => 'never_ask_again'),
  info: vi.fn(),
  listeners: new Map<string, (payload: unknown) => void>(),
}));

vi.mock('react-native', () => ({
  NativeModules: { RNAlarmNotification: {
    get sendNotification() { return native.canSend ? native.send : undefined; },
    scheduleAlarm: native.schedule,
  } },
  NativeEventEmitter: class {
    addListener(name: string, listener: (payload: unknown) => void) {
      native.listeners.set(name, listener);
      return { remove: () => native.listeners.delete(name) };
    }
  },
  Platform: { OS: 'android', Version: 34 },
  PermissionsAndroid: {
    PERMISSIONS: { POST_NOTIFICATIONS: 'POST_NOTIFICATIONS' },
    RESULTS: { GRANTED: 'granted', NEVER_ASK_AGAIN: 'never_ask_again' },
    check: native.check, request: native.request,
  },
}));
vi.mock('@mindwtr/core', () => ({ isSandboxMode: () => false }));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: {} }));
vi.mock('../moe/brand-text', () => ({ getMobileAppName: () => 'Todo Moe' }));
vi.mock('@/modules/notification-open-intents', () => ({ ensureReminderNotificationChannel: vi.fn() }));
vi.mock('./app-log', () => ({ logInfo: native.info, logWarn: vi.fn() }));

const submit = () => sendMobileImmediateNotification('Test notification', 'Immediate only', { kind: 'test' });

describe('immediate notification submission through the native alarm bridge', () => {
  beforeEach(() => {
    __localNotificationTestUtils.resetForTests();
    native.canSend = true;
    native.check.mockReset().mockResolvedValue(true);
    native.send.mockReset();
    vi.clearAllMocks();
  });

  it('returns a submission receipt and separates test taps and dismissals from pomodoro diagnostics', async () => {
    const onOpen = vi.fn();
    setNotificationOpenHandler(onOpen);
    expect(await submit()).toBe('submitted');
    const payload = native.send.mock.calls[0][0];
    expect(payload.data).toEqual({ kind: 'test' });
    native.listeners.get('OnNotificationOpened')!(payload);
    native.listeners.get('OnNotificationDismissed')!(payload);
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ kind: 'test' }));
    const pomodoroLogs = () => native.info.mock.calls.filter(([line]) => /Pomodoro notification (opened|dismissed)/.test(String(line)));
    expect(pomodoroLogs()).toHaveLength(0);
    for (const event of ['OnNotificationOpened', 'OnNotificationDismissed']) {
      native.listeners.get(event)!({ data: { kind: 'pomodoro' } });
    }
    expect(pomodoroLogs()).toHaveLength(2);
    expect(native.schedule).not.toHaveBeenCalled();
  });

  it('reports a missing immediate bridge without falling back to a scheduled alarm', async () => {
    native.canSend = false;
    expect(await submit()).toBe('unavailable');
    expect(native.schedule).not.toHaveBeenCalled();
  });

  it('reports revoked and unreadable permissions without prompting or submitting', async () => {
    native.check.mockResolvedValueOnce(false).mockRejectedValueOnce(new Error('permission read failed'));
    expect(await submit()).toBe('permission-denied');
    expect(await submit()).toBe('permission-unknown');
    expect(native.request).not.toHaveBeenCalled();
    expect(native.send).not.toHaveBeenCalled();
  });

  it('reports a native submission failure', async () => {
    native.send.mockImplementationOnce(() => { throw new Error('bridge dispatch failed'); });
    expect(await submit()).toBe('failed');
  });
});
