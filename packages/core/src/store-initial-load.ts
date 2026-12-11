import type { StorageAdapter } from './storage';
import type { AppData } from './types';

export interface PendingStoreRecovery {
    rebase: (disk: AppData) => AppData;
    stage: (source: AppData) => void;
}

// A foreground runtime may render a backup while its first authoritative read
// is still pending. Keep commands (and their existing IDs), never a snapshot
// derived from that preview. Desktop/headless adapters do not opt in.
let pending: {
    adapter: StorageAdapter;
    allowPreview: boolean;
    recovering: boolean;
    applied?: AppData;
    ready: Promise<void>;
    resolve: () => void;
    reject: (reason: Error) => void;
} | null = null;

export const getPendingInitialStoreLoad = (): Promise<void> | undefined => pending?.ready;
export const isStoreRecoveryPending = (): boolean => pending?.recovering === true;

export const canApplyInitialStorePreview = (load: Promise<void>): boolean =>
    pending?.ready === load && pending.allowPreview && !pending.applied;

// Called inside the Zustand producer, before subscribers can observe the
// replacement. Waiting until the async fetch resolves leaves a preview race.
export function noteAppliedStoreSnapshot(adapter: StorageAdapter, data: AppData): void {
    if (pending?.adapter === adapter) pending.applied = data;
}

export const isAppliedStoreSnapshot = (adapter: StorageAdapter, data: AppData): boolean =>
    pending?.adapter === adapter && pending.applied === data;

let foregroundAdapter: StorageAdapter | undefined;
let unsubscribeRecovery: (() => void) | undefined;

function armWriteBarrier(adapter: StorageAdapter, allowPreview: boolean): void {
    let resolve!: () => void;
    let reject!: (reason: Error) => void;
    const ready = new Promise<void>((done, fail) => { resolve = done; reject = fail; });
    void ready.catch(() => {});
    pending = { adapter, allowPreview, recovering: !allowPreview || adapter.getRecoveryState?.().readOnly === true, ready, resolve, reject };
}

export function configureInitialStoreLoad(adapter: StorageAdapter, required: boolean): void {
    if (foregroundAdapter === adapter) return;
    unsubscribeRecovery?.();
    unsubscribeRecovery = undefined;
    foregroundAdapter = undefined;
    pending?.reject(new Error('The workspace changed before its data was loaded.'));
    pending = null;
    if (!required) return;
    foregroundAdapter = adapter;
    armWriteBarrier(adapter, true);
    unsubscribeRecovery = adapter.subscribeRecoveryState?.(() => {
        if (!adapter.getRecoveryState?.().readOnly) return;
        if (!pending) armWriteBarrier(adapter, false);
        else {
            pending.recovering = true;
            if (pending.applied) pending.allowPreview = false;
            pending.applied = undefined;
        }
    });
}

export function completeInitialStoreLoad(adapter: StorageAdapter): void {
    if (pending?.adapter !== adapter) return;
    pending.resolve();
    pending = null;
}
