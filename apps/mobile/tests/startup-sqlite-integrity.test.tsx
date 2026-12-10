import { createRequire } from 'node:module';
import React from 'react';
import { TextInput } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  flushPendingSave, noopStorage, resetForTests, runSerializedSyncDocumentOperation,
  setStorageAdapter, SqliteAdapter, useTaskStore, type AppData, type SqliteClient, type Task,
} from '@mindwtr/core';
import { useRootLayoutStartup } from '@/hooks/root-layout/use-root-layout-startup';
import CaptureScreen from '@/app/capture-modal';
import FocusChecklistPage from '@/app/check-focus';

const { getBackup } = vi.hoisted(() => ({ getBackup: vi.fn<() => Promise<AppData | null>>() }));
vi.mock('@/lib/storage-adapter', () => ({ getMobileStartupSnapshotFromBackup: getBackup }));
vi.mock('@/lib/analytics-heartbeat', () => ({ getMobileStartupAnalyticsContext: async () => ({}) }));
vi.mock('@/lib/notification-service', () => ({ startMobileNotifications: async () => {} }));
vi.mock('@/lib/widget-service', () => ({ updateMobileWidgetFromStore: async () => {} }));
vi.mock('@/lib/sync-service-utils', () => ({ coerceSupportedBackend: () => 'off', resolveBackend: () => 'off' }));
vi.mock('@/lib/cloudkit-sync', () => ({ isCloudKitAvailable: () => false }));
vi.mock('@/lib/app-log', () => ({ logError: async () => {}, logInfo: async () => {} }));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: { getItem: async () => null } }));
vi.mock('expo-router', () => ({ useRouter: () => ({ canGoBack: () => false, replace: vi.fn() }), useLocalSearchParams: () => ({ id: 'A' }) }));
vi.mock('@/contexts/language-context', () => ({ useLanguage: () => ({ t: (key: string) => key }) }));
vi.mock('@/hooks/use-theme-colors', () => ({ useThemeColors: () => ({ text: '#333333' }) }));
vi.mock('@/contexts/toast-context', () => ({ useToast: () => ({ showToast: vi.fn() }), ToastViewport: () => null }));
vi.mock('@/lib/ai-config', () => ({ loadAIKey: async () => '', isAIKeyRequired: () => false }));
vi.mock('@/components/themed-alert', () => ({ ThemedAlertHost: () => null }));
vi.mock('@/components/sandbox-workspace-cue', () => ({ SandboxWorkspaceCue: () => null }));
vi.mock('@/lib/attachment-sync-utils', () => ({ getAttachmentsDir: async () => '' }));
vi.mock('@/lib/task-meta-navigation', () => ({ openTaskScreen: vi.fn() }));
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

describe('mobile captures during SQLite startup', () => {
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
