import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { SqliteAdapter, type AppData, type SqliteClient, type Task } from '@mindwtr/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const stored = vi.hoisted(() => new Map<string, string>());
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (key: string) => stored.get(key) ?? null,
    setItem: async (key: string, value: string) => { stored.set(key, value); },
    removeItem: async (key: string) => { stored.delete(key); },
  },
}));
vi.mock('react-native', async (importOriginal) => ({
  ...await importOriginal<typeof import('react-native')>(),
  Platform: { OS: 'android' }, NativeModules: { OPSQLite: {} },
}));
vi.mock('expo-constants', () => ({ default: { appOwnership: 'standalone' } }));
vi.mock('./widget-service', () => ({ updateMobileWidgetFromData: vi.fn() }));
vi.mock('./app-log', () => ({ logError: vi.fn(), logWarn: vi.fn(), logInfo: vi.fn() }));

import { __mobileStorageTestUtils as storage, getMobileStartupSnapshotFromBackup, mobileStorage } from './storage-adapter';

const key = 'mindwtr-data';
const reconcileKey = key + ':sqlite-json-reconcile-v1';
const at = '2026-07-01T01:00:00.000Z';
const task: Task = {
  id: 'legacy', title: '旧记录', status: 'next', tags: [], contexts: [], createdAt: at, updatedAt: at,
  taskMode: 'task', checklist: [
    { id: 'first', title: '第一项', isCompleted: true }, { id: 'last', title: '末项', isCompleted: false },
  ],
};
const legacy: AppData = {
  tasks: [task], projects: [], sections: [], areas: [], people: [], settings: { deviceId: 'legacy-device' },
};
let db: DatabaseSync;
let sql: SqliteAdapter;
let client: SqliteClient;
beforeEach(async () => {
  stored.clear();
  db = new DatabaseSync(':memory:');
  client = {
    exec: async (query) => { db.exec(query); },
    run: async (query, args = []) => { db.prepare(query).run(...args as SQLInputValue[]); },
    all: async <T>(query: string, args: unknown[] = []) => db.prepare(query).all(...args as SQLInputValue[]) as T[],
    get: async <T>(query: string, args: unknown[] = []) => db.prepare(query).get(...args as SQLInputValue[]) as T | undefined,
  };
  sql = new SqliteAdapter(client);
  await sql.ensureSchema();
  storage.setSqliteInitializerForTests(() => storage.prepareSqliteStateForTests(sql, client));
});
afterEach(() => { storage.reset(); db.close(); vi.useRealTimers(); });

