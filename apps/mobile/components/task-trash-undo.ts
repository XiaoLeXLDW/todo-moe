import { tFallback, type TranslateFn } from '@mindwtr/core';

import { TASK_UNDO_TOAST_KEY, type ToastOptions } from '../contexts/toast-context';

export function taskTrashUndoToast(
    t: TranslateFn,
    title: string,
    onAction: () => void | Promise<void>,
): ToastOptions {
    return {
        message: tFallback(t, 'inbox.movedToTrash', '{{title}} moved to Trash').replace('{{title}}', title),
        tone: 'info',
        actionLabel: tFallback(t, 'common.undo', 'Undo'),
        onAction,
        durationMs: 5200,
        replaceKey: TASK_UNDO_TOAST_KEY,
    };
}
