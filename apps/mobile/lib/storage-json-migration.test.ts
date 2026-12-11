import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import {
  flushPendingSave, noopStorage, resetForTests, serializeBackupData, setStorageAdapter, SqliteAdapter, useTaskStore,
  type AppData, type SqliteClient, type Task,
} from '@mindwtr/core';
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
  it('strips legacy AI credentials from the recovered library and its persisted copies', async () => {
    const placeholder = 'synthetic-private-value';
    const backup: AppData = { ...legacy, settings: { ai: { apiKey: placeholder, enabled: true } } };
    await sql.saveData({ ...legacy, tasks: [{ ...task, id: 'from-sqlite' }] });
    stored.set(key, JSON.stringify(backup));
    stored.set(key + ':startup-backup-version', '2');
    const recovered = await mobileStorage.getData();
    await storage.flushPendingStartupJsonBackup();
    const reopened = await new SqliteAdapter(client).getData();
    const copies = [recovered, reopened, JSON.parse(stored.get(key)!), JSON.parse(serializeBackupData(reopened))];
    expect(copies.map((data: AppData) => Boolean(data.settings.ai?.apiKey))).toEqual([false, false, false, false]);
    for (const data of copies) expect(data.settings.ai.enabled).toBe(true);
  });

  it('strips legacy AI credentials on direct snapshot, SQLite and startup backup writes', async () => {
    const snapshot: AppData = { ...legacy, settings: { ai: { apiKey: 'synthetic-private-value', enabled: true } } };
    await mobileStorage.saveData(snapshot);
    await storage.flushPendingStartupJsonBackup();
    const copies = [JSON.parse(serializeBackupData(snapshot)), await new SqliteAdapter(client).getData(), JSON.parse(stored.get(key)!)];
    expect(copies.map((data: AppData) => Boolean(data.settings.ai?.apiKey))).toEqual([false, false, false]);
    for (const data of copies) expect(data.settings.ai.enabled).toBe(true);
  });

  it('never promotes legacy AI credentials into the startup key when SQLite rejects migration', async () => {
    const oldCopy = { ...legacy, settings: { ai: { apiKey: 'synthetic-private-value' } } };
    stored.set('gtd-data', JSON.stringify(oldCopy));
    db.exec('PRAGMA query_only = ON');
    const readOnly = await mobileStorage.getData();
    expect(mobileStorage.isReadOnlySnapshot?.(readOnly)).toBe(true);
    expect(readOnly.tasks[0].id).toBe(task.id);
    const startupCopy = stored.get(key);
    expect(Boolean(startupCopy && JSON.parse(startupCopy).settings.ai?.apiKey)).toBe(false);
    expect(stored.get('gtd-data')).toBe(JSON.stringify(oldCopy));
  });

  it.each(['saveData', 'saveTask'])('keeps committed settings when an oversized %s fallback is skipped', async (method) => {
    const committed: AppData = { ...legacy, settings: { language: 'fr', security: { mobileAppLockEnabled: true } } };
    await sql.saveData(committed);
    storage.setSqliteStateForTests({ adapter: sql, client });
    stored.set(key, JSON.stringify({ ...legacy, settings: { language: 'en', security: { mobileAppLockEnabled: false } } }));
    stored.set(key + ':startup-backup-version', '2');
    const large = { ...task, description: '字'.repeat(500_001) };
    const snapshot = { ...committed, tasks: [large] };
    db.exec('PRAGMA query_only = ON');
    await expect(method === 'saveData' ? mobileStorage.saveData(snapshot) : mobileStorage.saveTask!(large, snapshot)).rejects.toThrow('too large');
    expect(stored.has(storage.jsonAheadOfSqliteKeyForTests)).toBe(false);
    db.exec('PRAGMA query_only = OFF');
    storage.reset();
    const reopened = new SqliteAdapter(client);
    storage.setSqliteInitializerForTests(() => storage.prepareSqliteStateForTests(reopened, client));
    expect((await mobileStorage.getData()).settings).toMatchObject(committed.settings);
    expect((await reopened.getData()).settings).toMatchObject(committed.settings);
  });

  it('restores the newer lock and merges saved filters by ID after a SQLite failure and restart', async () => {
    const filter = (id: string, name: string) => ({ id, name, view: 'focus' as const, criteria: {}, createdAt: at, updatedAt: at });
    const sqliteCopy: AppData = { ...legacy, settings: {
      ...legacy.settings, security: { mobileAppLockEnabled: false },
      savedFilters: [filter('sql-only', 'SQL only'), filter('shared', 'Earlier')],
    } };
    await sql.saveData(sqliteCopy);
    storage.setSqliteStateForTests({ adapter: sql, client });
    db.exec('PRAGMA query_only = ON');
    await mobileStorage.saveData({ ...legacy, settings: {
      ...legacy.settings, security: { mobileAppLockEnabled: true },
      savedFilters: [filter('json-only', 'JSON only'), filter('shared', 'Updated')],
    } });
    expect(stored.get(storage.jsonAheadOfSqliteKeyForTests)).toBe('1');
    expect(JSON.parse(stored.get(key)!).settings.security.mobileAppLockEnabled).toBe(true);
    db.exec('PRAGMA query_only = OFF');
    storage.reset();
    const restarted = new SqliteAdapter(client);
    storage.setSqliteInitializerForTests(() => storage.prepareSqliteStateForTests(restarted, client));
    const loaded = await mobileStorage.getData();
    await storage.flushPendingStartupJsonBackup();
    for (const copy of [loaded, await restarted.getData(), JSON.parse(stored.get(key)!) as AppData]) {
      expect.soft(copy.settings.security?.mobileAppLockEnabled).toBe(true);
      expect.soft(copy.settings.savedFilters?.map(({ id, name }) => [id, name]).sort()).toEqual([
        ['json-only', 'JSON only'], ['shared', 'Updated'], ['sql-only', 'SQL only'],
      ]);
    }
  });

  it.each([
    ['reconcile', 'same-device'], ['json-ahead', 'same-device'],
    ['reconcile', 'previous-id'], ['json-ahead', 'previous-id'],
  ])('keeps same-device settings from the authoritative copy during %s with backup ID %s', async (mode, backupDeviceId) => {
    const localSettings = {
      deviceId: 'same-device', language: 'en' as const, security: { mobileAppLockEnabled: false },
      filters: { areaIds: [] },
    };
    await sql.saveData({ ...legacy, tasks: [{ ...task, id: 'from-sqlite' }], settings: localSettings });
    stored.set(key, JSON.stringify({ ...legacy, settings: {
      deviceId: backupDeviceId, language: 'fr', security: { mobileAppLockEnabled: true },
      diagnostics: { loggingEnabled: true }, filters: { areaIds: ['stale'], excludedAreaIds: ['legacy-area'] },
    } }));
    stored.set(key + ':startup-backup-version', '2');
    if (mode === 'json-ahead') {
      stored.set(storage.jsonAheadOfSqliteKeyForTests, '1');
      stored.set(reconcileKey, '1');
    }
    const loaded = await mobileStorage.getData();
    await storage.flushPendingStartupJsonBackup();
    for (const view of [loaded, await new SqliteAdapter(client).getData(), JSON.parse(stored.get(key)!) as AppData]) {
      expect(view.tasks.map((item) => item.id).sort()).toEqual(['from-sqlite', 'legacy']);
      const ahead = mode === 'json-ahead';
      expect(view.settings).toMatchObject({ deviceId: 'same-device', language: ahead ? 'fr' : 'en',
        security: { mobileAppLockEnabled: ahead }, diagnostics: { loggingEnabled: true },
        filters: { areaIds: ahead ? ['stale'] : [], excludedAreaIds: ['legacy-area'] } });
    }
  });

  it.each(['reconcile', 'json-ahead', 'unmarked', 'unmarked-with-prior-marker'])('retains malformed bytes before replacing a partial library backup during %s', async (mode) => {
    await sql.saveData(legacy);
    const broken = '{"tasks":[{"id":"partially-recoverable"';
    stored.set(key, broken);
    if (mode === 'reconcile' || mode === 'json-ahead') stored.set(key + ':startup-backup-version', '2');
    if (mode === 'unmarked-with-prior-marker') stored.set(reconcileKey, '1');
    if (mode === 'json-ahead') stored.set(storage.jsonAheadOfSqliteKeyForTests, '1');
    await mobileStorage.getData();
    await storage.flushPendingStartupJsonBackup();
    expect(stored.get(key + ':unparsed-legacy-json')).toBe(broken);
    expect(JSON.parse(stored.get(key)!).tasks[0].id).toBe('legacy');
    expect(stored.get(reconcileKey)).toBe('1');
  });

  it.each(['marked', 'unmarked'])('quarantines the partial library while storing the %s unparseable original fails, then retries', async (mode) => {
    vi.useFakeTimers();
    await sql.saveData(legacy);
    const broken = '{incomplete';
    stored.set(key, broken);
    if (mode === 'marked') stored.set(key + ':startup-backup-version', '2');
    const write = stored.set.bind(stored);
    const writes = vi.spyOn(stored, 'set').mockImplementation((name, value) => {
      if (name === key + ':unparsed-legacy-json') throw new Error('disk full');
      return write(name, value);
    });
    try {
      const readOnly = await mobileStorage.getData();
      expect(readOnly.tasks[0].id).toBe('legacy');
      expect(mobileStorage.isReadOnlySnapshot?.(readOnly)).toBe(true);
      await expect(mobileStorage.saveData(legacy)).rejects.toThrow();
      await storage.flushPendingStartupJsonBackup();
      expect(stored.get(key)).toBe(broken);
      expect(stored.has(reconcileKey)).toBe(false);
    } finally { writes.mockRestore(); }
    await vi.advanceTimersByTimeAsync(60_001);
    const restored = await mobileStorage.getData();
    mobileStorage.acknowledgeDataLoad?.(restored);
    await mobileStorage.saveData(restored);
    await storage.flushPendingStartupJsonBackup();
    expect(stored.get(key + ':unparsed-legacy-json')).toBe(broken);
    expect(stored.get(reconcileKey)).toBe('1');
  });

  it('keeps SQLite authoritative when an unmarked older snapshot is readable', async () => {
    await sql.saveData(legacy);
    stored.set(key, JSON.stringify({ ...legacy, tasks: [{ ...task, id: 'stale' }] }));
    const loaded = await mobileStorage.getData();
    await storage.flushPendingStartupJsonBackup();
    for (const data of [loaded, await new SqliteAdapter(client).getData(), JSON.parse(stored.get(key)!) as AppData]) {
      expect(data.tasks.map((item) => item.id)).toEqual(['legacy']);
    }
    expect(stored.has(key + ':unparsed-legacy-json')).toBe(false);
    expect(stored.get(reconcileKey)).toBe('1');
  });

  it.each([
    ['{"tasks":[{"title":"旧副本💾"', false],
    ['{"tasks":[{"title":"旧副本💾"', true],
    ['null', false],
  ] as const)('preserves a damaged reconciled v2 JSON %s before its first refresh (retention fails: %s)', async (original, fail) => {
    await sql.saveData(legacy);
    stored.set(key, original);
    stored.set(key + ':startup-backup-version', '2');
    stored.set(reconcileKey, '1');
    const write = stored.set.bind(stored);
    let refuseRetention = fail;
    const writes = vi.spyOn(stored, 'set').mockImplementation((name, value) => {
      if (refuseRetention && name === key + ':unparsed-legacy-json') throw new Error('disk full');
      return write(name, value);
    });
    try {
      const initial = await mobileStorage.getData();
      await storage.flushPendingStartupJsonBackup().catch(() => {});
      if (fail) {
        expect(stored.get(key)).toBe(original);
        expect(mobileStorage.getRecoveryState?.().readOnly).toBe(true);
        expect(mobileStorage.acknowledgeDataLoad?.(initial)).toBe(false);
        await expect(mobileStorage.saveData(legacy)).rejects.toThrow();
        refuseRetention = false;
        vi.useFakeTimers();
        await vi.advanceTimersByTimeAsync(60_001);
        const retried = await mobileStorage.getData();
        mobileStorage.acknowledgeDataLoad?.(retried);
        await storage.flushPendingStartupJsonBackup();
        expect(mobileStorage.getRecoveryState?.().readOnly).toBe(false);
      }
      expect(stored.get(key + ':unparsed-legacy-json')).toBe(original);
      expect(JSON.parse(stored.get(key)!).tasks[0].id).toBe(task.id);
    } finally { writes.mockRestore(); }
  });

  it('releases the queued capture after another slow SQLite success even with a readable preview', async () => {
    vi.useFakeTimers();
    await sql.saveData({ ...legacy, tasks: [task, { ...task, id: 'sql-only', title: 'B' }] });
    stored.set(key, JSON.stringify(legacy));
    stored.set(key + ':startup-backup-version', '2');
    stored.set(reconcileKey, '1');
    storage.setSqliteStateForTests({ adapter: sql, client });
    const read = sql.getData.bind(sql);
    const slow = async () => { await new Promise((resolve) => setTimeout(resolve, 4_100)); return read(); };
    vi.spyOn(sql, 'getData').mockImplementationOnce(slow).mockImplementationOnce(slow);
    resetForTests();
    useTaskStore.setState(useTaskStore.getInitialState());
    setStorageAdapter(mobileStorage, { waitForInitialLoad: true });
    try {
      const applied = vi.fn();
      const preview = useTaskStore.getState().fetchData({ onApplied: applied });
      await vi.advanceTimersByTimeAsync(4_200);
      await preview;
      expect(applied).not.toHaveBeenCalled();
      const capture = useTaskStore.getState().addTask('C');
      void capture.catch(() => {}); // A failed assertion below tears down the workspace.
      const retry = useTaskStore.getState().fetchData({ onApplied: applied });
      await vi.advanceTimersByTimeAsync(4_200);
      await retry;
      expect(applied).toHaveBeenCalledOnce();
      await capture;
      await flushPendingSave();
      expect((await read()).tasks.map((item) => item.title).sort()).toEqual(['B', 'C', '旧记录']);
    } finally {
      setStorageAdapter(noopStorage);
      resetForTests();
      await flushPendingSave();
    }
  }, 15_000);

  it('accepts a SQLite read that finishes at 16 seconds during repeated recovery retries', async () => {
    vi.useFakeTimers();
    const a = { ...task, title: 'A' };
    await sql.saveData({ ...legacy, tasks: [a, { ...task, id: 'sql-only', title: 'B' }] });
    stored.set(key, JSON.stringify({ ...legacy, tasks: [a] }));
    stored.set(key + ':startup-backup-version', '2');
    stored.set(reconcileKey, '1');
    storage.setSqliteStateForTests({ adapter: sql, client });
    const read = sql.getData.bind(sql);
    vi.spyOn(sql, 'getData').mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 16_000));
      return read();
    });
    resetForTests();
    useTaskStore.setState(useTaskStore.getInitialState());
    setStorageAdapter(mobileStorage, { waitForInitialLoad: true });
    try {
      const applied = vi.fn();
      const first = useTaskStore.getState().fetchData({ onApplied: applied });
      await vi.advanceTimersByTimeAsync(16_010);
      await first;
      expect(applied).not.toHaveBeenCalled();
      const capture = useTaskStore.getState().addTask('C');
      void capture.catch(() => {});
      for (let attempt = 0; attempt < 3 && !applied.mock.calls.length; attempt++) {
        const retry = useTaskStore.getState().fetchData({ onApplied: applied });
        await vi.advanceTimersByTimeAsync(16_010);
        await retry;
      }
      expect(applied).toHaveBeenCalledOnce();
      await capture;
      await flushPendingSave();
      expect((await read()).tasks.map((item) => item.title).sort()).toEqual(['A', 'B', 'C']);
    } finally {
      setStorageAdapter(noopStorage);
      resetForTests();
      await flushPendingSave();
    }
  });

  it('keeps the JSON-ahead copy read-only until the foreground applies both sources', async () => {
    vi.useFakeTimers();
    const sqliteOnly = { ...task, id: 'sql-only', title: 'B' };
    await sql.saveData({ ...legacy, tasks: [sqliteOnly], people: [{ id: 'P', name: 'Person', createdAt: at, updatedAt: at }] });
    stored.set(key, JSON.stringify(legacy));
    stored.set(key + ':startup-backup-version', '2');
    stored.set(reconcileKey, '1');
    stored.set(storage.jsonAheadOfSqliteKeyForTests, '1');
    const read = sql.getData.bind(sql);
    let resume!: () => void;
    const delay = new Promise<void>((resolve) => { resume = resolve; });
    vi.spyOn(sql, 'getData').mockImplementationOnce(async () => { await delay; return read(); });
    resetForTests();
    useTaskStore.setState(useTaskStore.getInitialState());
    setStorageAdapter(mobileStorage, { waitForInitialLoad: true });
    try {
      const applied = vi.fn();
      const first = useTaskStore.getState().fetchData({ onApplied: applied });
      await vi.advanceTimersByTimeAsync(3_600);
      await first;
      expect(useTaskStore.getState().tasks.map((item) => item.id)).toEqual(['legacy']);
      expect(applied).not.toHaveBeenCalled();
      const capture = useTaskStore.getState().addTask('C');
      void capture.catch(() => {});
      resume();
      await useTaskStore.getState().fetchData({ onApplied: applied });
      expect(applied).toHaveBeenCalledOnce();
      await capture;
      await flushPendingSave();
      const saved = await read();
      expect(saved.tasks.map((item) => item.title).sort()).toEqual(['B', 'C', '旧记录']);
      expect(saved.people?.map((item) => item.id)).toEqual(['P']);
    } finally {
      resume();
      setStorageAdapter(noopStorage);
      resetForTests();
      await vi.advanceTimersByTimeAsync(0);
      await flushPendingSave();
    }
  }, 15_000);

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

  it('publishes both recovery transitions and refuses confirmations from a previous generation', async () => {
    vi.useFakeTimers();
    await sql.saveData(legacy);
    stored.set(key, JSON.stringify(legacy));
    stored.set(key + ':startup-backup-version', '2');
    stored.set(reconcileKey, '1');
    storage.setSqliteStateForTests({ adapter: sql, client });
    const current = () => mobileStorage.getRecoveryState?.();
    const initial = current();
    expect(initial?.readOnly).toBe(false);
    const changes: { generation: number; readOnly: boolean }[] = [];
    const unsubscribe = mobileStorage.subscribeRecoveryState?.(() => { changes.push(current()!); });
    try {
      const old = await mobileStorage.getData();
      mobileStorage.acknowledgeDataLoad?.(old);
      const read = sql.getData.bind(sql);
      const slow = () => new Promise<AppData>((resolve) => setTimeout(() => resolve(read()), 3_700));
      let releaseOther!: () => void;
      const otherRead = new Promise<void>((resolve) => { releaseOther = resolve; });
      vi.spyOn(sql, 'getData').mockImplementationOnce(slow)
        .mockImplementationOnce(async () => { await otherRead; return read(); });
      const loading = mobileStorage.getData();
      await vi.advanceTimersByTimeAsync(800);
      const olderRequest = mobileStorage.getData();
      await vi.advanceTimersByTimeAsync(2_800);
      const preview = await loading;
      expect(current()).toBe(changes[0]);
      expect(current()).toEqual({ generation: initial!.generation + 1, readOnly: true });
      expect(mobileStorage.acknowledgeDataLoad?.(old)).toBe(false);
      expect(mobileStorage.acknowledgeDataLoad?.(preview)).toBe(false);
      releaseOther();
      const lateSql = await olderRequest;
      expect(mobileStorage.isReadOnlySnapshot?.(lateSql)).toBe(true);
      expect(mobileStorage.acknowledgeDataLoad?.(lateSql)).toBe(false);
      let finishStalled!: (snapshot: AppData) => void;
      vi.mocked(sql.getData).mockImplementationOnce(() => new Promise((resolve) => { finishStalled = resolve; }));
      const stalled = mobileStorage.getData();
      await vi.advanceTimersByTimeAsync(15_010);
      expect(mobileStorage.acknowledgeDataLoad?.(await stalled)).toBe(false);
      const candidate = await mobileStorage.getData();
      expect(changes).toHaveLength(1);
      expect(mobileStorage.acknowledgeDataLoad?.({ ...candidate })).toBe(false);
      expect(mobileStorage.acknowledgeDataLoad?.(candidate)).not.toBe(false);
      expect(current()).toBe(changes[1]);
      expect(current()).toEqual({ generation: initial!.generation + 2, readOnly: false });
      expect(changes).toHaveLength(2);
      expect(mobileStorage.acknowledgeDataLoad?.(old)).toBe(false);
      await expect(mobileStorage.saveData(old)).rejects.toMatchObject({ code: 'storage.recoveryRequired' });
      await expect(mobileStorage.saveData(candidate)).resolves.toBeUndefined();
      finishStalled({ ...legacy, tasks: [] });
      expect((await mobileStorage.getData()).tasks.map((item) => item.id)).toEqual(['legacy']);
    } finally { unsubscribe?.(); }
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