describe('moving legacy JSON into SQLite', () => {
  it('serves the only complete copy read-only until SQLite and the foreground recover', async () => {
    vi.useFakeTimers();
    const raw = JSON.stringify(legacy);
    stored.set(key, raw);
    vi.spyOn(sql, 'saveData').mockRejectedValueOnce(new Error('disk full'));
    const view = await mobileStorage.getData();
    expect(view.tasks).toMatchObject([task]);
    expect(view.settings.deviceId).toBe('legacy-device');
    expect(mobileStorage.isReadOnlySnapshot?.(view)).toBe(true);
    expect((await mobileStorage.queryTasks!({ includeDeleted: false })).map((row) => row.id)).toEqual(['legacy']);
    const empty = { ...legacy, tasks: [] };
    await expect(mobileStorage.saveData(empty)).rejects.toThrow();
    await expect(mobileStorage.saveTask!(task, empty)).rejects.toThrow();
    await storage.flushPendingStartupJsonBackup();
    expect(stored.get(key)).toBe(raw);
    expect(stored.has(reconcileKey)).toBe(false);

    await vi.advanceTimersByTimeAsync(60_001);
    await expect(mobileStorage.saveData(empty)).rejects.toThrow();
    const loaded = await mobileStorage.getData();
    expect(mobileStorage.isReadOnlySnapshot?.(loaded)).toBe(false);
    expect(loaded.tasks[0].checklist).toEqual(task.checklist);
    mobileStorage.acknowledgeDataLoad?.(loaded);
    const added = { ...task, id: 'after-recovery' };
    await mobileStorage.saveTask!(added, { ...loaded, tasks: [...loaded.tasks, added] });
    expect((await sql.getData()).tasks.map((row) => row.id).sort()).toEqual(['after-recovery', 'legacy']);
    expect((await sql.getData()).settings.deviceId).toBe('legacy-device');
  });

  it.each(['unreconciled', 'unpublished'])('waits through the short timeout for SQLite with an %s copy', async (kind) => {
    vi.useFakeTimers();
    const newer = { ...legacy, settings: { deviceId: 'sqlite-device' } };
    await sql.saveData(newer);
    stored.set(key, JSON.stringify(legacy));
    if (kind === 'unreconciled') stored.set(key + ':startup-backup-version', '2');
    else stored.set(reconcileKey, '1');
    let release!: () => void;
    const pending = new Promise<void>((resolve) => { release = resolve; });
    storage.setSqliteInitializerForTests(async () => {
      await pending;
      return storage.prepareSqliteStateForTests(sql, client);
    });
    let settled = false;
    const loading = mobileStorage.getData();
    void loading.then(() => { settled = true; }, () => { settled = true; });
    await vi.advanceTimersByTimeAsync(4_000);
    expect(settled).toBe(false);
    expect(await getMobileStartupSnapshotFromBackup()).toBeNull();
    release();
    expect((await loading).settings.deviceId).toBe('sqlite-device');
    await storage.flushPendingStartupJsonBackup();
    expect(JSON.parse(stored.get(key)!).settings.deviceId).toBe('sqlite-device');
  });

  it('moves damaged legacy rows through the real schema, keeping tasks and checklist order', async () => {
    stored.set('gtd-data', JSON.stringify({
      ...legacy, tasks: [null, { ...task, title: null, sectionId: 'orphan' }],
      sections: [{ id: 'orphan', title: '旧分组', projectId: 'missing', createdAt: at, updatedAt: at }],
    }));
    await mobileStorage.getData();
    const reopened = await new SqliteAdapter(client).getData();
    expect(reopened.tasks).toHaveLength(1);
    expect(reopened.tasks[0]).toMatchObject({ id: 'legacy', title: 'Untitled', checklist: task.checklist });
    expect(reopened.tasks[0].sectionId).toBeFalsy();
    expect(reopened.sections).toEqual([]);
    expect(reopened.settings.deviceId).toBe('legacy-device');
    expect(stored.get(reconcileKey)).toBe('1');
  });

  it('keeps a reconciled but older timeout fallback read-only until the database actually loads', async () => {
    vi.useFakeTimers();
    const extra = { ...task, id: 'sqlite-only' };
    const authoritative = { ...legacy, tasks: [task, extra] };
    await sql.saveData(authoritative);
    stored.set(key, JSON.stringify(legacy));
    stored.set(key + ':startup-backup-version', '2');
    stored.set(reconcileKey, '1');
    storage.setSqliteStateForTests({ adapter: sql, client });
    let release!: (data: AppData) => void;
    vi.spyOn(sql, 'getData').mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }));
    const pending = mobileStorage.getData();
    await vi.advanceTimersByTimeAsync(4_000);
    const stale = await pending;
    expect(stale.tasks.map((row) => row.id)).toEqual(['legacy']);
    expect(mobileStorage.isReadOnlySnapshot?.(stale)).toBe(true);
    await expect(mobileStorage.saveData(stale)).rejects.toThrow();
    release(authoritative);
    const loaded = await mobileStorage.getData();
    expect(loaded.tasks.map((row) => row.id).sort()).toEqual(['legacy', 'sqlite-only']);
    mobileStorage.acknowledgeDataLoad?.(loaded);
    await expect(mobileStorage.saveData(loaded)).resolves.toBeUndefined();
  });

  it('protects both copies when an existing SQLite library cannot accept outstanding JSON rows', async () => {
    const existing = { ...task, id: 'existing', title: '已有任务' };
    await sql.saveData({ ...legacy, tasks: [existing], settings: { deviceId: 'sqlite-device' } });
    const raw = JSON.stringify(legacy);
    stored.set(key, raw);
    stored.set(key + ':startup-backup-version', '2');
    vi.spyOn(sql, 'saveData').mockRejectedValueOnce(new Error('database locked'));
    const view = await mobileStorage.getData();
    expect(view.tasks.map((row) => row.id).sort()).toEqual(['existing', 'legacy']);
    expect(view.settings.deviceId).toBe('sqlite-device');
    await expect(mobileStorage.saveTask!(task, legacy)).rejects.toThrow();
    await storage.flushPendingStartupJsonBackup();
    expect(stored.get(key)).toBe(raw);
    expect((await sql.getData()).tasks.map((row) => row.id)).toEqual(['existing']);
    expect(stored.has(reconcileKey)).toBe(false);
  });

  it.each(['gtd-data', key])('retains unparseable text from %s before allowing a fresh database', async (source) => {
    stored.set(source, '{truncated');
    const loaded = await mobileStorage.getData();
    expect(mobileStorage.isReadOnlySnapshot?.(loaded)).toBe(false);
    await mobileStorage.saveData(legacy);
    expect((await sql.getData()).tasks.map((row) => row.id)).toEqual(['legacy']);
    await storage.flushPendingStartupJsonBackup();
    expect(stored.get(key + ':unparsed-legacy-json')).toBe('{truncated');
  });
});
