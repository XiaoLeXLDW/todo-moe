import { runAfterStoreWriteLock } from './data-transfer-transaction';
import { normalizeFocusTaskLimit } from './focus-utils';
import { translateWithFallback } from './i18n';
import { getStorageAdapter, useTaskStore } from './store';
import { syncedAttachmentMetadata } from './synced-attachment-metadata';
import { isDeepJsonEqual } from './sync-helpers';
import { getRecurringCompletionReceipt, hasRecordedTaskCompletion } from './store-tasks';
import { TASK_UNDO_EXPIRED, type RecurringCompletionReceipt } from './store-types';
import type { Task, TaskStatus } from './types';

type TranslateFn = (key: string) => string;

export type TaskCompletionUndoExpectation = Pick<Task, 'status' | 'checklist'>;

type UndoOptions = {
    restoreUpdates?: Partial<Task>;
    expectedCurrent?: TaskCompletionUndoExpectation;
    expectedTask?: Task;
    recurringCompletion?: RecurringCompletionReceipt;
    onSuccessorPreserved?: () => void;
};

/** Capture at completion time when an intermediate UI action drops the store's result. */
export function getTaskRecurringCompletion(taskId: string): RecurringCompletionReceipt | undefined {
    return getRecurringCompletionReceipt(useTaskStore.getState()._tasksById.get(taskId), getStorageAdapter());
}

function checklistsMatch(
    current: Task['checklist'],
    expected: Task['checklist'],
): boolean {
    const currentItems = current ?? [];
    const expectedItems = expected ?? [];
    return currentItems.length === expectedItems.length
        && currentItems.every((item, index) => {
            const expectedItem = expectedItems[index];
            return expectedItem !== undefined
                && item.id === expectedItem.id
                && item.title === expectedItem.title
                && item.isCompleted === expectedItem.isCompleted;
        });
}

function matchesUndoExpectation(
    task: Task | undefined,
    expected: TaskCompletionUndoExpectation | undefined,
): boolean {
    if (!expected) return true;
    if (!task || task.deletedAt) return false;
    return task.status === expected.status
        && checklistsMatch(task.checklist, expected.checklist);
}

// One copy of the completion/move toast text for every surface that completes a
// task on either platform: keyboard scopes, the row's own done button, the status
// chord, mobile search. The copies had already drifted, one of them untranslated.
// The single/double brace split follows the keys as they already ship.
export function formatTaskMarkedDoneMessage(t: TranslateFn, title: string): string {
    return translateWithFallback(t, 'task.markedDone', '{title} marked Done').replace('{title}', title);
}

export function formatTaskMovedMessage(t: TranslateFn, title: string, status: TaskStatus): string {
    return translateWithFallback(t, 'task.movedToStatus', '{{title}} moved to {{status}}')
        .replace('{{title}}', title)
        .replace('{{status}}', translateWithFallback(t, `status.${status}`, status));
}

// Completing a task force-clears its Today star (applyTaskUpdates), so
// undoing a completion must restore the star along with the status. The star
// only comes back while the focus cap has room — same rule as starring by hand.
export function undoTaskCompletion(
    taskId: string,
    previousStatus: TaskStatus,
    wasFocusedToday: boolean,
    options: UndoOptions = {},
): Promise<void> {
    // An import can change the successor while store writes wait. Compare its
    // revision only after our turn to write has arrived.
    return runAfterStoreWriteLock(() => undoAfterWriteLock(taskId, previousStatus, wasFocusedToday, options));
}

async function undoAfterWriteLock(
    taskId: string,
    previousStatus: TaskStatus,
    wasFocusedToday: boolean,
    options: UndoOptions,
): Promise<void> {
    const state = useTaskStore.getState();
    const completedTask = state._allTasks.find((task) => task.id === taskId);
    const storage = getStorageAdapter();
    const latest = getRecurringCompletionReceipt(completedTask, storage);
    const receipt = options.recurringCompletion ?? latest;
    const revision = latest ?? completedTask;
    // A legacy callback has no receipt of its own. If its recorded completion
    // no longer matches the row, restoring only the parent would duplicate it.
    const sameCompletion = receipt
        ? completedTask?.id === receipt.taskId && completedTask.completedAt === receipt.completedAt
            && revision?.rev === receipt.rev && revision?.revBy === receipt.revBy
        : !hasRecordedTaskCompletion(taskId, storage);
    if (!completedTask || completedTask.status !== 'done' || completedTask.deletedAt
        || (options.expectedTask && !isDeepJsonEqual(completedTask, options.expectedTask))
        || !sameCompletion || !matchesUndoExpectation(completedTask, options.expectedCurrent)) {
        throw new Error(TASK_UNDO_EXPIRED);
    }
    const expected = receipt?.successor;
    const successor = expected && state._allTasks.find((task) => task.id === expected.id && !task.deletedAt);
    const generatedOccurrence = successor && expected && successor.status === expected.status
        && successor.rev === expected.rev && successor.revBy === expected.revBy && successor.updatedAt === expected.updatedAt
        && isDeepJsonEqual(successor.attachments?.map(syncedAttachmentMetadata) ?? [], expected.attachments ?? [])
        ? successor
        : undefined;

    const before = receipt?.before;
    const restore = before
        ? Object.fromEntries((receipt?.changes ?? [])
            .filter(({ field, applied }) => isDeepJsonEqual(completedTask[field], applied))
            .map(({ field, previous }) => [field, previous]))
        : options.restoreUpdates;
    const restoreFocus = (before ? before.isFocusedToday : wasFocusedToday)
        && state.getFocusedCount() < normalizeFocusTaskLimit(state.settings.gtd?.focusTaskLimit);
    const updates: Partial<Task> = {
        ...restore,
        status: before?.status ?? previousStatus,
        isFocusedToday: Boolean(restoreFocus),
        focusOrder: restoreFocus ? (before ? before.focusOrder : options.restoreUpdates?.focusOrder) : undefined,
    };
    // Subscribers and persistence must see a single transition. Splitting deletion
    // and restoration lets another writer observe and act on a half-undone series.
    const result = await state.batchUpdateTasks([
        { id: taskId, updates, ...(options.expectedTask && { expectedTask: options.expectedTask }) },
        ...(generatedOccurrence ? [{ id: generatedOccurrence.id, updates: { deletedAt: new Date().toISOString() } }] : []),
    ]);
    if (!result.success) throw new Error(result.error || 'Failed to restore task status');
    if (successor && !generatedOccurrence) options.onSuccessorPreserved?.();
}
