import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Platform } from 'react-native';
import {
  flushPendingSave, getPendingInitialStoreLoad, getStorageAdapter,
  noopStorage, setStorageAdapter, useTaskStore, type AppData,
} from '@mindwtr/core';
import { runContextAutomationHeadlessTask } from './context-automation-headless-task';

const { mobileStorage, quiesce, handle, dedupe, workspace } = vi.hoisted(() => ({
  mobileStorage: {
    getData: vi.fn<() => Promise<AppData>>(),
    saveData: vi.fn(async () => {}),
  },
  quiesce: vi.fn(async () => {}),
  handle: vi.fn(async () => {}),
  dedupe: vi.fn(() => false),
  workspace: { sandbox: false, bootstrap: null as Promise<unknown> | null },
}));
vi.mock('@mindwtr/core', async (original) => ({
  ...await original<typeof import('@mindwtr/core')>(), isSandboxMode: () => workspace.sandbox,
}));
vi.mock('./sandbox-workspace', () => ({ getMobileWorkspaceBootstrap: () => workspace.bootstrap }));
vi.mock('./storage-adapter', () => ({ mobileStorage, quiesceMobileStorage: quiesce }));
vi.mock('./context-automation-handler', () => ({
  handleContextAutomationPayload: handle, wasContextAutomationRecentlyHandled: dedupe, defaultContextAutomationText: vi.fn(),
}));
const payload = { action: 'activate', context: '@desk' };
const personal: AppData = { tasks: [], projects: [], sections: [], areas: [], people: [], settings: { deviceId: 'personal' } };
beforeEach(() => {
  vi.clearAllMocks();
  workspace.sandbox = false;
  workspace.bootstrap = null;
  vi.stubGlobal('__DEV__', false);
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
  setStorageAdapter(noopStorage);
  useTaskStore.setState(useTaskStore.getInitialState());
  mobileStorage.getData.mockResolvedValue(personal);
});
afterEach(async () => {
  await flushPendingSave();
  setStorageAdapter(noopStorage);
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
  vi.unstubAllGlobals();
});

describe('headless context automation storage ownership', () => {
  it('loads the personal store in a dedicated headless runtime', async () => {
    await runContextAutomationHeadlessTask(payload);
    expect(getStorageAdapter()).toBe(mobileStorage);
    expect(useTaskStore.getState().settings.deviceId).toBe('personal');
    expect(handle).toHaveBeenCalledOnce();
  });

  it('waits for a foreground personal load without resetting the queued capture', async () => {
    setStorageAdapter(mobileStorage, { waitForInitialLoad: true });
    const gate = getPendingInitialStoreLoad();
    const capture = useTaskStore.getState().addTask('Foreground capture');
    // Keep a rejected cancellation observable by this test as well.
    void capture.catch(() => {});
    const headless = runContextAutomationHeadlessTask(payload);
    await vi.waitFor(() => expect(dedupe).toHaveBeenCalled());
    expect(getPendingInitialStoreLoad()).toBe(gate);
    expect(mobileStorage.getData).not.toHaveBeenCalled();
    expect(handle).not.toHaveBeenCalled();
    await useTaskStore.getState().fetchData();
    await Promise.all([capture, headless]);
    expect(useTaskStore.getState().tasks.map((task) => task.title)).toEqual(['Foreground capture']);
    expect(mobileStorage.getData).toHaveBeenCalledOnce();
    expect(handle).toHaveBeenCalledOnce();
  });

  it('leaves the active sandbox adapter and personal storage alone', async () => {
    const sandbox = { ...noopStorage };
    setStorageAdapter(sandbox);
    workspace.sandbox = true;
    await runContextAutomationHeadlessTask(payload);
    expect(getStorageAdapter()).toBe(sandbox);
    expect(mobileStorage.getData).not.toHaveBeenCalled();
    expect(quiesce).not.toHaveBeenCalled();
    expect(handle).not.toHaveBeenCalled();
  });

  it('waits for a foreground boot request to select its sandbox', async () => {
    let finish!: () => void;
    workspace.bootstrap = new Promise<void>((done) => { finish = done; });
    const headless = runContextAutomationHeadlessTask(payload);
    await vi.waitFor(() => expect(dedupe).toHaveBeenCalled());
    expect(mobileStorage.getData).not.toHaveBeenCalled();
    workspace.sandbox = true;
    finish();
    await headless;
    expect(mobileStorage.getData).not.toHaveBeenCalled();
    expect(handle).not.toHaveBeenCalled();
  });
});
