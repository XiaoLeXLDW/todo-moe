import { getTaskDeferUntil, getTaskRecurringCompletion, type Project, type RecurringCompletionReceipt, type Task } from '@mindwtr/core';
import type { ToastOptions } from '../contexts/toast-context';

export type CompletionSnapshot = {
  tasks: readonly Task[];
  projects: readonly Project[];
  tasksById?: ReadonlyMap<string, Task>;
  projectsById?: ReadonlyMap<string, Project>;
};

// The full store indexes include soft-deleted records. Other callers can
// still supply a standalone snapshot without constructing their own indexes.
export const completionTask = (snapshot: CompletionSnapshot, id: string) =>
  snapshot.tasksById ? snapshot.tasksById.get(id) : snapshot.tasks.find(task => task.id === id);
const completionProject = (snapshot: CompletionSnapshot, id: string) =>
  snapshot.projectsById ? snapshot.projectsById.get(id) : snapshot.projects.find(project => project.id === id);
export type CompletionOperation = { id: number; taskId: string; projectId?: string; eligible: boolean; batchId?: number; occurredAt: number; reset?: RecurringReset };
export type ListCompletedEvent = { operationId: number; projectId: string; title: string };
const pending = new Map<string, CompletionOperation>();
type CompletionBatch = { id: number; pending: Set<number>; before: Set<string>; successful: Set<string>; cancelled: boolean };
const batches = new Map<string, CompletionBatch>();
type CompletionListener = (event: ListCompletedEvent | null, canceledId?: number) => void;
const listeners = new Map<CompletionListener, { projectId?: string; modal?: boolean }>();
let sequence = 0;

// Core normally gives the next occurrence a fresh UUID. Transfer only the
// confirmation to that UUID, never the previous row's draft, actions or data.
export const RESET_MORPH_MS = 120;
export type RecurringReset = { operationId: number; finalStep: boolean; releasing: boolean };
const resets = new Map<string, RecurringReset>();
const resetListeners = new Set<() => void>();
export function subscribeRecurringReset(listener: () => void) {
  resetListeners.add(listener);
  return () => { resetListeners.delete(listener); };
}
const notifyReset = () => resetListeners.forEach(listener => listener());

export function recurringResetFor(taskId: string): RecurringReset | undefined {
  const active = resets.get(taskId);
  if (active) return active;
  // The store publishes the new task synchronously, before the action's
  // promise settles. A mounted successor must already own the first frame.
  for (const operation of pending.values()) {
    if (operation.reset && getTaskRecurringCompletion(operation.taskId)?.successor?.id === taskId) return operation.reset;
  }
}

function showReset(taskId: string, reset: RecurringReset) {
  resets.set(taskId, reset);
  notifyReset();
  setTimeout(() => {
    if (resets.get(taskId) !== reset) return;
    const releasing = { ...reset, releasing: true };
    resets.set(taskId, releasing);
    notifyReset();
    setTimeout(() => {
      if (resets.get(taskId) !== releasing) return;
      resets.delete(taskId);
      notifyReset();
    }, RESET_MORPH_MS);
  }, 140);
}

export function nextOccurrence(previous: Task, after: CompletionSnapshot, receipt?: RecurringCompletionReceipt) {
  if (!previous.recurrence) return;
  const successorId = receipt?.successor?.id;
  const current = completionTask(after, successorId ?? previous.id);
  if (!current || !isMoePendingTask(current)) return;
  if (successorId || (current.recurrence && (current.rev !== previous.rev || current.updatedAt !== previous.updatedAt
    || current.dueDate !== previous.dueDate || current.startTime !== previous.startTime))) return current;
}

