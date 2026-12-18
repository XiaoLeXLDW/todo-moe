import { tFallback, useTaskStore, type Task, type TranslateFn } from '@mindwtr/core';

import { TASK_UNDO_TOAST_KEY, type ToastOptions } from '../contexts/toast-context';
import { settleStoreAction, type StoreActionOutcome } from './store-action-result';

let deleteSequence = 0;
let lastToastSequence = 0;
let expirePreviousUndo: (() => void) | undefined;

export async function deleteTaskWithUndoToast(
    t: TranslateFn,
    task: Pick<Task, 'id' | 'title'>,
    remove: () => unknown,
    onAction: () => void | Promise<void>,
): Promise<StoreActionOutcome<ToastOptions> | undefined> {
    const before = useTaskStore.getState()._tasksById.get(task.id);
    if (before?.deletedAt || before?.purgedAt) return;
    const sequence = ++deleteSequence;
    const removal = settleStoreAction(remove);
    // The upstream store applies the deletion synchronously, before its promise settles.
    const deletionOf = (state: ReturnType<typeof useTaskStore.getState>) => {
        const record = state._tasksById.get(task.id);
        return record?.purgedAt ? undefined : record?.deletedAt;
    };
    const deletedAt = deletionOf(useTaskStore.getState());
    let current = Boolean(deletedAt);
    // A restore followed by another delete can reuse the very same millisecond.
    // Observe this field alone so unrelated synced changes keep the original undo valid.
    const unsubscribe = useTaskStore.subscribe(deletionOf, expire);
    function expire() {
        current = false;
        unsubscribe();
        if (expirePreviousUndo === expire) expirePreviousUndo = undefined;
    }
    const outcome = await removal;
    if (!outcome.ok) {
        expire();
        return outcome;
    }
    // A late acknowledgement must not displace a newer undo, including on another task.
    if (!current || sequence < lastToastSequence || deletionOf(useTaskStore.getState()) !== deletedAt) {
        expire();
        return;
    }
    expirePreviousUndo?.();
    lastToastSequence = sequence;
    expirePreviousUndo = expire;
    const toast: ToastOptions = {
        message: tFallback(t, 'inbox.movedToTrash', '{{title}} moved to Trash').replace('{{title}}', task.title),
        tone: 'info',
        actionLabel: tFallback(t, 'common.undo', 'Undo'),
        onAction: () => {
            const canRestore = current && deletionOf(useTaskStore.getState()) === deletedAt;
            expire();
            if (canRestore) return onAction();
        },
        durationMs: 5200,
        replaceKey: TASK_UNDO_TOAST_KEY,
    };
    return { ok: true, result: toast };
}
