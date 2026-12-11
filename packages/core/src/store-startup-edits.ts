import { isDeepJsonEqual as equal } from './sync-helpers';
import { nextRevision, normalizeRevision } from './sync-revision';
import type { AppData, AppSettings, Project, Task } from './types';

const isRecord = (value: unknown): value is Record<string, unknown> =>
    value !== null && typeof value === 'object' && !Array.isArray(value);

export class StartupEditConflict extends Error {
    readonly code = 'STARTUP_EDIT_CONFLICT';
    constructor() {
        super('This item changed while loading. Review your edit and try again.');
    }
}

const itemKey = (item: unknown): string => {
    if (typeof item === 'string') return item;
    if (isRecord(item) && typeof item.id === 'string') return item.id;
    throw new StartupEditConflict();
};

const indexItems = (items: unknown[]) => {
    const indexed = new Map(items.map((item) => [itemKey(item), item]));
    if (indexed.size !== items.length) throw new StartupEditConflict();
    return indexed;
};

type RecoveryRevision = { deviceId?: string; updatedAt: string };

// Only the submitted field is reconciled. Preserve unrelated rows, including
// ones missing from the preview. Never revive an item another writer deleted.
function replayList(before: unknown[], edited: unknown[], current: unknown[], recovery?: RecoveryRevision): unknown[] {
    const base = indexItems(before);
    const draft = indexItems(edited);
    const live = indexItems(current);
    const result = new Map(live);
    for (const [id, previous] of base) {
        if (!draft.has(id)) {
            if (live.has(id) && !equal(live.get(id), previous)) throw new StartupEditConflict();
            result.delete(id);
        } else if (!equal(previous, draft.get(id))) {
            if (!live.has(id)) throw new StartupEditConflict();
            result.set(id, replayValue(previous, draft.get(id), live.get(id), recovery));
        }
    }
    for (const [id, item] of draft) {
        if (base.has(id)) continue;
        if (live.has(id) && !equal(live.get(id), item)) throw new StartupEditConflict();
        result.set(id, item);
    }

    const sharedOrder = (index: Map<string, unknown>) => [...index.keys()].filter((id) => base.has(id) && draft.has(id) && live.has(id));
    const beforeOrder = sharedOrder(base);
    const draftOrder = sharedOrder(draft);
    const liveOrder = sharedOrder(live);
    const reordered = !equal(beforeOrder, draftOrder);
    if (reordered && !equal(beforeOrder, liveOrder) && !equal(draftOrder, liveOrder)) throw new StartupEditConflict();
    const primary = reordered ? draft : live;
    const secondary = reordered ? live : draft;
    const ordered = [...primary.keys()].filter((id) => result.has(id));
    // Insert additions relative to their next surviving neighbour. Iterating
    // backwards also preserves the order of consecutive additions.
    let next: string | undefined;
    for (const id of [...secondary.keys()].reverse()) {
        if (!result.has(id)) continue;
        if (!primary.has(id)) {
            const position = next === undefined ? ordered.length : ordered.indexOf(next);
            ordered.splice(position, 0, id);
        }
        next = id;
    }
    return ordered.map((id) => result.get(id));
}

function replayValue(before: unknown, edited: unknown, current: unknown, recovery?: RecoveryRevision): unknown {
    if (equal(edited, before)) return current;
    if (equal(current, edited)) return edited;
    if (!isRecord(edited) && equal(current, before)) return edited;
    if (Array.isArray(edited)) {
        return replayList(Array.isArray(before) ? before : [], edited, Array.isArray(current) ? current : [], recovery);
    }
    if (isRecord(edited)) {
        if (before && !isRecord(current)) throw new StartupEditConflict();
        const previous = isRecord(before) ? before : {};
        const live = isRecord(current) ? current : {};
        const changes = Object.entries(edited).map(([key, value]) =>
            [key, replayValue(previous[key], value, live[key], recovery)]);
        const merged = { ...live, ...Object.fromEntries(changes) };
        // updateTask stamps queued commands itself. A recovered save is already
        // a document: merging a local edit with a newer synced row needs a new
        // revision or a subsequent sync can discard the user's recovered edit.
        if (recovery && typeof edited.id === 'string' && typeof live.rev === 'number'
            && normalizeRevision(merged.rev) <= live.rev && !equal(merged, live)) {
            return { ...merged, rev: nextRevision(live.rev), revBy: recovery.deviceId ?? edited.revBy, updatedAt: recovery.updatedAt };
        }
        return merged;
    }
    if (Array.isArray(before) || isRecord(before)) throw new StartupEditConflict();
    return edited;
}

export function replayStartupEntityEdit<T extends Task | Project>(before: T | undefined, current: T | undefined, updates: Partial<T>): Partial<T> {
    if (!current) return updates;
    if (!before?.deletedAt && current.deletedAt) throw new StartupEditConflict();
    return Object.fromEntries(Object.entries(updates).map(([field, value]) => {
        const key = field as keyof T;
        return [key, replayValue(before?.[key], value, current[key])];
    })) as Partial<T>;
}

export function replayStartupSettingsEdit(before: AppSettings, current: AppSettings, updates: Partial<AppSettings>): Partial<AppSettings> {
    return Object.fromEntries(Object.entries(updates).map(([field, value]) => {
        const key = field as keyof AppSettings;
        return [key, replayValue(before[key], value, current[key])];
    }));
}

// A full save may already be queued when storage enters quarantine. Carry
// only changes made since that write began onto the newly read document.
export function rebasePendingStoreSave(before: AppData, edited: AppData, disk: AppData): AppData {
    return replayValue(before, edited, disk, { deviceId: edited.settings.deviceId, updatedAt: new Date().toISOString() }) as AppData;
}
