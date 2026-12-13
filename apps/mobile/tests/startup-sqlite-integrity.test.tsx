import { createRequire } from 'node:module';
import React from 'react';
import { Text, TextInput, TouchableOpacity } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  flushPendingSave, noopStorage, resetForTests, runSerializedSyncDocumentOperation,
  setStorageAdapter, SqliteAdapter, useTaskStore, type AppData, type SqliteClient, type Task,
} from '@mindwtr/core';
import { useRootLayoutStartup } from '@/hooks/root-layout/use-root-layout-startup';
import { AppPressable } from '@/components/app-pressable';
import CaptureScreen from '@/app/capture-modal';
import FocusChecklistPage from '@/app/check-focus';
import { useTaskEditState } from '@/components/task-edit/use-task-edit-state';

const { getBackup, leaveCapture } = vi.hoisted(() => ({
  getBackup: vi.fn<() => Promise<AppData | null>>(), leaveCapture: vi.fn(),
}));
const phases = vi.hoisted(() => ({ afterStoreApply: undefined as (() => Promise<void>) | undefined }));
vi.mock('../../../packages/core/src/startup-profiler', async (original) => {
  const actual = await original<typeof import('../../../packages/core/src/startup-profiler')>();
  return { ...actual, measureCoreStartupPhase: async <T,>(phase: string, work: () => T | Promise<T>) => {
    const result = await actual.measureCoreStartupPhase(phase, work);
    if (phase === 'core.fetch_data.zustand_set_state') await phases.afterStoreApply?.();
    return result;
  } };
});
vi.mock('@/lib/storage-adapter', () => ({ getMobileStartupSnapshotFromBackup: getBackup }));
vi.mock('@/lib/analytics-heartbeat', () => ({ getMobileStartupAnalyticsContext: async () => ({}) }));
vi.mock('@/lib/notification-service', () => ({ startMobileNotifications: async () => {} }));
vi.mock('@/lib/widget-service', () => ({ updateMobileWidgetFromStore: async () => {} }));
vi.mock('@/lib/sync-service-utils', () => ({ coerceSupportedBackend: () => 'off', resolveBackend: () => 'off' }));
vi.mock('@/lib/cloudkit-sync', () => ({ isCloudKitAvailable: () => false }));
vi.mock('@/lib/app-log', () => ({ logError: async () => {}, logInfo: async () => {} }));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: { getItem: async () => null } }));
vi.mock('expo-router', () => ({ useRouter: () => ({ canGoBack: () => false, replace: leaveCapture }), useLocalSearchParams: () => ({ id: 'A' }) }));
vi.mock('@react-navigation/native', () => ({
  useIsFocused: () => true,
  useNavigation: () => ({ isFocused: () => true, addListener: () => () => {} }),
}));
vi.mock('@/contexts/language-context', () => ({ useLanguage: () => ({ t: (key: string) => key }) }));
vi.mock('@/hooks/use-theme-tokens', () => ({ useThemeTokens: () => ({ isMaterial: false }) }));
vi.mock('@/hooks/use-theme-colors', () => ({ useThemeColors: () => ({ text: '#333333' }) }));
vi.mock('@/contexts/toast-context', () => ({ useToast: () => ({ showToast: vi.fn() }), ToastViewport: () => null }));
vi.mock('@/lib/ai-config', () => ({ loadAIKey: async () => '', isAIKeyRequired: () => false }));
vi.mock('@/components/themed-alert', () => ({ ThemedAlertHost: () => null }));
vi.mock('@/components/sandbox-workspace-cue', () => ({ SandboxWorkspaceCue: () => null }));
vi.mock('@/lib/attachment-sync-utils', () => ({ getAttachmentsDir: async () => '' }));
vi.mock('@/lib/task-meta-navigation', () => ({ openTaskScreen: vi.fn() }));
vi.mock('@/lib/hardware-back', () => ({ addHardwareBackPressListener: () => ({ remove: () => {} }) }));
vi.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
vi.mock('lucide-react-native', () => ({ Check: () => null, Plus: () => null, Trash2: () => null }));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: (props: React.PropsWithChildren) => props.children,
  useSafeAreaInsets: () => ({ left: 0, right: 0, top: 0, bottom: 0 }),
}));

