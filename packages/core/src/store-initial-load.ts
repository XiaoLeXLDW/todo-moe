import type { StorageAdapter } from './storage';

// A foreground runtime may render a backup while its first authoritative read
// is still pending. Keep commands (and their existing IDs), never a snapshot
// derived from that preview. Desktop/headless adapters do not opt in.
let pending: {
    adapter: StorageAdapter;
    ready: Promise<void>;
    resolve: () => void;
    reject: (reason: Error) => void;
} | null = null;

export const getPendingInitialStoreLoad = (): Promise<void> | undefined => pending?.ready;

export function configureInitialStoreLoad(adapter: StorageAdapter, required: boolean): void {
    if (pending?.adapter === adapter) return;
    pending?.reject(new Error('The workspace changed before its data was loaded.'));
    pending = null;
    if (required) {
        let resolve!: () => void;
        let reject!: (reason: Error) => void;
        const ready = new Promise<void>((done, fail) => { resolve = done; reject = fail; });
        // Replacing a workspace with no waiting commands is also valid.
        void ready.catch(() => {});
        pending = { adapter, ready, resolve, reject };
    }
}

export function completeInitialStoreLoad(adapter: StorageAdapter): void {
    if (pending?.adapter !== adapter) return;
    pending.resolve();
    pending = null;
}
