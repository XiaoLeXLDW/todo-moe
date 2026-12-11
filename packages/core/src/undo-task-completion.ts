import { runAfterStoreWriteLock } from './data-transfer-transaction';
import { normalizeFocusTaskLimit } from './focus-utils';
import { translateWithFallback } from './i18n';
import { useTaskStore } from './store';
import { getCompletionAttachmentIdentity, getRecurringCompletionReceipt } from './store-tasks';
import { TASK_UNDO_EXPIRED, type RecurringCompletionReceipt, type StoreActionResult } from './store-types';
import { isDeepJsonEqual } from './sync-helpers';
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
    return getRecurringCompletionReceipt(useTaskStore.getState()._tasksById.get(taskId));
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
    const receipt = options.recurringCompletion ?? getRecurringCompletionReceipt(completedTask);
    const stillMatchesCompletion = (task: Task | undefined) => {
        if (options.expectedTask && !isDeepJsonEqual(task, options.expectedTask)) return false;
        if (!matchesUndoExpectation(task, options.expectedCurrent)) return false;
        if (!receipt) return true;
        const latest = getRecurringCompletionReceipt(task);
        return task?.id === receipt.taskId && task.status === 'done' && !task.deletedAt
            && task.completedAt === receipt.completedAt
            && (latest ?? task).rev === receipt.rev && (latest ?? task).revBy === receipt.revBy;
    };
    if (!stillMatchesCompletion(completedTask)) {
        throw new Error(TASK_UNDO_EXPIRED);
    }
    const expected = receipt?.successor;
    const successor = expected && state._allTasks.find((task) => task.id === expected.id && !task.deletedAt);
    const generatedOccurrence = successor && expected && successor.status === expected.status
        && successor.rev === expected.rev && successor.revBy === expected.revBy && successor.updatedAt === expected.updatedAt
        && getCompletionAttachmentIdentity(successor.attachments) === expected.attachmentIdentity
        ? successor
        : undefined;

    if (generatedOccurrence) {
        const deleteResult = await Promise.resolve(state.deleteTask(generatedOccurrence.id));
        if (!deleteResult.success) {
            throw new Error(deleteResult.error || 'Failed to remove recurring follow-up');
        }
    }

    const {
        isFocusedToday: _restoreFocusedToday,
        focusOrder: previousFocusOrder,
        ...restoreUpdates
    } = options.restoreUpdates ?? {};
    const currentState = useTaskStore.getState();
    const currentTask = currentState._allTasks.find((task) => task.id === taskId);
    if (!stillMatchesCompletion(currentTask)) {
        if (generatedOccurrence) {
            await Promise.resolve(currentState.restoreTask(generatedOccurrence.id));
        }
        throw new Error(TASK_UNDO_EXPIRED);
    }
    const restoreFocus = options.expectedTask !== undefined && wasFocusedToday
        && currentState.getFocusedCount() < normalizeFocusTaskLimit(currentState.settings.gtd?.focusTaskLimit);
    const updates: Partial<Task> = {
        ...restoreUpdates,
        status: previousStatus,
        isFocusedToday: restoreFocus,
        focusOrder: restoreFocus ? previousFocusOrder : undefined,
    };
    let moveResult: StoreActionResult;
    if (options.expectedTask) {
        moveResult = await currentState.updateTask(taskId, updates, { expectedTask: options.expectedTask });
    } else if (options.restoreUpdates) {
        moveResult = await currentState.updateTask(taskId, updates);
    } else {
        moveResult = await currentState.moveTask(taskId, previousStatus);
    }
    if (!moveResult.success) {
        if (generatedOccurrence) {
            await Promise.resolve(useTaskStore.getState().restoreTask(generatedOccurrence.id));
        }
        throw new Error(moveResult.error || 'Failed to restore task status');
    }
    if (wasFocusedToday && !options.expectedTask) {
        const current = useTaskStore.getState();
        const focusTaskLimit = normalizeFocusTaskLimit(current.settings.gtd?.focusTaskLimit);
        if (current.getFocusedCount() < focusTaskLimit) {
            const focusResult = await Promise.resolve(current.updateTask(taskId, {
                isFocusedToday: true,
                ...(previousFocusOrder !== undefined ? { focusOrder: previousFocusOrder } : {}),
            }));
            if (!focusResult.success) throw new Error(focusResult.error || 'Failed to restore task focus');
        }
    }
    if (successor && !generatedOccurrence) options.onSuccessorPreserved?.();
}
