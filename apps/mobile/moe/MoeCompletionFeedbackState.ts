/** Short-lived paint data only. This module never accepts a Task, ReactNode or
 * business callback and is not a second source for task queries. */
export type FeedbackRect = { x: number; y: number; width: number; height: number };
export type FeedbackAppearance = {
    tintColor: string; checkColor: string; checkForeground: string;
};
export type CompletionFeedback = {
    operationId: number; taskId: string; appearance: FeedbackAppearance;
    check: FeedbackRect; expiresAt: number;
    particlesOnly?: boolean;
};
export type FeedbackMeasurement = { pageX: number; pageY: number; width: number; height: number };
export type FeedbackLayoutGate = { epoch: number; pending: boolean; until: number; canceledOperationIds: readonly number[] };

const valid = (rect: FeedbackMeasurement) => [rect.pageX, rect.pageY, rect.width, rect.height].every(Number.isFinite)
    && rect.width > 0 && rect.height > 0;
/** Both origins are from the same host window; no status-bar/inset constants. */
export function feedbackGeometry(host: FeedbackMeasurement, row: FeedbackMeasurement, check: FeedbackMeasurement) {
    if (![host, row, check].every(valid)) return null;
    if (row.width > host.width + 4 || row.height > host.height + 4) return null;
    const relative = (rect: FeedbackMeasurement, origin: FeedbackMeasurement): FeedbackRect => ({
        x: rect.pageX - origin.pageX, y: rect.pageY - origin.pageY, width: rect.width, height: rect.height,
    });
    const rowRect = relative(row, host);
    if (rowRect.x + rowRect.width <= 0 || rowRect.y + rowRect.height <= 0 || rowRect.x >= host.width || rowRect.y >= host.height) return null;
    const within = (rect: FeedbackMeasurement) => rect.pageX >= row.pageX - 4 && rect.pageY >= row.pageY - 4
        && rect.pageX + rect.width <= row.pageX + row.width + 4 && rect.pageY + rect.height <= row.pageY + row.height + 4;
    if (!within(check)) return null;
    return { check: relative(check, host) };
}

// Five overlapping checks leave one slot for the list reward on the shared canvas.
const MAX_FEEDBACK = 5;

export function createCompletionFeedbackStore() {
    let entries: readonly CompletionFeedback[] = [];
    // Only identity tokens while the original two-stage Undo promise is pending.
    const undoing = new Map<string, number>();
    let layoutGate: FeedbackLayoutGate = { epoch: 0, pending: false, until: 0, canceledOperationIds: [] };
    // Native paint can outlive React's cancellation commit by a frame. Retain
    // only recent unique visual IDs until host cleanup, without timers.
    const cancelPaint = (operationIds: readonly number[]) => {
        if (!operationIds.length) return;
        const canceledOperationIds = [...layoutGate.canceledOperationIds.filter((id) => !operationIds.includes(id)), ...operationIds].slice(-MAX_FEEDBACK);
        layoutGate = { ...layoutGate, canceledOperationIds };
    };
    const finishLayoutHandoff = () => {
        if (!undoing.size) layoutGate = { ...layoutGate, pending: false, until: Date.now() + 340 };
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const listeners = new Set<() => void>();
    const notify = () => listeners.forEach((listener) => listener());
    const schedule = () => {
        if (timer !== undefined) clearTimeout(timer);
        timer = undefined;
        if (!entries.length) return;
        timer = setTimeout(() => {
            timer = undefined;
            entries = entries.filter((entry) => entry.expiresAt > Date.now());
            notify(); schedule();
        }, Math.max(0, Math.min(...entries.map((entry) => entry.expiresAt)) - Date.now()));
    };
    return {
        getSnapshot: () => entries,
        hasFeedback: () => entries.length > 0 || undoing.size > 0,
        isUndoing: (taskId: string) => undoing.has(taskId),
        getLayoutGate: () => layoutGate,
        subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
        beginUndo(taskId: string, operationId: number) {
            if (!Number.isSafeInteger(operationId) || operationId < 1) return false;
            const previous = undoing.get(taskId);
            if (previous !== undefined && previous > operationId) return false;
            if (previous === undefined && undoing.size >= MAX_FEEDBACK) return false;
            undoing.set(taskId, operationId);
            cancelPaint([operationId]);
            layoutGate = { ...layoutGate, epoch: layoutGate.epoch + 1, pending: true, until: 0 };
            notify(); return true;
        },
        finishUndo(taskId: string, operationId: number) {
            if (undoing.get(taskId) !== operationId) return;
            undoing.delete(taskId); finishLayoutHandoff(); notify();
        },
        present(entry: CompletionFeedback) {
            if (!Number.isSafeInteger(entry.operationId) || entry.operationId < 1 || !Number.isFinite(entry.expiresAt) || entry.expiresAt <= Date.now() || entry.expiresAt > Date.now() + 1400) return false;
            // Pick fields explicitly: even a structurally wider caller object
            // cannot smuggle Task data or callbacks into the retained payload.
            const { operationId, taskId, appearance, check, expiresAt } = entry;
            const snapshot = { operationId, taskId, appearance: {
                tintColor: appearance.tintColor, checkColor: appearance.checkColor, checkForeground: appearance.checkForeground,
            }, check: { x: check.x, y: check.y, width: check.width, height: check.height }, expiresAt };
            entries = [...entries.filter((item) => item.taskId !== taskId && item.expiresAt > Date.now()), snapshot].slice(-MAX_FEEDBACK);
            notify(); schedule(); return true;
        },
        retainParticles(taskId: string, operationId: number) {
            let retained = false;
            entries = entries.map(entry => {
                if (entry.taskId !== taskId || entry.operationId !== operationId) return entry;
                retained = true;
                return entry.particlesOnly ? entry : { ...entry, particlesOnly: true };
            });
            if (retained) notify();
            return retained;
        },
        cancel(taskId: string, operationId?: number) {
            const removedIds = entries.filter((entry) => entry.taskId === taskId && (operationId === undefined || entry.operationId === operationId))
                .map((entry) => entry.operationId);
            const next = entries.filter((entry) => entry.taskId !== taskId || (operationId !== undefined && entry.operationId !== operationId));
            const removeUndo = undoing.has(taskId) && (operationId === undefined || undoing.get(taskId) === operationId);
            if (next.length === entries.length && !removeUndo) return;
            cancelPaint(removedIds);
            if (removeUndo) { undoing.delete(taskId); finishLayoutHandoff(); }
            entries = next; notify(); schedule();
        },
        dismissVisuals() {
            if (!entries.length) return;
            // Moving content invalidates the old check position. A launched
            // burst is in window coordinates and keeps its own trajectory.
            entries = [];
            notify(); schedule();
        },
        clear() {
            if (!entries.length && !undoing.size && !layoutGate.canceledOperationIds.length && !layoutGate.until) return;
            if (timer !== undefined) clearTimeout(timer);
            timer = undefined;
            entries = []; undoing.clear();
            layoutGate = { epoch: layoutGate.epoch + 1, pending: false, until: 0, canceledOperationIds: [] };
            notify();
        },
    };
}