type Statement = {
  run: (...params: unknown[]) => unknown;
  all: (...params: unknown[]) => unknown[];
  get: (...params: unknown[]) => unknown;
};
type Database = { exec: (sql: string) => void; prepare: (sql: string) => Statement; close: () => void };
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as { DatabaseSync: new (path: string) => Database };
const client = (db: Database): SqliteClient => ({
  run: async (sql, params = []) => { db.prepare(sql).run(...params); },
  all: async <T,>(sql: string, params: unknown[] = []) => db.prepare(sql).all(...params) as T[],
  get: async <T,>(sql: string, params: unknown[] = []) => db.prepare(sql).get(...params) as T | undefined,
  exec: async (sql) => { db.exec(sql); },
});
const date = '2026-09-01T00:00:00Z';
const task = (id: string): Task => ({
  id, title: id, status: 'inbox', tags: [], contexts: [], createdAt: date, updatedAt: date,
});
const data: AppData = {
  tasks: [task('A'), task('B')], projects: [], sections: [], areas: [],
  people: [{ id: 'P', name: 'Person', createdAt: date, updatedAt: date }],
  settings: { deviceId: 'test', language: 'en' },
};
const captureId = '00000000-0000-4000-8000-00000000000c';
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}

function Startup({ onRender, onRetry, capture = false }: {
  onRender: (ready: boolean, canonical: boolean) => void; onRetry?: (retry: () => void) => void; capture?: boolean;
}) {
  const { dataReady, canonicalDataReady, loadFailed, retryLoad } = useRootLayoutStartup({
    analyticsHeartbeatUrl: '', appVersion: 'test', isExpoGo: false, isFossBuild: true, storageInitError: null,
  });
  onRender(dataReady, canonicalDataReady);
  if (loadFailed) onRetry?.(retryLoad);
  return dataReady && capture ? <CaptureScreen /> : null;
}
let tree: ReactTestRenderer;
let db: Database;
beforeEach(() => {
  phases.afterStoreApply = undefined;
  resetForTests();
  useTaskStore.setState(useTaskStore.getInitialState());
  getBackup.mockReset();
  db = new DatabaseSync(':memory:');
});
afterEach(async () => {
  await act(async () => tree?.unmount());
  await flushPendingSave();
  setStorageAdapter(noopStorage);
  db.close();
});

describe('capture route dismissal during SQLite startup', () => {
  it('settles the cancelled save when the pending workspace is replaced', async () => {
    leaveCapture.mockClear();
    const sqlite = new SqliteAdapter(client(db));
    await sqlite.saveData(data);
    const read = deferred();
    setStorageAdapter({
      getData: async () => { await read.promise; return sqlite.getData(); },
      saveData: (snapshot) => sqlite.saveData(snapshot),
    }, { waitForInitialLoad: true });
    const loading = useTaskStore.getState().fetchData();
    await act(async () => { tree = create(<CaptureScreen />); });
    act(() => tree.root.findByType(TextInput).props.onChangeText('Old workspace'));
    act(() => { tree.root.findByType(TextInput).props.onSubmitEditing(); });
    await act(async () => tree.unmount());
    await act(async () => { setStorageAdapter(noopStorage); read.resolve(); await loading; });
    expect((await sqlite.getData()).tasks.map((entry) => entry.title).sort()).toEqual(['A', 'B']);
    expect(leaveCapture).not.toHaveBeenCalled();
  });

  it.each([
    ['single', 'cancel'], ['bulk', 'cancel'], ['single', 'unmount'], ['bulk', 'unmount'],
  ])('discards an uncommitted %s capture on %s', async (mode, dismissal) => {
    leaveCapture.mockClear();
    const sqlite = new SqliteAdapter(client(db));
    await sqlite.saveData(data);
    const read = deferred();
    setStorageAdapter({
      getData: async () => { await read.promise; return sqlite.getData(); },
      saveData: (snapshot) => sqlite.saveData(snapshot),
    }, { waitForInitialLoad: true });
    const loading = useTaskStore.getState().fetchData();
    await act(async () => { tree = create(<CaptureScreen />); });
    const input = () => tree.root.findByType(TextInput);
    const button = (label: string) => tree.root.findAll(node => node.type === TouchableOpacity || node.type === AppPressable)
      .find((node) => node.findAllByType(Text).some((text) => text.props.children === label))!;
    act(() => input().props.onChangeText(mode === 'bulk' ? 'Cancelled first\nCancelled second' : 'Cancelled single'));
    act(() => { input().props.onSubmitEditing(); });
    if (mode === 'bulk') act(() => { button('Create tasks').props.onPress(); });
    if (dismissal === 'cancel') act(() => { button('common.cancel').props.onPress(); });
    await act(async () => tree.unmount());
    await act(async () => { read.resolve(); await loading; });
    await flushPendingSave();
    expect(db.prepare('SELECT title FROM tasks ORDER BY title').all()).toEqual([{ title: 'A' }, { title: 'B' }]);
    expect(leaveCapture).toHaveBeenCalledTimes(dismissal === 'cancel' ? 1 : 0);
  });
});