export function completionMessage(message: string, next: Task | undefined, language: string) {
  // Match Focus / Upcoming (start first, then the earlier of due and review).
  const date = next && getTaskDeferUntil(next);
  if (!date) return message;
  if (language.startsWith('zh')) return `已完成，下次日程：${date.getMonth() + 1}月${date.getDate()}日`;
  try {
    const label = date.toLocaleDateString(language, { month: 'short', day: 'numeric' });
    return `${message} · Next: ${label}`;
  } catch {
    return `${message} · Next: ${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
  }
}

export function recurringUndoOptions(
  receipt: RecurringCompletionReceipt | undefined,
  language: string,
  showToast: (options: ToastOptions) => void,
) {
  if (!receipt) return undefined;
  return {
    recurringCompletion: receipt,
    onSuccessorPreserved: () => showToast({
      message: language === 'zh-Hant' ? '已撤銷完成。下一期已有更改，已保留。'
        : language.startsWith('zh') ? '已撤销完成。下一期已有更改，已保留。'
        : 'Completion undone. The changed next occurrence was kept.',
      tone: 'info',
    }),
  };
}

/** Reference material, cancelled, archived and soft-deleted rows are not pending work. */
export const isMoePendingTask = (task: Task) => !task.deletedAt && ['inbox', 'next', 'waiting', 'someday'].includes(task.status);

/** Called only from a local user action, before the original store call. */
export function beginMoeCompletion(taskId: string, snapshot: CompletionSnapshot, completing = true,
  { finalStep = false, reduced = false }: { finalStep?: boolean; reduced?: boolean } = {}): CompletionOperation | null {
  if (pending.has(taskId)) return null;
  const task = completionTask(snapshot, taskId);
  const animateRepeat = completing && !reduced && task?.recurrence;
  if (animateRepeat && recurringResetFor(taskId)) return null;
  const project = task?.projectId ? completionProject(snapshot, task.projectId) : undefined;
  const operation: CompletionOperation = {
    id: ++sequence, taskId, projectId: project?.id, occurredAt: Date.now(),
    eligible: Boolean(completing && task && project && !project.deletedAt && project.status === 'active'
      && isMoePendingTask(task)),
  };
  if (animateRepeat) operation.reset = { operationId: operation.id, finalStep, releasing: false };
  if (operation.eligible && project) {
    const batch = batches.get(project.id) ?? { id: operation.id, pending: new Set<number>(), before: new Set<string>(), successful: new Set<string>(), cancelled: false };
    batch.pending.add(operation.id);
    for (const item of snapshot.tasks) {
      if (item.projectId === project.id && isMoePendingTask(item)) batch.before.add(item.id);
    }
    operation.batchId = batch.id;
    batches.set(project.id, batch);
  }
  pending.set(taskId, operation);
  return operation;
}

/** Read the *whole* store after the original action settles, including repeat successors. */
export function finishMoeCompletion(operation: CompletionOperation, succeeded: boolean, snapshot: CompletionSnapshot, next?: Task): ListCompletedEvent | null {
  if (pending.get(operation.taskId)?.id !== operation.id) return null;
  pending.delete(operation.taskId);
  if (operation.reset) {
    if (succeeded && next) showReset(next.id, operation.reset);
    else notifyReset();
  }
  if (!operation.eligible || !operation.projectId) return null;
  const batch = batches.get(operation.projectId);
  if (!batch || batch.id !== operation.batchId) return null;
  batch.pending.delete(operation.id);
  const project = completionProject(snapshot, operation.projectId);
  const task = completionTask(snapshot, operation.taskId);
  if (succeeded && task?.status === 'done' && !task.deletedAt && task.projectId === operation.projectId) batch.successful.add(task.id);
  if (batch.pending.size > 0) return null;
  batches.delete(operation.projectId);
  // Every disappeared pending item must belong to a successful local action in
  // this batch. A sync update, filter, deletion or move cannot complete the proof.
  if (batch.cancelled || !succeeded || [...batch.before].some((id) => !batch.successful.has(id))) return null;
  if (!project || project.deletedAt || project.status !== 'active' || !task || task.deletedAt
    || task.status !== 'done' || task.projectId !== project.id) return null;
  if (snapshot.tasks.some((item) => item.projectId === project.id && isMoePendingTask(item))) return null;
  return { operationId: operation.id, projectId: project.id, title: project.title };
}

export function publishListCompleted(event: ListCompletedEvent) {
  // A shown project dialog owns its own canvas. Activity input focus alone
  // cannot tell a project window apart from a temporary picker or prompt.
  const modal = [...listeners].reverse().find(([, scope]) => scope.modal &&
    (!scope.projectId || scope.projectId === event.projectId));
  if (modal) modal[0](event);
  else listeners.forEach((scope, listener) => { if (!scope.modal) listener(event); });
}
export function subscribeListCompleted(listener: CompletionListener, scope: { projectId?: string; modal?: boolean } = {}) {
  listeners.set(listener, scope);
  return () => { listeners.delete(listener); };
}

/** Undo invalidates a pending operation; a stale async success cannot celebrate it. */
export function cancelMoeCompletion(taskId: string, operationId?: number) {
  for (const [id, reset] of resets) {
    if (reset.operationId === operationId) {
      resets.delete(id);
      notifyReset();
    }
  }
  const operation = pending.get(taskId);
  if (operation && operationId !== undefined && operationId !== operation.id) {
    listeners.forEach((_, listener) => listener(null, operationId));
    return;
  }
  if (operation?.projectId) {
    const batch = batches.get(operation.projectId);
    if (batch && batch.id === operation.batchId) {
      batch.cancelled = true;
      batch.pending.delete(operation.id);
      if (!batch.pending.size) batches.delete(operation.projectId);
    }
  }
  pending.delete(taskId);
  listeners.forEach((_, listener) => listener(null, operationId ?? operation?.id));
}
