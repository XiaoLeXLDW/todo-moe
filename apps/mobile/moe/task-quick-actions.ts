import {
    isDeepJsonEqual,
    isTaskFinished,
    runAfterStoreWriteLock,
    TASK_UNDO_EXPIRED,
    tFallback,
    useTaskStore,
    type Project,
    type StoreActionResult,
    type Task,
} from '@mindwtr/core';
import { settleStoreAction } from '../components/store-action-result';
import { TASK_UNDO_TOAST_KEY, type ToastOptions } from '../contexts/toast-context';
import { moeHaptic } from './haptics';

export function isTaskProjectWritable(task: Task, projects: readonly Project[]): boolean {
    if (!task.projectId) return true;
    const project = projects.find(candidate => candidate.id === task.projectId);
    return Boolean(project && !project.deletedAt && !project.purgedAt && project.status !== 'archived');
}

/** Only data fields changed by this write are restored. The store stamps a new
 * revision and checks its exact committed snapshot inside the restoring write. */
export function taskQuickChangeToast(before: Task, write: StoreActionResult, message: string,
    t: (key: string) => string, onError: (message?: string) => void): ToastOptions {
    const toast: ToastOptions = { message, tone: 'info', replaceKey: TASK_UNDO_TOAST_KEY, durationMs: 5200 };
    const after = write.updatedTask;
    if (!after) return toast;
    const fields = new Set([...Object.keys(before), ...Object.keys(after)] as (keyof Task)[]);
    const restore = Object.fromEntries([...fields]
        .filter(field => field !== 'updatedAt' && field !== 'rev' && field !== 'revBy'
            && !isDeepJsonEqual(before[field], after[field]))
        .map(field => [field, before[field]]));
    if (!Object.keys(restore).length) return toast;
    return {
        ...toast,
        actionLabel: tFallback(t, 'common.undo', 'Undo'),
        onAction: async () => {
            const outcome = await settleStoreAction(() => runAfterStoreWriteLock(() => {
                const state = useTaskStore.getState();
                const projects = state._allProjects ?? state.projects;
                if (!isTaskProjectWritable(before, projects) || !isTaskProjectWritable(after, projects)) {
                    throw new Error(TASK_UNDO_EXPIRED);
                }
                if (before.status === 'done' && !isTaskFinished(after)) {
                    return state.updateTask(before.id, {}, { expectedTask: after, restoreReopenedCompletion: write });
                }
                return state.updateTask(before.id, restore, { expectedTask: after });
            }));
            if (outcome.ok) moeHaptic('undoReleased');
            else onError(outcome.message === TASK_UNDO_EXPIRED
                ? tFallback(t, 'inbox.undoExpired', 'This task changed after processing. Your changes were kept.')
                : outcome.message);
        },
    };
}