describe('mobile captures during SQLite startup', () => {
  it.each(['before SQL', 'after application 1', 'after application 2', 'after application 3', 'after acknowledgement'])
  ('does not replace applied SQL when the pending A-only preview arrives %s', async (order) => {
    const sqlite = new SqliteAdapter(client(db));
    await sqlite.saveData(data);
    const read = deferred();
    const preview = deferred();
    const afterApplication = deferred();
    const acknowledge = vi.fn();
    phases.afterStoreApply = () => afterApplication.promise;
    setStorageAdapter({ getData: async () => { await read.promise; return sqlite.getData(); },
      saveData: (snapshot) => sqlite.saveData(snapshot), acknowledgeDataLoad: acknowledge }, { waitForInitialLoad: true });
    getBackup.mockImplementation(async () => { await preview.promise; return { ...data, tasks: [task('A')], people: [] }; });
    const rendered = vi.fn();
    await act(async () => { tree = create(<Startup onRender={rendered} />); });
    if (order === 'before SQL') await act(async () => { preview.resolve(); });
    await act(async () => { read.resolve(); });
    expect(useTaskStore.getState().tasks.map((row) => row.id)).toEqual(['A', 'B']);
    expect(useTaskStore.getState().people.map((row) => row.id)).toEqual(['P']);
    expect(acknowledge).not.toHaveBeenCalled();
    if (order.startsWith('after application')) await act(async () => { preview.resolve(); });
    const captured = useTaskStore.getState().addTask('C', undefined, { captureId });
    await act(async () => { afterApplication.resolve(); });
    if (order === 'after acknowledgement') await act(async () => { preview.resolve(); });
    await captured;
    await flushPendingSave();
    expect(rendered).toHaveBeenLastCalledWith(true, true);
    expect(db.prepare('SELECT title FROM tasks ORDER BY title').all()).toEqual([{ title: 'A' }, { title: 'B' }, { title: 'C' }]);
    expect(db.prepare('SELECT id FROM people').all()).toEqual([{ id: 'P' }]);
  });

  it('reopens the foreground write barrier when storage becomes read-only after readiness', async () => {
    const sqlite = new SqliteAdapter(client(db));
    await sqlite.saveData(data);
    const listeners = new Set<() => void>();
    let recovery = { generation: 0, readOnly: false };
    const transition = (readOnly: boolean) => {
      recovery = { generation: recovery.generation + 1, readOnly };
      for (const listener of listeners) listener();
    };
    const resume = deferred();
    const saveData = vi.fn(async (next: AppData) => {
      if (recovery.readOnly) throw new Error('Canonical recovery required');
      await sqlite.saveData(next);
    });
    const storage = { getData: async () => { if (recovery.readOnly) await resume.promise; return sqlite.getData(); }, saveData,
      getRecoveryState: () => recovery,
      subscribeRecoveryState: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; },
      acknowledgeDataLoad: () => { if (recovery.readOnly) transition(false); },
    };
    setStorageAdapter(storage, { waitForInitialLoad: true });
    getBackup.mockResolvedValue(null);
    const rendered = vi.fn();
    await act(async () => { tree = create(<Startup onRender={rendered} />); });
    expect(rendered).toHaveBeenLastCalledWith(true, true);
    await sqlite.saveData({ ...data, tasks: [...data.tasks, task('Recovered')] });
    const succeeded = vi.fn();
    let add!: Promise<unknown>;
    await act(async () => { transition(true); add = useTaskStore.getState().addTask('C', undefined, { captureId }).then(succeeded); });
    const early = succeeded.mock.calls.length;
    const whileBlocked = rendered.mock.lastCall?.[1];
    const retry = useTaskStore.getState().retryPersistence();
    void retry.catch(() => {});
    await act(async () => { resume.resolve(); });
    await Promise.all([add, retry]);
    expect(succeeded).toHaveBeenCalledTimes(1);
    expect(early).toBe(0);
    expect(whileBlocked).toBe(false);
    await flushPendingSave();
    expect(rendered).toHaveBeenLastCalledWith(true, true);
    expect(db.prepare('SELECT title FROM tasks ORDER BY title').all()).toEqual(['A','B','C','Recovered'].map((title) => ({ title })));
    expect(db.prepare('SELECT id FROM people').all()).toEqual([{ id: 'P' }]);
  });

  it('recovers an already queued save and a new capture on each banner retry without a mounted root', async () => {
    const sqlite = new SqliteAdapter(client(db));
    await sqlite.saveData(data);
    const listeners = new Set<() => void>();
    let recovery = { generation: 0, readOnly: false };
    let delayRead: ReturnType<typeof deferred> | undefined;
    let requiredRow: string | undefined;
    const staleWrites: string[] = [];
    const transition = (readOnly: boolean) => {
      recovery = { generation: recovery.generation + 1, readOnly };
      listeners.forEach((listener) => listener());
    };
    setStorageAdapter({
      getData: async () => {
        const snapshot = await sqlite.getData();
        const delay = delayRead;
        delayRead = undefined;
        if (delay) await delay.promise;
        return snapshot;
      },
      saveData: async (next) => {
        if (recovery.readOnly) throw new Error('Read-only');
        if (requiredRow && !next.tasks.some((row) => row.id === requiredRow)) staleWrites.push(requiredRow);
        await sqlite.saveData(next);
      },
      getRecoveryState: () => recovery,
      subscribeRecoveryState: (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
      acknowledgeDataLoad: () => { if (recovery.readOnly) transition(false); },
    }, { waitForInitialLoad: true });
    listeners.add(() => {
      // A lifecycle subscriber can flush synchronously inside storage's ACK.
      if (!recovery.readOnly) void flushPendingSave().catch(() => {});
    });
    const store = useTaskStore.getState();
    await store.fetchData();
    await flushPendingSave();
    for (const round of [1, 2]) {
      await store.addTask(`Pending ${round}`);
      await store.updateTask('A', { description: `Typed ${round}` });
      const disk = await sqlite.getData();
      const renamed = disk.tasks.map((row) => row.id === 'A'
        ? { ...row, title: `Recovered A ${round}`, rev: round * 9, revBy: 'peer' }
        : row);
      await sqlite.saveData({ ...disk, people: [], tasks: [...renamed, task(`Recovered ${round}`)] });
      requiredRow = `Recovered ${round}`;
      transition(true);
      const add = store.addTask(`Queued ${round}`);
      void add.catch(() => {});
      try {
        await store.retryPersistence();
      } finally {
        // Allow subsequent tests to reset the store even on an expected red run.
        if (recovery.readOnly) transition(false);
      }
      await add;
      await flushPendingSave();
      const latest = await sqlite.getData();
      expect(latest.tasks.map((row) => row.title)).toEqual(expect.arrayContaining([
        'B', `Pending ${round}`, `Queued ${round}`, `Recovered ${round}`,
      ]));
      expect(latest.tasks.find((row) => row.id === 'A')).toMatchObject({
        title: `Recovered A ${round}`, description: `Typed ${round}`, rev: round * 9 + 1, revBy: 'test',
      });
      expect(latest.people).toEqual([]);
    }
    expect(staleWrites).toEqual([]);
    expect(recovery.generation).toBe(4);
    const beforeRecovery = deferred();
    delayRead = beforeRecovery;
    const stale = store.fetchData({ silent: true });
    await vi.waitFor(() => expect(delayRead).toBeUndefined());
    const disk = await sqlite.getData();
    await sqlite.saveData({ ...disk, tasks: [...disk.tasks, task('New generation')] });
    transition(true);
    await store.fetchData();
    expect(useTaskStore.getState()._tasksById.has('New generation')).toBe(true);
    beforeRecovery.resolve();
    await stale;
    expect(useTaskStore.getState()._tasksById.has('New generation')).toBe(true);
  });

  it.each([true, false])('saves independent captures after recovery (edited checklist item removed: %s)', async (removed) => {
    const sqlite = new SqliteAdapter(client(db));
    const item = (id: string, title: string) => ({ id, title, isCompleted: false });
    await sqlite.saveData({ ...data, tasks: [{ ...task('A'), checklist: [item('X', 'Original')] }, task('B')] });
    let recovery = { generation: 0, readOnly: false };
    const listeners = new Set<() => void>();
    const transition = (readOnly: boolean) => {
      recovery = { generation: recovery.generation + 1, readOnly };
      listeners.forEach((listener) => listener());
    };
    setStorageAdapter({
      getData: () => sqlite.getData(),
      saveData: (snapshot) => sqlite.saveData(snapshot),
      getRecoveryState: () => recovery,
      subscribeRecoveryState: (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
      acknowledgeDataLoad: () => { if (recovery.readOnly) transition(false); },
    }, { waitForInitialLoad: true });
    const store = useTaskStore.getState();
    await store.fetchData();
    await flushPendingSave();
    expect((await store.updateTask('A', { checklist: [item('X', 'Unsaved local draft')] })).success).toBe(true);
    expect((await store.updateTask('B', { description: 'Typed note for missing task' })).success).toBe(true);
    expect((await store.addTask('Before quarantine')).success).toBe(true);
    const disk = await sqlite.getData();
    const recoveredChecklist = [...(removed ? [] : [item('X', 'Original')]), item('Y', 'Recovered')];
    await sqlite.saveData({ ...disk, tasks: [{ ...disk.tasks[0], rev: 9, revBy: 'peer', checklist: recoveredChecklist }] });
    transition(true);
    const queued = store.addTask('During quarantine');
    void queued.catch(() => {});
    try {
      const errors: unknown[] = [];
      for (let i = 0; i < 3; i++) {
        await store.retryPersistence().catch((error) => errors.push(error));
      }
      expect.soft(errors).toEqual([]);
      expect((await sqlite.getData()).tasks.map((row) => row.title).sort()).toEqual([
        'A', 'Before quarantine', 'During quarantine',
      ]);
      expect((await queued).success).toBe(true);
      expect((await store.addTask('After recovery')).success).toBe(true);
      await flushPendingSave();
      const saved = await sqlite.getData();
      expect(saved.tasks.map((row) => row.title).sort()).toEqual(['A', 'After recovery', 'Before quarantine', 'During quarantine']);
      const savedTask = saved.tasks.find((row) => row.id === 'A');
      const noteDraft = { id: 'B', title: 'B', description: 'Typed note for missing task' };
      if (removed) {
        expect(savedTask).toMatchObject({ rev: 9, revBy: 'peer', checklist: [item('Y', 'Recovered')] });
        expect(JSON.stringify(saved)).not.toContain('Unsaved local draft');
        expect(useTaskStore.getState().recoveryConflictDrafts).toEqual([{ id: 'X', title: 'Unsaved local draft' }, noteDraft]);
      } else {
        expect(savedTask).toMatchObject({ rev: 10, revBy: 'test', checklist: [item('X', 'Unsaved local draft'), item('Y', 'Recovered')] });
        expect(useTaskStore.getState().recoveryConflictDrafts).toEqual([noteDraft]);
      }
    } finally {
      if (recovery.readOnly) {
        transition(false);
        setStorageAdapter(noopStorage);
      }
    }
  });

  it('keeps the original checklist base after a conflict and a second keystroke', async () => {
    const sqlite = new SqliteAdapter(client(db));
    const item = (id: string) => ({ id, title: id, isCompleted: false });
    await sqlite.saveData({ ...data, tasks: [{ ...task('A'), checklist: [item('Y')] }] });
    const read = deferred();
    setStorageAdapter({ getData: async () => { await read.promise; return sqlite.getData(); }, saveData: (s) => sqlite.saveData(s) }, { waitForInitialLoad: true });
    getBackup.mockResolvedValue({ ...data, tasks: [{ ...task('A'), checklist: [item('X')] }] });
    await act(async () => { tree = create(<><Startup onRender={() => {}} /><FocusChecklistPage /></>); });
    const input = () => tree.root.findByType(TextInput);
    await act(async () => { input().props.onChangeText('X1'); });
    await act(async () => { read.resolve(); });
    expect((await sqlite.getData()).tasks[0].checklist).toEqual([item('Y')]);
    expect(input().props.value).toBe('X1');
    await act(async () => { input().props.onChangeText('X12'); });
    await flushPendingSave();
    expect((await sqlite.getData()).tasks[0].checklist).toEqual([item('Y')]);
    expect(input().props.value).toBe('X12');
  });

  it.each([false, true])('rebases a normal editor draft saved after startup (removed in SQL: %s)', async (removed) => {
    const sqlite = new SqliteAdapter(client(db));
    const item = (id: string) => ({ id, title: id, isCompleted: false });
    const sqlItems = removed ? [item('Y')] : [item('X'), item('Y')];
    await sqlite.saveData({ ...data, tasks: [{ ...task('A'), checklist: sqlItems }] });
    const read = deferred();
    setStorageAdapter({ getData: async () => { await read.promise; return sqlite.getData(); }, saveData: (s) => sqlite.saveData(s) }, { waitForInitialLoad: true });
    getBackup.mockResolvedValue({ ...data, tasks: [{ ...task('A'), checklist: [item('X')] }] });
    let editor!: ReturnType<typeof useTaskEditState>;
    const onClose = vi.fn();
    const onSaveError = vi.fn();
    function Editor() {
      const tasks = useTaskStore((state) => state.tasks);
      editor = useTaskEditState({ task: tasks[0] ?? null, tasks, sections: [], visible: true,
        onSave: (id, patch) => useTaskStore.getState().updateTask(id, patch), onSaveError, onClose,
        resetCopilotStateRef: React.useRef(() => {}),
      });
      return null;
    }
    await act(async () => { tree = create(<><Startup onRender={() => {}} /><Editor /></>); });
    await act(async () => { editor.setChecklist([{ ...item('X'), title: 'typed' }]); });
    await act(async () => { read.resolve(); });
    const concurrentItems = [...sqlItems, item('Z')];
    await act(async () => { await useTaskStore.getState().updateTask('A', { checklist: concurrentItems }); });
    for (let attempt = 0; attempt < (removed ? 2 : 1); attempt++) {
      let saved!: boolean;
      await act(async () => { saved = await editor.draftLifecycle.save(); });
      await flushPendingSave();
      expect((await sqlite.getData()).tasks[0].checklist).toEqual(removed ? concurrentItems : [{ ...item('X'), title: 'typed' }, item('Y'), item('Z')]);
      expect(saved).toBe(!removed);
    }
    expect(onClose).toHaveBeenCalledTimes(removed ? 0 : 1);
    expect(onSaveError).toHaveBeenCalledTimes(removed ? 2 : 0);
  });
  it('accepts a draft with no backup while SQL is suspended and saves it once after loading', async () => {
    const sqlite = new SqliteAdapter(client(db));
    await sqlite.saveData(data);
    const read = deferred();
    const saveData = vi.fn((snapshot: AppData) => sqlite.saveData(snapshot));
    setStorageAdapter({ getData: async () => { await read.promise; return sqlite.getData(); }, saveData }, { waitForInitialLoad: true });
    const backup = deferred();
    getBackup.mockImplementation(async () => { await backup.promise; return null; });
    const rendered = vi.fn();
    await act(async () => { tree = create(<Startup capture onRender={rendered} />); });
    expect(rendered).toHaveBeenLastCalledWith(true, false);
    const input = () => tree.root.findByType(TextInput);
    act(() => { input().props.onChangeText('Typing before SQLite'); });
    expect(input().props.value).toBe('Typing before SQLite');
    act(() => { input().props.onSubmitEditing(); input().props.onSubmitEditing(); });
    await flushPendingSave();
    expect(saveData).not.toHaveBeenCalled();
    await act(async () => { backup.resolve(); read.resolve(); });
    await flushPendingSave();
    expect(db.prepare('SELECT title FROM tasks ORDER BY title').all()).toEqual([
      { title: 'A' }, { title: 'B' }, { title: 'Typing before SQLite' },
    ]);
  });

  it.each([
    { order: 'an older backup first', preview: [task('A')], early: true },
    { order: 'an up-to-date backup first', preview: data.tasks, early: true },
    { order: 'SQLite first', preview: data.tasks, early: false },
    { order: 'a backup with a stale title at the same revision', preview: [{ ...task('A'), title: 'Stale backup title' }], early: true },
  ])('preserves every task and person with $order', async ({ preview, early }) => {
    const sqlite = new SqliteAdapter(client(db));
    await sqlite.saveData(data);
    const read = deferred();
    const backup = deferred();
    const acknowledge = vi.fn();
    const saveData = vi.fn((snapshot: AppData) => sqlite.saveData(snapshot));
    getBackup.mockImplementation(async () => { await backup.promise; return { ...data, tasks: preview }; });
    setStorageAdapter({
      getData: async () => {
        const snapshot = await sqlite.getData();
        await read.promise;
        return snapshot;
      },
      acknowledgeDataLoad: acknowledge,
      saveData,
    }, { waitForInitialLoad: true });
    if (early) backup.resolve();
    else read.resolve();
    const rendered = vi.fn();
    await act(async () => { tree = create(<Startup onRender={rendered} />); });
    expect(rendered).toHaveBeenLastCalledWith(true, !early);
    const beforePeople = useTaskStore.getState().people.map((entry) => entry.id);

    const { addTask } = useTaskStore.getState();
    const capture = addTask('C', undefined, { captureId });
    const replay = addTask('C', undefined, { captureId });
    // Even a lifecycle flush before SQLite is released must leave the preview on screen only.
    await flushPendingSave();
    await act(async () => { read.resolve(); backup.resolve(); });
    await Promise.all([capture, replay]);
    await flushPendingSave();
    expect(db.prepare('SELECT title FROM tasks ORDER BY title').all()).toEqual([
      { title: 'A' }, { title: 'B' }, { title: 'C' },
    ]);
    expect(db.prepare('SELECT id FROM people').all()).toEqual([{ id: 'P' }]);
    expect(beforePeople).toEqual(['P']);
    expect(acknowledge.mock.invocationCallOrder[0]).toBeLessThan(saveData.mock.invocationCallOrder[0]);
    expect(rendered).toHaveBeenLastCalledWith(true, true);
  });

  it.each(['read-only copy', 'read failure'])('holds edits and sync until an explicit retry after a %s', async (failure) => {
    const sqlite = new SqliteAdapter(client(db));
    await sqlite.saveData(data);
    const readOnly: AppData = { ...data, tasks: [task('A')], people: undefined };
    const getData = vi.fn(async () => sqlite.getData());
    if (failure === 'read-only copy') getData.mockResolvedValueOnce(readOnly);
    else getData.mockRejectedValueOnce(new Error('Storage temporarily unavailable'));
    const saveData = vi.fn((snapshot: AppData) => sqlite.saveData(snapshot));
    setStorageAdapter({ getData, saveData, isReadOnlySnapshot: (snapshot) => snapshot === readOnly }, { waitForInitialLoad: true });
    getBackup.mockResolvedValue(null);
    const rendered = vi.fn();
    const onRetry = vi.fn<(retry: () => void) => void>();
    await act(async () => { tree = create(<Startup onRender={rendered} onRetry={onRetry} />); });
    const capture = useTaskStore.getState().addTask('C', undefined, { captureId });
    const edit = useTaskStore.getState().updateTask('B', { title: 'Edited B' });
    const readFromSync = vi.fn(() => useTaskStore.getState()._allTasks.map((entry) => entry.title));
    const sync = runSerializedSyncDocumentOperation(readFromSync);
    await flushPendingSave();
    expect(rendered).toHaveBeenLastCalledWith(true, false);
    expect(readFromSync).not.toHaveBeenCalled();
    expect(saveData).not.toHaveBeenCalled();
    expect(onRetry).toHaveBeenCalled();
    await act(async () => { onRetry.mock.lastCall![0](); });
    await Promise.all([capture, edit, sync]);
    await flushPendingSave();
    expect(rendered).toHaveBeenLastCalledWith(true, true);
    expect(readFromSync).toHaveBeenCalledOnce();
    expect(db.prepare('SELECT title FROM tasks ORDER BY title').all()).toEqual([
      { title: 'A' }, { title: 'C' }, { title: 'Edited B' },
    ]);
    expect(db.prepare('SELECT id FROM people').all()).toEqual([{ id: 'P' }]);
  });

  it('applies the edited checklist ID and preference leaf without replacing later SQLite values', async () => {
    const sqlite = new SqliteAdapter(client(db));
    const item = { id: 'one', title: 'Old title', isCompleted: false };
    const newer = { id: 'two', title: 'From SQLite', isCompleted: false };
    const removed = { id: 'gone', title: 'Removed in SQLite', isCompleted: false };
    const preview: AppData = {
      ...data, tasks: [{ ...task('A'), checklist: [item] }, { ...task('B'), checklist: [removed] }],
      settings: { deviceId: 'test', gtd: { autoArchiveDays: 0, focusTaskLimit: 1 } },
    };
    await sqlite.saveData({
      ...data, tasks: [{ ...task('A'), checklist: [newer, { ...item, title: 'Renamed in SQLite' }] }, task('B')],
      settings: { deviceId: 'test', gtd: { autoArchiveDays: 14, focusTaskLimit: 1, defaultAreaMode: 'active' } },
    });
    const read = deferred();
    setStorageAdapter({ getData: async () => { await read.promise; return sqlite.getData(); }, saveData: (snapshot) => sqlite.saveData(snapshot) },
      { waitForInitialLoad: true });
    getBackup.mockResolvedValue(preview);
    await act(async () => { tree = create(<Startup onRender={() => {}} />); });
    const state = useTaskStore.getState();
    const toggle = state.updateTask('A', { checklist: [{ ...item, isCompleted: true }] });
    const editRemovedItem = state.updateTask('B', { checklist: [{ ...removed, title: 'Editing a removed item' }] });
    const preference = state.updateSettings({ gtd: { ...state.settings.gtd, focusTaskLimit: 4 } });
    await act(async () => { read.resolve(); });
    await expect(toggle).resolves.toMatchObject({ success: true });
    await expect(editRemovedItem).resolves.toMatchObject({ success: false });
    await preference;
    await flushPendingSave();
    const saved = await sqlite.getData();
    expect(saved.tasks.find((entry) => entry.id === 'A')?.checklist).toEqual([
      newer, { ...item, title: 'Renamed in SQLite', isCompleted: true },
    ]);
    expect(saved.tasks.find((entry) => entry.id === 'B')?.checklist ?? []).toEqual([]);
    expect(saved.settings.gtd).toMatchObject({ autoArchiveDays: 14, defaultAreaMode: 'active', focusTaskLimit: 4 });
  });

  it('replays two opposite toggles entered in the checklist editor in order', async () => {
    const sqlite = new SqliteAdapter(client(db));
    const item = { id: 'one', title: 'First item', isCompleted: false };
    const newer = { id: 'extra', title: 'SQLite only', isCompleted: false };
    const preview = { ...data, tasks: [{ ...task('A'), checklist: [item] }] };
    await sqlite.saveData({ ...data, tasks: [{ ...task('A'), checklist: [newer, item] }] });
    const read = deferred();
    setStorageAdapter({ getData: async () => { await read.promise; return sqlite.getData(); }, saveData: (snapshot) => sqlite.saveData(snapshot) },
      { waitForInitialLoad: true });
    getBackup.mockResolvedValue(preview);
    await act(async () => { tree = create(<><Startup onRender={() => {}} /><FocusChecklistPage /></>); });
    const checkbox = () => tree.root.findByProps({ accessibilityRole: 'checkbox', accessibilityLabel: item.title });
    act(() => { checkbox().props.onPress(); });
    expect(checkbox().props.accessibilityState.checked).toBe(true);
    act(() => { checkbox().props.onPress(); });
    expect(checkbox().props.accessibilityState.checked).toBe(false);
    await act(async () => { read.resolve(); });
    await flushPendingSave();
    expect((await sqlite.getData()).tasks[0].checklist).toEqual([newer, item]);
  });

  it('waits for a new direct read if storage invalidates its acknowledgement during hydration', async () => {
    const sqlite = new SqliteAdapter(client(db));
    await sqlite.saveData(data);
    const acknowledgeDataLoad = vi.fn().mockReturnValueOnce(false).mockReturnValue(true);
    const saveData = vi.fn((snapshot: AppData) => sqlite.saveData(snapshot));
    setStorageAdapter({ getData: () => sqlite.getData(), saveData, acknowledgeDataLoad }, { waitForInitialLoad: true });
    getBackup.mockResolvedValue(null);
    const rendered = vi.fn();
    const retry = vi.fn<(action: () => void) => void>();
    await act(async () => { tree = create(<Startup onRender={rendered} onRetry={retry} />); });
    const capture = useTaskStore.getState().addTask('C', undefined, { captureId });
    await flushPendingSave();
    expect(rendered).toHaveBeenLastCalledWith(true, false);
    expect(saveData).not.toHaveBeenCalled();
    await act(async () => { retry.mock.lastCall![0](); });
    await capture;
    await flushPendingSave();
    expect((await sqlite.getData()).tasks.map((entry) => entry.title).sort()).toEqual(['A', 'B', 'C']);
  });

  it('keeps project attachments that arrived after the preview while adding a link', async () => {
    const sqlite = new SqliteAdapter(client(db));
    const link = (id: string) => ({ id, kind: 'link' as const, uri: `https://example.com/${id}`, title: id, createdAt: date, updatedAt: date });
    const project = { id: 'project', title: 'Project', status: 'active' as const, color: '#008800', order: 0, tagIds: [], createdAt: date, updatedAt: date };
    const preview = { ...data, projects: [{ ...project, attachments: [link('old')] }] };
    await sqlite.saveData({ ...data, projects: [{ ...project, attachments: [link('old'), link('from-sql')] }] });
    const read = deferred();
    setStorageAdapter({ getData: async () => { await read.promise; return sqlite.getData(); }, saveData: (snapshot) => sqlite.saveData(snapshot) },
      { waitForInitialLoad: true });
    getBackup.mockResolvedValue(preview);
    await act(async () => { tree = create(<Startup onRender={() => {}} />); });
    const addLink = useTaskStore.getState().updateProject(project.id, { attachments: [link('old'), link('new')] });
    await act(async () => { read.resolve(); });
    await expect(addLink).resolves.toMatchObject({ success: true });
    await flushPendingSave();
    expect((await sqlite.getData()).projects[0].attachments?.map(({ id }) => id)).toEqual(['old', 'from-sql', 'new']);
  });
});
