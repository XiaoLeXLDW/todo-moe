import { beforeEach, describe, expect, it, vi } from 'vitest';

const { delivered, mobileStorage, send, finishEvent, fetchData, quiesce } = vi.hoisted(() => ({
  delivered: new Map<string, string>(),
  mobileStorage: {},
  send: vi.fn(),
  finishEvent: vi.fn(),
  fetchData: vi.fn(),
  quiesce: vi.fn(),
}));

vi.mock('react-native', () => ({ AppRegistry: { registerHeadlessTask: vi.fn() }, Platform: { OS: 'android' } }));
vi.mock('expo-constants', () => ({ default: { expoConfig: {} } }));
vi.mock('@mindwtr/core', async (load) => ({
  ...await load<typeof import('@mindwtr/core')>(),
  getStorageAdapter: () => mobileStorage,
  getPendingInitialStoreLoad: () => null,
  useTaskStore: { getState: () => ({
    tasks: [{ id: 'next', title: 'Call mom', status: 'next', contexts: ['@parents'] }],
    projects: [], settings: {}, fetchData,
  }) },
}));
vi.mock('./storage-adapter', () => ({ mobileStorage, quiesceMobileStorage: quiesce }));
vi.mock('./sandbox-workspace', () => ({ getMobileWorkspaceBootstrap: () => null }));
vi.mock('./notification-service', () => ({ sendMobileImmediateNotification: send }));
vi.mock('@/modules/context-automation', () => ({ default: { finishEvent } }));

import { __resetContextAutomationDedupeForTests } from './context-automation-handler';
import { runContextAutomationHeadlessTask } from './context-automation-headless-task';

describe('Android context service redelivery', () => {
  const event = { action: 'activate', context: '@parents', eventId: 'd1898d74-9bce-46bd-802a-cd0dc83b2c9d' };
  beforeEach(() => {
    vi.clearAllMocks();
    __resetContextAutomationDedupeForTests();
    delivered.clear();
    fetchData.mockImplementation(async ({ onApplied }) => onApplied());
    // The notification sink replaces a row only if both calls carry the same ID.
    send.mockImplementation(async (_title, body, data) => {
      delivered.set(data.contextEventId ?? `unkeyed-${delivered.size}`, body);
    });
  });

  it('carries the same event identity to the notification after a fresh JS runtime', async () => {
    await runContextAutomationHeadlessTask(event);
    __resetContextAutomationDedupeForTests();
    await runContextAutomationHeadlessTask({ ...event, redelivered: true });
    expect([...delivered]).toEqual([[event.eventId, 'Call mom']]);
  });

  it('resumes unfinished work without letting the JS context throttle discard the redelivery', async () => {
    fetchData.mockRejectedValueOnce(new Error('interrupted'));
    await expect(runContextAutomationHeadlessTask(event)).rejects.toThrow('interrupted');
    expect(finishEvent).not.toHaveBeenCalled();
    await runContextAutomationHeadlessTask({ ...event, redelivered: true });
    expect([...delivered]).toEqual([[event.eventId, 'Call mom']]);
    expect(finishEvent).toHaveBeenCalledWith(event.eventId);
  });
});
