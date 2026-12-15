import { Swipeable } from 'react-native-gesture-handler';
import { useSwipeRow } from '@/moe/use-swipe-row';
import {
    formatTaskMarkedDoneMessage,
    formatTaskMovedMessage,
    getNextProjectOrder,
    getPendingInitialStoreLoad,
    getFocusStarBlockedText,
    formatRecurrenceLabel,
    getProjectNextActionPromptData,
    getTaskRecurringCompletion,
    getTaskDateCoherenceIssues,
    hasTimeComponent,
    isTaskActionable,
    isTaskFinished,
    normalizeFocusTaskLimit,
    resolveFeatureFlags,
    runAfterStoreWriteLock,
    safeFormatDate,
    safeParseDate,
    safeParseDueDate,
    shallow,
    tFallback,
    undoTaskCompletion,
    useTaskStore,
} from '@mindwtr/core';
import type { Area, Project, ProjectSequenceTaskCue, Section, StoreActionResult, Task, TaskStatus } from '@mindwtr/core';
import { useLanguage } from '../contexts/language-context';
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Animated as NativeAnimated, View } from 'react-native';
import { NavigationContext } from '@react-navigation/native';
import { MoreHorizontal, Trash2, Zap } from 'lucide-react-native';
import { markTaskEntry } from '../moe/motion';
import { emitMoeHaptic, moeHaptic } from '../moe/haptics';
import {
    beginMoeCompletion, cancelMoeCompletion, completionMessage, completionTask,
    finishMoeCompletion, nextOccurrence, publishListCompleted, recurringUndoOptions,
} from '../moe/completion';
import { MoeCompletionRow, useMoeCompletionRow } from '../moe/MoeCompletionRow';
import type { FeedbackAppearance } from '../moe/MoeCompletionFeedbackState';
import { ThemeColors } from '../hooks/use-theme-colors';
import { useStatusColors } from '../hooks/use-status-colors';
import { getLocalDayKey } from '../hooks/use-local-day-key';
import { TASK_COMPLETION_TOAST_KEY, useToast } from '../contexts/toast-context';
import { AppPressable } from './app-pressable';
import { presentProjectNextActionPrompt } from './project-next-action-prompt';
import {
    canExecuteTaskChecklist,
    SwipeableTaskItemContent,
} from './swipeable-task-item/SwipeableTaskItemContent';
import { ProjectNextActionPromptModal } from './swipeable-task-item/ProjectNextActionPromptModal';
import { MoeModalPresence } from '@/moe/MoeModal';
import { SwipeableTaskItemStatusMenu } from './swipeable-task-item/SwipeableTaskItemStatusMenu';
import { CompletedAtPicker } from './completed-at-picker';
import {
    MOE_SWIPE_DRAG_OFFSET,
    MOE_SWIPE_FRICTION,
    MOE_SWIPE_OPEN_THRESHOLD,
    MoeSwipeActionsTrack,
    moeSwipeActionStyles,
} from '@/moe/MoeSwipeActionsTrack';
import { CompactText } from '@/components/compact-text';
import {
    useSwipeableChecklist,
    type ChecklistItemMutation,
    type ChecklistItems,
} from './swipeable-task-item/useSwipeableChecklist';
import { settleStoreAction } from './store-action-result';
import { deleteTaskWithUndoToast } from './task-trash-undo';
import { isTaskProjectWritable, taskQuickChangeToast } from '../moe/task-quick-actions';

/**
 * Everything a row can mutate, on one object whose identity never changes
 * (#766). Rows bind their own task into these, so a list can hand every row the
 * same object instead of a fresh arrow per row per render — a fresh arrow is
 * what defeats the memo boundary below.
 */
export type TaskRowActions = {
    edit: (task: Task, initialSection?: 'checklist') => void;
    changeStatus: (task: Task, status: TaskStatus) => void | Promise<unknown>;
    remove: (task: Task) => void | Promise<unknown>;
    /** Omitted by lists without multi-select. */
    toggleSelect?: (task: Task) => void;
};

export interface SwipeableTaskItemProps {
    task: Task;
    checklistRowKey?: string;
    expandedChecklistRows?: Set<string>;
    isDark: boolean;
    /** Theme colors object from useThemeColors hook */
    tc: ThemeColors;
    /** Preferred over the per-row `onPress`/`onStatusChange`/`onDelete` arrows. */
    actions?: TaskRowActions;
    onPress?: (initialSection?: 'checklist') => void;
    onStatusChange?: (status: TaskStatus) => void | Promise<unknown>;
    onDelete?: () => void | Promise<unknown>;
    /** Receives the row's task so callers can pass one stable handler. */
    onLongPressAction?: (task: Task) => void;
    onLongPressActionLabel?: string;
    /** Hide context tags (useful when viewing a specific context) */
    hideContexts?: boolean;
    /** Multi-select mode for bulk actions */
    selectionMode?: boolean;
    isMultiSelected?: boolean;
    onToggleSelect?: () => void;
    isHighlighted?: boolean;
    showFocusToggle?: boolean;
    /** Announce-and-disable the star instead of offering a tap that can only refuse
     *  (Focus "Upcoming": every row there is deferred by construction). */
    focusToggleDisabledLabel?: string;
    /** Keep the focus star while allowing context-specific lists to avoid a redundant card outline. */
    showFocusHighlight?: boolean;
    hideStatusBadge?: boolean;
    /** Render the status control as a compact icon button (no status-name label) for single-status lists */
    statusBadgeAsIcon?: boolean;
    sequenceCue?: ProjectSequenceTaskCue;
    sequenceLabel?: string;
    disableSwipe?: boolean;
    interactionDisabled?: boolean;
    /** Keep the primary row press available for historical inspection only. */
    allowInspectionWhenDisabled?: boolean;
    hideChecklistProgress?: boolean;
    hideProjectMeta?: boolean;
    /** Title-only row: suppress the description preview and metadata parts row. */
    hideDetails?: boolean;
    onProjectPress?: (projectId: string) => void;
    onContextPress?: (context: string) => void;
    onTagPress?: (tag: string) => void;
    projectDeadlineLabel?: string;
    /** Optional compact content rendered inside the task card below its metadata. */
    footerContent?: React.ReactNode;
    rowContext?: SwipeableTaskItemRowContext;
}

type ProjectNextActionPromptState = {
    candidates: Task[];
    projectId: string;
    projectTitle: string;
    sectionId?: string;
    scope: 'project' | 'section';
    sectionTitle?: string;
};

type TaskStoreActions = ReturnType<typeof useTaskStore.getState>;

export type SwipeableTaskItemRowContext = {
    addTask: TaskStoreActions['addTask'];
    updateTask: TaskStoreActions['updateTask'];
    restoreTask: TaskStoreActions['restoreTask'];
    projects: Project[];
    sectionById: Map<string, Section>;
    areas: Area[];
    focusedCount: number;
    focusTaskLimit: number;
    prioritiesEnabled: boolean;
    timeEstimatesEnabled: boolean;
    timeSpentEnabled: boolean;
    showTaskAge: boolean;
};


type ResolvedRowCallbacks = {
    onPress: (initialSection?: 'checklist') => void;
    onStatusChange: (status: TaskStatus) => void | Promise<unknown>;
    onDelete: () => void | Promise<unknown>;
    onToggleSelect?: () => void;
};

type SwipeableTaskItemResolvedProps =
    Omit<SwipeableTaskItemProps, 'actions' | keyof ResolvedRowCallbacks> & ResolvedRowCallbacks;

type SwipeableTaskItemInnerProps = Omit<SwipeableTaskItemResolvedProps, 'rowContext'> & {
    rowContext: SwipeableTaskItemRowContext;
};

const noop = () => {};
const moeCompletionSnapshot = () => {
    const state = useTaskStore.getState();
    return {
        tasks: state._allTasks ?? state.tasks ?? [],
        projects: state._allProjects ?? state.projects ?? [],
        tasksById: state._tasksById?.size ? state._tasksById : undefined,
        projectsById: state._projectsById?.size ? state._projectsById : undefined,
    };
};

const checklistsMatch = (current: Task['checklist'], expected: ChecklistItems): boolean => {
    const currentItems = current ?? [];
    return currentItems.length === expected.length
        && currentItems.every((item, index) => {
            const expectedItem = expected[index];
            return expectedItem !== undefined
                && item.id === expectedItem.id
                && item.title === expectedItem.title
                && item.isCompleted === expectedItem.isCompleted;
        });
};

/** Binds this row's task into the shared `actions`, inside the memo boundary. */
function resolveRowCallbacks(props: SwipeableTaskItemProps): ResolvedRowCallbacks {
    const { actions, task } = props;
    const toggleSelect = actions?.toggleSelect;
    return {
        onPress: props.onPress ?? (actions ? section => section ? actions.edit(task, section) : actions.edit(task) : noop),
        onStatusChange: props.onStatusChange
            ?? (actions ? (status: TaskStatus) => actions.changeStatus(task, status) : noop),
        onDelete: props.onDelete ?? (actions ? () => actions.remove(task) : noop),
        onToggleSelect: props.onToggleSelect ?? (toggleSelect ? () => toggleSelect(task) : undefined),
    };
}

// Renders of task rows, read by TaskList to report how many rows a commit
// actually re-rendered (#766). Shared across lists on purpose: it is a diff
// taken around one list's render, and a second list rendering in the same pass
// is itself the thing worth seeing.
let taskRowRenderCount = 0;

export const readTaskRowRenderCount = (): number => taskRowRenderCount;

// The memo boundary for a single row (#766). Any store change re-renders the
// list, but a row re-renders only when the task object it draws — or one of the
// flags it draws — actually changed. Every prop is compared by identity, which
// is why per-row callbacks belong in `actions`. `tc` included: resolveThemeTokens
// hands out one object per distinct theme, so it only changes when the theme does.
// Not core's `shallow`: that one is stubbed out in several suites, which would
// quietly turn the boundary off under test.
function areRowPropsEqual(prev: SwipeableTaskItemProps, next: SwipeableTaskItemProps): boolean {
    const keys = Object.keys(prev) as (keyof SwipeableTaskItemProps)[];
    if (keys.length !== Object.keys(next).length) return false;
    return keys.every((key) => Object.is(prev[key], next[key]));
}

function SwipeableTaskItemRow(props: SwipeableTaskItemProps) {
    taskRowRenderCount += 1;
    const { actions: _actions, ...rest } = props;
    const resolved: SwipeableTaskItemResolvedProps = { ...rest, ...resolveRowCallbacks(props) };
    if (props.rowContext) {
        return <SwipeableTaskItemInner {...resolved} rowContext={props.rowContext} />;
    }
    return <StoreBackedSwipeableTaskItem {...resolved} />;
}

export const SwipeableTaskItem = React.memo(SwipeableTaskItemRow, areRowPropsEqual);

// Swipeable measures its right child before the gesture. Keep just that
// footprint while closed. The drag state lives below the task render so
// revealing buttons never rerenders the card or an expanded checklist.
function TaskSwipeable({ swipeableRef, enabled, compact, renderRightActions, children }: {
    swipeableRef: React.RefObject<Swipeable | null>;
    enabled: boolean;
    compact: boolean;
    renderRightActions: React.ComponentProps<typeof Swipeable>['renderRightActions'];
    children: React.ReactNode;
}) {
    const swipe = useSwipeRow(swipeableRef, !enabled);
    const [revealed, setRevealed] = useState(false);
    const { secondary, track, compact: compactButton } = moeSwipeActionStyles;
    const width = compact ? 3 * compactButton.width + 2 * track.gap : 2 * secondary.width + track.gap;
    return (
        <Swipeable
            ref={swipeableRef}
            {...swipe}
            onSwipeableOpenStartDrag={() => {
                swipe.onSwipeableOpenStartDrag();
                if (enabled) setRevealed(true);
            }}
            onSwipeableWillOpen={() => {
                swipe.onSwipeableWillOpen();
                if (enabled) setRevealed(true);
            }}
            onSwipeableClose={() => setRevealed(false)}
            renderRightActions={revealed && enabled ? renderRightActions : () => (
                <View pointerEvents="none" style={[track, { width }]} />
            )}
            friction={MOE_SWIPE_FRICTION}
            rightThreshold={MOE_SWIPE_OPEN_THRESHOLD}
            dragOffsetFromRightEdge={MOE_SWIPE_DRAG_OFFSET}
            overshootRight={false}
            enabled={enabled}
        >
            {children}
        </Swipeable>
    );
}

function StoreBackedSwipeableTaskItem(props: Omit<SwipeableTaskItemInnerProps, 'rowContext'>) {
    const rowContext = useTaskStore((state): SwipeableTaskItemRowContext => {
        const resolvedFeatureFlags = resolveFeatureFlags(state.settings);
        return {
            addTask: state.addTask,
            updateTask: state.updateTask,
            restoreTask: state.restoreTask,
            projects: state.projects,
            sectionById: state._sectionsById,
            areas: state.areas,
            focusedCount: state.getFocusedCount(),
            focusTaskLimit: normalizeFocusTaskLimit(state.settings?.gtd?.focusTaskLimit),
            prioritiesEnabled: resolvedFeatureFlags.priorities,
            timeEstimatesEnabled: resolvedFeatureFlags.timeEstimates,
            timeSpentEnabled: resolvedFeatureFlags.pomodoro
                && state.settings?.gtd?.pomodoro?.linkTask === true,
            showTaskAge: state.settings?.appearance?.showTaskAge === true,
        };
    }, shallow);
    return <SwipeableTaskItemInner {...props} rowContext={rowContext} />;
}

function SwipeableTaskItemInner({
    task,
    isDark,
    tc,
    onPress,
    onStatusChange,
    onDelete,
    onLongPressAction,
    onLongPressActionLabel,
    hideContexts = false,
    selectionMode = false,
    isMultiSelected = false,
    onToggleSelect,
    isHighlighted = false,
    showFocusToggle = false,
    focusToggleDisabledLabel,
    showFocusHighlight = true,
    hideStatusBadge = false,
    statusBadgeAsIcon = false,
    sequenceCue,
    sequenceLabel,
    disableSwipe = false,
    interactionDisabled = false,
    allowInspectionWhenDisabled = false,
    hideChecklistProgress = false,
    hideProjectMeta = false,
    hideDetails = false,
    onProjectPress,
    onContextPress,
    onTagPress,
    projectDeadlineLabel,
    footerContent,
    checklistRowKey,
    expandedChecklistRows,
    rowContext,
}: SwipeableTaskItemInnerProps) {
    const swipeableRef = useRef<Swipeable>(null);
    const deletePendingRef = useRef(false);
    const quickEditPendingRef = useRef(false);
    const mutationBlockedRef = useRef(interactionDisabled || selectionMode || disableSwipe);
    mutationBlockedRef.current = interactionDisabled || selectionMode || disableSwipe;
    const { t, language } = useLanguage();
    const { showToast } = useToast();
    const navigation = useContext(NavigationContext);
    const statusColors = useStatusColors();
    const {
        addTask,
        updateTask,
        restoreTask,
        projects,
        sectionById,
        areas,
        focusTaskLimit,
        prioritiesEnabled,
        timeEstimatesEnabled,
        timeSpentEnabled,
        showTaskAge,
    } = rowContext;
    const canShowFocusToggle = !interactionDisabled
        && showFocusToggle
        && isTaskActionable(task);
    const [showStatusMenu, setShowStatusMenu] = useState(false);
    const [completionPending, setCompletionPending] = useState(false);
    const [optimisticFocus, setOptimisticFocus] = useState<{ taskId: string; focused: boolean }>();
    const focusWrite = useRef<{ taskId: string; focused: boolean; tail: Promise<void> } | null>(null);
    const rowTransition = useMoeCompletionRow(task.id, task.status === 'done', Boolean(task.recurrence));
    const completionAppearance = useRef<FeedbackAppearance | null>(null);
    const { arm: armRowExit, cancel: cancelRowExit, settle: settleRowExit,
        beginUndo: beginRowUndo, finishUndo: finishRowUndo, reduced } = rowTransition;
    const [projectNextActionPrompt, setProjectNextActionPrompt] = useState<ProjectNextActionPromptState | null>(null);
    const [projectNextActionTitle, setProjectNextActionTitle] = useState('');
    const [isProjectNextActionSubmitting, setIsProjectNextActionSubmitting] = useState(false);

    const closeProjectNextActionPrompt = useCallback(() => {
        setProjectNextActionPrompt(null);
        setProjectNextActionTitle('');
        setIsProjectNextActionSubmitting(false);
    }, []);

    const openProjectNextActionPromptIfNeeded = useCallback((completedTaskId: string) => {
        const storeState = useTaskStore.getState();
        const taskLookup = storeState._tasksById instanceof Map ? storeState._tasksById : null;
        const allTasks = Array.isArray(storeState._allTasks) ? storeState._allTasks : storeState.tasks;
        const allProjects = Array.isArray(storeState._allProjects) ? storeState._allProjects : storeState.projects;
        const latestTask = taskLookup?.get(completedTaskId)
            ?? allTasks.find((candidate) => candidate.id === completedTaskId)
            ?? task;
        const completedTask = { ...latestTask, status: 'done' as TaskStatus };
        const globalPromptResult = presentProjectNextActionPrompt(completedTask);
        if (globalPromptResult !== null) return;
        const promptTasks = allTasks.some((candidate) => candidate.id === completedTaskId)
            ? allTasks.map((candidate) => (candidate.id === completedTaskId ? completedTask : candidate))
            : [...allTasks, completedTask];
        const promptData = getProjectNextActionPromptData(completedTask, promptTasks, allProjects);
        if (!promptData) return;
        const allSections = Array.isArray(storeState.sections) ? storeState.sections : [];
        setProjectNextActionTitle('');
        setProjectNextActionPrompt({
            candidates: promptData.candidates,
            projectId: promptData.project.id,
            projectTitle: promptData.project.title,
            sectionId: completedTask.sectionId,
            scope: promptData.scope,
            sectionTitle: promptData.scope === 'section' && completedTask.sectionId
                ? allSections.find((section) => section.id === completedTask.sectionId)?.title
                : undefined,
        });
    }, [task]);

    const showActionFailure = useCallback((message?: string) => {
        showToast({
            title: tFallback(t, 'common.error', 'Error'),
            message: message || tFallback(t, 'task.updateFailed', 'Could not update task.'),
            tone: 'error',
            durationMs: 4200,
        });
    }, [showToast, t]);

    const commitChecklistMutation = useCallback(async (mutation: ChecklistItemMutation) => {
        // The backup may omit items or an entire task. Wait before deriving the
        // replacement checklist and deciding whether this tap completes its parent.
        const initialLoad = getPendingInitialStoreLoad();
        if (initialLoad) {
            try {
                await initialLoad;
            } catch {
                showActionFailure();
                return false;
            }
        }
        const snapshot = moeCompletionSnapshot();
        const latest = completionTask(snapshot, mutation.taskId);
        if (!latest || latest.deletedAt || !isTaskActionable(latest)
            || !isTaskProjectWritable(latest, snapshot.projects)) {
            showActionFailure();
            return false;
        }
        const previousChecklist = (latest.checklist ?? []) as ChecklistItems;
        if (!previousChecklist.some((item) => item.id === mutation.itemId)) {
            showActionFailure();
            return false;
        }
        // The queue stores the clicked item's intent, not an authoritative full
        // snapshot. Replaying that intent against the live task preserves edits,
        // inserts, deletes, and reordering that happened while an earlier write
        // was still settling.
        const nextChecklist = previousChecklist.map((item) => (
            item.id === mutation.itemId
                ? { ...item, isCompleted: mutation.isCompleted }
                : item
        ));
        const autoCompletesParent = mutation.isCompleted
            && nextChecklist.length > 0
            && nextChecklist.every((item) => item.isCompleted);
        if (!autoCompletesParent) {
            const outcome = await settleStoreAction(() => updateTask(mutation.taskId, {
                checklist: nextChecklist,
            }));
            if (!outcome.ok) {
                showActionFailure(outcome.message);
                return false;
            }
            const durableTask = completionTask(moeCompletionSnapshot(), mutation.taskId);
            return (durableTask?.checklist ?? nextChecklist) as ChecklistItems;
        }

        const operation = beginMoeCompletion(mutation.taskId, snapshot, true, { finalStep: true, reduced });
        if (!operation) return false;
        const previousStatus = latest.status;
        const wasFocusedToday = latest.isFocusedToday === true;
        setCompletionPending(true);
        armRowExit(operation.id, completionAppearance.current ?? undefined, Boolean(latest.recurrence));
        const outcome = await settleStoreAction(() => updateTask(mutation.taskId, {
            checklist: nextChecklist,
            status: 'done',
        }));
        const after = moeCompletionSnapshot();
        const durableTask = completionTask(after, mutation.taskId);
        const receipt = outcome.ok ? outcome.result?.recurringCompletion : undefined;
        const next = outcome.ok ? nextOccurrence(latest, after, receipt) : undefined;
        settleRowExit(operation.id, outcome.ok && (Boolean(next) || (durableTask?.status === 'done' && !durableTask.deletedAt)));
        const celebration = finishMoeCompletion(operation, outcome.ok, after, next);
        setCompletionPending(false);
        if (!outcome.ok) {
            showActionFailure(outcome.message);
            return false;
        }

        if (celebration && navigation?.isFocused() !== false) {
            void emitMoeHaptic({ event: 'listCompleted', interactionId: operation.id, occurredAt: operation.occurredAt });
            publishListCompleted(celebration);
        }
        showToast({
            message: completionMessage(formatTaskMarkedDoneMessage(t, latest.title), next, language),
            tone: 'info',
            actionLabel: tFallback(t, 'common.undo', 'Undo'),
            onAction: async () => {
                const undoSnapshot = moeCompletionSnapshot();
                const undoTask = completionTask(undoSnapshot, mutation.taskId);
                if (!undoTask
                    || undoTask.status !== 'done'
                    || !checklistsMatch(undoTask.checklist, nextChecklist)
                    || !isTaskProjectWritable(undoTask, undoSnapshot.projects)) {
                    showActionFailure(tFallback(
                        t,
                        'task.undoExpired',
                        'This task changed after completion. Undo is no longer available.',
                    ));
                    return;
                }
                void emitMoeHaptic({ event: 'undoReleased', interactionId: operation.id, ownerActive: navigation?.isFocused() !== false });
                cancelMoeCompletion(mutation.taskId, operation.id);
                cancelRowExit(operation.id, true);
                if (wasFocusedToday) beginRowUndo(operation.id);
                try {
                    const undoOutcome = await settleStoreAction(() => undoTaskCompletion(
                        mutation.taskId,
                        previousStatus,
                        wasFocusedToday,
                        {
                            restoreUpdates: { checklist: previousChecklist },
                            expectedCurrent: { status: 'done', checklist: nextChecklist },
                            ...recurringUndoOptions(receipt, language, showToast),
                        },
                    ));
                    if (!undoOutcome.ok) {
                        cancelRowExit(operation.id);
                        showActionFailure(undoOutcome.message);
                    }
                } finally {
                    finishRowUndo(operation.id);
                }
            },
            replaceKey: TASK_COMPLETION_TOAST_KEY,
            durationMs: 5200,
        });
        if (latest.projectId) openProjectNextActionPromptIfNeeded(mutation.taskId);
        return (durableTask?.checklist ?? nextChecklist) as ChecklistItems;
    }, [armRowExit, beginRowUndo, cancelRowExit, finishRowUndo, language, navigation, openProjectNextActionPromptIfNeeded, reduced, settleRowExit, showActionFailure, showToast, t, updateTask]);

    const checklistWriteDisabled = mutationBlockedRef.current || !isTaskActionable(task) || Boolean(rowTransition.reset);
    const {
        checklistProgress,
        localChecklist,
        showChecklist,
        setChecklistExpanded,
        toggleChecklist,
        toggleChecklistItem,
    } = useSwipeableChecklist(task, commitChecklistMutation, checklistWriteDisabled, checklistRowKey, expandedChecklistRows);

    const handleStatusChange = useCallback(async (status: TaskStatus, options?: {
        fromMenu?: boolean;
        backdated?: Partial<Pick<Task, 'completedAt' | 'timeSpentMinutes'>>;
    }) => {
        if (mutationBlockedRef.current) return;
        const initialLoad = getPendingInitialStoreLoad();
        if (initialLoad) {
            try {
                await initialLoad;
            } catch {
                showActionFailure();
                return;
            }
        }
        const snapshot = moeCompletionSnapshot();
        const latest = completionTask(snapshot, task.id);
        if (mutationBlockedRef.current) return;
        if ((initialLoad && !latest) || (latest && (latest.deletedAt || !isTaskProjectWritable(latest, snapshot.projects)))) {
            showActionFailure();
            return;
        }
        if (latest?.status === status) return;
        const operation = beginMoeCompletion(task.id, snapshot, status === 'done', { reduced });
        if (!operation) return;
        setCompletionPending(status === 'done');
        const previous = latest ?? task;
        const previousStatus = previous.status;
        const wasFocusedToday = previous.isFocusedToday === true;
        if (status === 'done') {
            void emitMoeHaptic({
                event: 'taskConfirmed',
                interactionId: operation.id,
                occurredAt: operation.occurredAt,
                ownerActive: navigation?.isFocused() !== false,
            });
            armRowExit(operation.id, completionAppearance.current ?? undefined, Boolean(previous.recurrence));
        } else {
            moeHaptic(options?.fromMenu && status === 'next' ? 'taskConfirmed' : 'selectionTick');
            cancelRowExit();
        }
        return settleStoreAction(() => options?.backdated
            ? updateTask(task.id, { status, ...options.backdated }, { captureUpdatedTask: true })
            : onStatusChange(status))
            .then((outcome) => {
                const after = moeCompletionSnapshot();
                const durableTask = completionTask(after, task.id);
                const write = outcome.ok ? outcome.result as StoreActionResult | undefined : undefined;
                // Older status callbacks return void, so keep the core receipt as a fallback.
                const recurringCompletion = write?.completion ?? write?.recurringCompletion
                    ?? (outcome.ok && status === 'done' && previous.recurrence ? getTaskRecurringCompletion(task.id) : undefined);
                const next = outcome.ok && status === 'done' ? nextOccurrence(previous, after, recurringCompletion) : undefined;
                const currentOperation = settleRowExit(operation.id, outcome.ok && (Boolean(next) || (durableTask?.status === 'done' && !durableTask.deletedAt)));
                const celebration = finishMoeCompletion(operation, outcome.ok && status === 'done', after, next);
                if (status === 'done' && !currentOperation) return;
                setCompletionPending(false);
                if (!outcome.ok) {
                    showActionFailure(outcome.message);
                    return;
                }
                if (status !== 'done') {
                    if (write?.updatedTask && status !== previousStatus) markTaskEntry(task.id);
                    if (write?.updatedTask) {
                        showToast(taskQuickChangeToast(previous, write,
                            formatTaskMovedMessage(t, previous.title, status), t, showActionFailure));
                    }
                }
                if (status === 'done' && previousStatus !== 'done') {
                    if (celebration && navigation?.isFocused() !== false) {
                        void emitMoeHaptic({ event: 'listCompleted', interactionId: operation.id, occurredAt: operation.occurredAt });
                        publishListCompleted(celebration);
                    }
                    // Completing mirrors deleting: immediate, with an undo toast
                    // instead of a confirmation (matches the desktop undo).
                    // No title: the one-line message plus Undo is the whole point,
                    // and a "Notice" header just makes the toast taller (#1044).
                    showToast({
                        message: completionMessage(formatTaskMarkedDoneMessage(t, previous.title), next, language),
                        tone: 'info',
                        actionLabel: tFallback(t, 'common.undo', 'Undo'),
                        onAction: async () => {
                            void emitMoeHaptic({ event: 'undoReleased', interactionId: operation.id, ownerActive: navigation?.isFocused() !== false });
                            cancelMoeCompletion(task.id, operation.id);
                            cancelRowExit(operation.id, true);
                            if (wasFocusedToday) beginRowUndo(operation.id);
                            try {
                                const outcome = await settleStoreAction(() => (
                                    undoTaskCompletion(task.id, previousStatus, wasFocusedToday,
                                        recurringUndoOptions(recurringCompletion, language, showToast))
                                ));
                                if (!outcome.ok) {
                                    cancelRowExit(operation.id);
                                    showActionFailure(outcome.message);
                                }
                            } finally {
                                finishRowUndo(operation.id);
                            }
                        },
                        replaceKey: TASK_COMPLETION_TOAST_KEY,
                        durationMs: 5200,
                    });
                    if (previous.projectId) openProjectNextActionPromptIfNeeded(task.id);
                }
            });
    }, [armRowExit, beginRowUndo, cancelRowExit, finishRowUndo, language, navigation, onStatusChange, openProjectNextActionPromptIfNeeded, reduced, settleRowExit, showActionFailure, showToast, t, task, updateTask]);

    const [completedAtPicker, setCompletedAtPicker] = useState<null | 'complete' | 'edit'>(null);

    useEffect(() => {
        if (!mutationBlockedRef.current) return;
        swipeableRef.current?.close();
        setShowStatusMenu(false);
        setCompletedAtPicker(null);
        setProjectNextActionPrompt(null);
    }, [disableSwipe, interactionDisabled, selectionMode]);
    useEffect(() => {
        if (!interactionDisabled) return;
        setShowStatusMenu(false);
        setCompletedAtPicker(null);
        closeProjectNextActionPrompt();
    }, [closeProjectNextActionPrompt, interactionDisabled]);

    const applyCompletedAt = useCallback((iso: string, timeSpentMinutes?: number) => {
        const mode = completedAtPicker;
        setCompletedAtPicker(null);
        if (!mode || mutationBlockedRef.current) return;
        if (mode === 'complete') {
            void handleStatusChange('done', { backdated: { completedAt: iso, ...(timeSpentEnabled && { timeSpentMinutes }) } });
            return;
        }
        void settleStoreAction(() => updateTask(task.id, { completedAt: iso })).then(outcome => {
            if (!outcome.ok) showActionFailure(outcome.message);
        });
    }, [completedAtPicker, handleStatusChange, showActionFailure, task.id, timeSpentEnabled, updateTask]);

    const handlePromoteProjectNextAction = useCallback((nextTaskId: string) => {
        if (interactionDisabled || isProjectNextActionSubmitting) return;
        setIsProjectNextActionSubmitting(true);
        void settleStoreAction(() => updateTask(nextTaskId, { status: 'next' }))
            .then((outcome) => {
                if (!outcome.ok) {
                    showActionFailure(outcome.message);
                    return;
                }
                closeProjectNextActionPrompt();
            })
            .finally(() => setIsProjectNextActionSubmitting(false));
    }, [closeProjectNextActionPrompt, interactionDisabled, isProjectNextActionSubmitting, showActionFailure, updateTask]);

    const handleCompleteProjectNextAction = useCallback(() => {
        if (interactionDisabled || !projectNextActionPrompt || isProjectNextActionSubmitting) return;
        const { projectId } = projectNextActionPrompt;
        setIsProjectNextActionSubmitting(true);
        // Archiving completes the project's remaining tasks in core and is
        // reversible (Reactivate); no confirmation, matching the Archive button.
        void settleStoreAction(() => useTaskStore.getState().updateProject(projectId, { status: 'archived' }))
            .then((outcome) => {
                if (!outcome.ok) {
                    showActionFailure(outcome.message);
                    return;
                }
                closeProjectNextActionPrompt();
            })
            .finally(() => setIsProjectNextActionSubmitting(false));
    }, [closeProjectNextActionPrompt, interactionDisabled, isProjectNextActionSubmitting, projectNextActionPrompt, showActionFailure]);

    const handleAddProjectNextAction = useCallback(() => {
        if (interactionDisabled || !projectNextActionPrompt || isProjectNextActionSubmitting) return;
        const title = projectNextActionTitle.trim();
        if (!title) return;
        setIsProjectNextActionSubmitting(true);
        void settleStoreAction(() => addTask(title, {
            status: 'next',
            projectId: projectNextActionPrompt.projectId,
            sectionId: projectNextActionPrompt.sectionId,
        }))
            .then((outcome) => {
                if (!outcome.ok) {
                    showActionFailure(outcome.message);
                    return;
                }
                closeProjectNextActionPrompt();
            })
            .finally(() => setIsProjectNextActionSubmitting(false));
    }, [
        addTask,
        closeProjectNextActionPrompt,
        interactionDisabled,
        isProjectNextActionSubmitting,
        projectNextActionPrompt,
        projectNextActionTitle,
        showActionFailure,
    ]);

    const resolveFocusPatch = (candidate: Task, allowUnclarified = false) => {
        const action = useTaskStore.getState().getFocusStarAction(candidate, { allowUnclarified });
        if (!action.canToggle) {
            const blockedText = getFocusStarBlockedText(t, action, focusTaskLimit);
            if (blockedText) {
                showToast({
                    title: tFallback(t, 'digest.focus', 'Focus'),
                    message: blockedText,
                    tone: 'warning',
                });
            }
            return undefined;
        }
        return action.patch;
    };
    const toggleFocus = () => {
        if (interactionDisabled || selectionMode || (focusToggleDisabledLabel && !task.isFocusedToday)) return;
        const pending = focusWrite.current?.taskId === task.id ? focusWrite.current : null;
        const patch = resolveFocusPatch(pending ? { ...task, isFocusedToday: pending.focused } : task);
        if (!patch) return;
        const intent = { taskId: task.id, focused: !!patch.isFocusedToday };
        setOptimisticFocus(intent);
        moeHaptic('selectionTick');
        const write = async () => {
            if (pending) {
                await pending.tail;
                const latest = useTaskStore.getState()._tasksById.get(task.id);
                if (latest && (Boolean(latest.isFocusedToday) === intent.focused || !resolveFocusPatch(latest))) return;
            }
            const outcome = await settleStoreAction(() => updateTask(task.id, patch));
            if (!outcome.ok) showActionFailure(outcome.message);
            else if (intent.focused) markTaskEntry(task.id);
        };
        // An older store echo must not undo a second tap while it is queued.
        const tail = write().finally(() => {
            if (focusWrite.current?.tail !== tail) return;
            focusWrite.current = null;
            setOptimisticFocus(undefined);
        });
        focusWrite.current = { ...intent, tail };
    };

    const runMenuEdit = (intent: { type: 'focus' } | { type: 'project'; projectId: string }) => {
        if (mutationBlockedRef.current || quickEditPendingRef.current) return;
        quickEditPendingRef.current = true;
        void settleStoreAction(() => runAfterStoreWriteLock(async () => {
            if (mutationBlockedRef.current) return;
            const state = useTaskStore.getState();
            const latest = state._tasksById.get(task.id);
            const allProjects = state._allProjects;
            if (!latest || latest.deletedAt || !isTaskActionable(latest) || !isTaskProjectWritable(latest, allProjects)) {
                showActionFailure();
                return;
            }
            let updates: Partial<Task>;
            let message: string;
            if (intent.type === 'focus') {
                if (Boolean(latest.isFocusedToday) !== Boolean(task.isFocusedToday)) return;
                const inActiveList = !latest.projectId || allProjects.some(project => project.id === latest.projectId && project.status === 'active');
                const patch = resolveFocusPatch(latest, latest.status === 'inbox' && inActiveList);
                if (!patch) return;
                updates = patch;
                message = latest.title + ' · ' + (patch.isFocusedToday ? t('agenda.addToFocus') : t('agenda.removeFromFocus'));
            } else {
                const destination = allProjects.find(project => project.id === intent.projectId && project.status === 'active' && !project.deletedAt && !project.purgedAt);
                if (!destination) {
                    showActionFailure(tFallback(t, 'projects.taskMoveFailed', 'Could not move task.'));
                    return;
                }
                const moving = latest.projectId !== destination.id;
                if (!moving && latest.status !== 'inbox') return;
                updates = {
                    ...(moving && { projectId: destination.id, order: getNextProjectOrder(destination.id, state._allTasks) }),
                    ...(latest.status === 'inbox' && { status: 'next' }),
                };
                message = tFallback(t, 'projects.taskMovedTo', 'Moved to {{name}}').replace('{{name}}', destination.title);
            }
            if (intent.type === 'focus') {
                setOptimisticFocus({ taskId: latest.id, focused: !!updates.isFocusedToday });
                moeHaptic('selectionTick');
            } else moeHaptic('taskConfirmed');
            const write = await updateTask(latest.id, updates, { captureUpdatedTask: true, expectedTask: latest });
            if (!write.success) return write;
            if (write.updatedTask) {
                if (updates.isFocusedToday || updates.projectId || updates.status) markTaskEntry(task.id);
                showToast(taskQuickChangeToast(latest, write, message, t, showActionFailure));
            }
            return write;
        })).then(outcome => {
            if (!outcome.ok) showActionFailure(outcome.message);
        }).finally(() => {
            quickEditPendingRef.current = false;
            if (intent.type === 'focus' && !focusWrite.current) setOptimisticFocus(undefined);
        });
    };

    const changeMenuStatus = (status: TaskStatus, quickNext = false) => {
        if (mutationBlockedRef.current) return;
        void settleStoreAction(() => runAfterStoreWriteLock(() => {
            const latest = useTaskStore.getState()._tasksById.get(task.id);
            if (quickNext && latest && !isTaskActionable(latest)) return;
            return handleStatusChange(status, { fromMenu: true });
        })).then(outcome => { if (!outcome.ok) showActionFailure(outcome.message); });
    };

    // Status-aware action retained for assistive-technology action menus.
    const getLeftAction = (): { label: string; color: string; action: TaskStatus } => {
        if (task.status === 'done') {
            return { label: tFallback(t, 'archived.restoreToInbox', 'Restore'), color: statusColors.inbox.text, action: 'inbox' };
        } else if (task.status === 'next' || task.status === 'waiting') {
            // A Waiting For item completes when the other person delivers;
            // the status menu still offers Next for the rarer re-take (#1164).
            return { label: tFallback(t, 'common.done', 'Done'), color: statusColors.done.text, action: 'done' };
        } else if (task.status === 'someday' || task.status === 'reference') {
            return { label: tFallback(t, 'status.next', 'Next'), color: statusColors.next.text, action: 'next' };
        } else if (task.status === 'inbox') {
            return { label: tFallback(t, 'status.next', 'Next'), color: statusColors.next.text, action: 'next' };
        } else {
            return { label: tFallback(t, 'common.done', 'Done'), color: statusColors.done.text, action: 'done' };
        }
    };

    const leftAction = getLeftAction();
    const recurrenceLabel = formatRecurrenceLabel({ recurrence: task.recurrence, t });
    const body = (() => {
        const hasSteps = canExecuteTaskChecklist(task, checklistProgress);
        if (interactionDisabled && !allowInspectionWhenDisabled && !hasSteps) {
            return { action: 'disabled', label: '', hint: tFallback(t, 'projects.taskOrder', 'Task order'), state: { disabled: true } };
        }
        if (selectionMode && onToggleSelect) {
            return {
                action: 'select',
                label: isMultiSelected ? tFallback(t, 'task.deselect', 'Deselect task') : tFallback(t, 'task.select', 'Select task'),
                hint: tFallback(t, 'task.aria.selectionHint', 'Double-tap to toggle task selection.'),
                state: { selected: isMultiSelected },
            };
        }
        if (hasSteps) {
            return {
                action: 'checklist',
                label: showChecklist ? tFallback(t, 'markdown.collapse', 'Collapse') : tFallback(t, 'markdown.expand', 'Expand'),
                hint: showChecklist
                    ? tFallback(t, 'task.aria.collapseChecklistHint', 'Double-tap to collapse checklist steps.')
                    : tFallback(t, 'task.aria.expandChecklistHint', 'Double-tap to expand checklist steps.'),
                state: { expanded: showChecklist },
            };
        }
        return {
            action: 'details',
            label: interactionDisabled ? tFallback(t, 'common.view', 'View') : tFallback(t, 'common.edit', 'Edit'),
            hint: interactionDisabled
                ? tFallback(t, 'projects.archivedTaskInspectionHint', 'Double-tap to inspect this task. Reactivate the project to edit it.')
                : tFallback(t, 'task.aria.actionsHint', 'Double-tap to edit task details. More actions are available in the accessibility actions menu.'),
            state: undefined,
        };
    })();

    const showSwipeNext = task.status === 'inbox' || task.status === 'waiting' || task.status === 'someday';
    const moreLabelColor = showSwipeNext ? tc.text : tc.onTint;
    const renderRightActions = (progress: NativeAnimated.AnimatedInterpolation<number>, dragX: NativeAnimated.AnimatedInterpolation<number>) => (
      <MoeSwipeActionsTrack progress={progress} dragX={dragX}>
        {showSwipeNext && <AppPressable
            scaleOnPress={false}
            style={[moeSwipeActionStyles.secondary, moeSwipeActionStyles.compact, { backgroundColor: tc.tint }]}
            accessibilityRole="button" accessibilityLabel={tFallback(t, 'waiting.moveToNext', 'Move to Next')}
            testID="task-swipe-next"
            onPress={() => {
                swipeableRef.current?.close();
                changeMenuStatus('next', true);
            }}
        >
            <Zap size={20} color={tc.onTint} />
            <CompactText style={[moeSwipeActionStyles.label, { color: tc.onTint }]} numberOfLines={1}>{t('status.next')}</CompactText>
        </AppPressable>}
        <AppPressable
            scaleOnPress={false}
            style={[moeSwipeActionStyles.secondary, showSwipeNext && moeSwipeActionStyles.compact,
                { backgroundColor: showSwipeNext ? tc.inputBg : tc.tint }]}
            pressedColor="rgba(0, 0, 0, 0.18)"
            onPress={() => {
                swipeableRef.current?.close();
                if (mutationBlockedRef.current) return;
                moeHaptic('selectionTick');
                setShowStatusMenu(true);
            }}
            accessibilityLabel={tFallback(t, 'common.more', 'More')}
            accessibilityRole="button"
        >
            <MoreHorizontal size={20} color={moreLabelColor} />
            <CompactText style={[moeSwipeActionStyles.label, { color: moreLabelColor }]} numberOfLines={1}>
                {tFallback(t, 'common.more', 'More')}
            </CompactText>
        </AppPressable>
        <AppPressable
            scaleOnPress={false}
            style={[moeSwipeActionStyles.destructive, showSwipeNext && moeSwipeActionStyles.compact]}
            pressedColor="rgba(0, 0, 0, 0.18)"
            onPress={() => {
                swipeableRef.current?.close();
                handleDelete();
            }}
            accessibilityLabel={tFallback(t, 'task.aria.delete', 'Delete task')}
            accessibilityRole="button"
        >
            <Trash2 size={20} color="#FFFFFF" />
            <CompactText style={moeSwipeActionStyles.label} numberOfLines={1}>
                {t('common.delete')}
            </CompactText>
        </AppPressable>
      </MoeSwipeActionsTrack>
    );

    // The card and its spoken label used to parse and format each date twice.
    // Invalidate on local date/offset changes without a timer per mounted row.
    const { startTime, dueDate } = task;
    const now = startTime || dueDate ? new Date() : undefined;
    const dayKey = now && getLocalDayKey(now);
    const offset = now?.getTimezoneOffset();
    const dateLabels = useMemo(() => {
        void dayKey;
        void offset;
        void language;
        const start = startTime && safeParseDate(startTime);
        const due = dueDate && safeParseDueDate(dueDate);
        return {
            startLabel: start ? safeFormatDate(start, hasTimeComponent(startTime) ? 'Pp' : 'P') : null,
            dueLabel: due ? safeFormatDate(due, hasTimeComponent(dueDate) ? 'Pp' : 'P') : null,
            dueAt: due ? due.getTime() : null,
            startAfterDue: !!start && !!due && getTaskDateCoherenceIssues({ startTime, dueDate })
                .some(issue => issue.code === 'start_after_due'),
        };
    }, [dayKey, dueDate, language, offset, startTime]);
    const accessibilityLabel = [
        task.title,
        `${tFallback(t, 'taskEdit.statusLabel', 'Status')}: ${t(`status.${task.status}`)}`,
        dateLabels.startLabel && `${tFallback(t, 'taskEdit.startDateLabel', 'Start')}: ${dateLabels.startLabel}`,
        dateLabels.dueLabel && `${tFallback(t, 'taskEdit.dueDateLabel', 'Due')}: ${dateLabels.dueLabel}`,
        // The strip is the only priority signal on a mobile row, so the level
        // has to reach screen readers as text, not color alone.
        prioritiesEnabled && task.priority
            ? `${tFallback(t, 'taskEdit.priorityLabel', 'Priority')}: ${t(`priority.${task.priority}`)}`
            : null,
        sequenceCue === 'available' ? sequenceLabel : null,
        projectDeadlineLabel,
        recurrenceLabel ? `${tFallback(t, 'taskEdit.recurrenceLabel', 'Recurrence')}: ${recurrenceLabel}` : null,
    ].filter(Boolean).join('. ');

    const handlePress = () => {
        if (body.action === 'disabled') return;
        if (body.action === 'select') {
            onToggleSelect?.();
            return;
        }
        if (body.action === 'checklist') {
            if (!interactionDisabled) swipeableRef.current?.close();
            toggleChecklist();
            return;
        }
        onPress();
    };

    // Deleting is a recoverable move to Trash, so it happens immediately with
    // an undo toast instead of a confirmation alert. Permanent purge (in Trash)
    // keeps its confirmation.
    const handleDelete = () => {
        if (mutationBlockedRef.current || deletePendingRef.current) return;
        deletePendingRef.current = true;
        const deleteOccurredAt = Date.now();
        void emitMoeHaptic({ event: 'selectionTick', ownerActive: navigation?.isFocused() !== false });
        cancelRowExit();
        void deleteTaskWithUndoToast(t, task, onDelete, async () => {
            void emitMoeHaptic({ event: 'undoReleased', ownerActive: navigation?.isFocused() !== false });
            const restored = await settleStoreAction(() => restoreTask(task.id));
            if (!restored.ok) {
                showActionFailure(restored.message);
                return;
            }
        })
            .then((outcome) => {
                if (!outcome) return;
                if (!outcome.ok) {
                    showActionFailure(outcome.message);
                    return;
                }
                void emitMoeHaptic({ event: 'deleteConfirmed', occurredAt: deleteOccurredAt, ownerActive: navigation?.isFocused() !== false });
                showToast(outcome.result);
            })
            .finally(() => { deletePendingRef.current = false; });
    };

    const handleLongPress = () => {
        if (interactionDisabled) return;
        // Note: onDragStart is handled by the drag handle directly, not here
        if (onLongPressAction) {
            onLongPressAction(task);
            return;
        }
        if (onToggleSelect) {
            if (!selectionMode) moeHaptic('dragStarted');
            onToggleSelect();
        }
    };

    const accessibilityActions = [
        ...(body.action === 'disabled' ? [] : [{ name: 'activate', label: body.label }]),
        ...(body.action === 'checklist' ? [{ name: showChecklist ? 'collapse' : 'expand', label: body.label }] : []),
        ...(!interactionDisabled && !selectionMode
            ? [
                { name: 'changeStatus', label: leftAction.label },
                ...(onLongPressAction && onLongPressActionLabel
                    ? [{ name: 'longPressAction', label: onLongPressActionLabel }]
                    : []),
                { name: 'delete', label: tFallback(t, 'common.delete', 'Delete') },
            ]
            : []),
    ];

    const handleAccessibilityAction = (event: { nativeEvent: { actionName: string } }) => {
        const { actionName } = event.nativeEvent;
        if (actionName === 'activate') {
            handlePress();
            return;
        }
        if (body.action === 'checklist' && (actionName === 'expand' || actionName === 'collapse')) {
            if (!interactionDisabled) swipeableRef.current?.close();
            setChecklistExpanded(actionName === 'expand');
            return;
        }
        if (interactionDisabled || selectionMode) return;
        if (actionName === 'changeStatus') {
            handleStatusChange(leftAction.action);
            return;
        }
        if (actionName === 'longPressAction' && onLongPressAction) {
            onLongPressAction(task);
            return;
        }
        if (actionName === 'delete') {
            handleDelete();
        }
    };

    const displayTask = useMemo(() => {
        if (optimisticFocus?.taskId !== task.id && (prioritiesEnabled || !task.priority)
            && (timeEstimatesEnabled || !task.timeEstimate) && (timeSpentEnabled || task.timeSpentMinutes == null)) return task;
        return {
            ...task,
            isFocusedToday: optimisticFocus?.taskId === task.id ? optimisticFocus.focused : task.isFocusedToday,
            priority: prioritiesEnabled ? task.priority : undefined,
            timeEstimate: timeEstimatesEnabled ? task.timeEstimate : undefined,
            timeSpentMinutes: timeSpentEnabled ? task.timeSpentMinutes : undefined,
        };
    }, [optimisticFocus, prioritiesEnabled, task, timeEstimatesEnabled, timeSpentEnabled]);
    const content = (
        <SwipeableTaskItemContent
            accessibilityActions={accessibilityActions}
            accessibilityHint={body.hint}
            accessibilityLabel={accessibilityLabel}
            accessibilityState={body.state}
            areas={areas}
            canShowFocusToggle={canShowFocusToggle}
            checklistProgress={checklistProgress}
            dateLabels={dateLabels}
            hideChecklistProgress={hideChecklistProgress || task.status === 'reference'}
            hideContexts={hideContexts}
            hideProjectMeta={hideProjectMeta}
            hideStatusBadge={hideStatusBadge}
            hideDetails={hideDetails}
            statusBadgeAsIcon={statusBadgeAsIcon}
            isDark={isDark}
            isHighlighted={isHighlighted}
            isMultiSelected={isMultiSelected}
            showFocusHighlight={showFocusHighlight}
            interactionDisabled={interactionDisabled}
            language={language}
            localChecklist={localChecklist}
            checklistWriteDisabled={checklistWriteDisabled}
            onAccessibilityAction={handleAccessibilityAction}
            onContextPress={onContextPress}
            onEditCompletedAt={!interactionDisabled && isTaskFinished(task) && !selectionMode
                ? () => setCompletedAtPicker('edit')
                : undefined}
            onLongPress={handleLongPress}
            onOpenStatusMenu={() => {
                if (!mutationBlockedRef.current) setShowStatusMenu(true);
            }}
            onPress={handlePress}
            onComplete={() => handleStatusChange(task.status === 'done' ? 'inbox' : 'done')}
            onEditChecklist={() => onPress('checklist')}
            completionPending={completionPending}
            completionCheckExit={rowTransition.checkExit}
            completionReset={rowTransition.reset}
            completionMeasureRefs={rowTransition.measurementRefs}
            completionAppearanceRef={completionAppearance}
            onProjectPress={onProjectPress}
            onTagPress={onTagPress}
            projectDeadlineLabel={projectDeadlineLabel}
            footerContent={footerContent}
            recurrenceLabel={recurrenceLabel}
            onToggleChecklist={toggleChecklist}
            onToggleChecklistItem={toggleChecklistItem}
            onToggleFocus={toggleFocus}
            focusToggleDisabledLabel={task.isFocusedToday ? undefined : focusToggleDisabledLabel}
            projects={projects}
            sectionById={sectionById}
            selectable={Boolean(onToggleSelect)}
            selectionMode={selectionMode}
            sequenceCue={sequenceCue}
            showChecklist={task.status !== 'reference' && showChecklist}
            showTaskAge={showTaskAge}
            t={t}
            task={displayTask}
            tc={tc}
        />
    );

    return (
        <>
            <MoeCompletionRow transition={rowTransition}>
            {disableSwipe || interactionDisabled ? (
                content
            ) : (
                <TaskSwipeable
                    swipeableRef={swipeableRef}
                    compact={showSwipeNext}
                    renderRightActions={renderRightActions}
                    enabled={!selectionMode}
                >
                    {content}
                </TaskSwipeable>
            )}
            </MoeCompletionRow>

            <MoeModalPresence>
            {!interactionDisabled && !selectionMode && !disableSwipe && showStatusMenu && <SwipeableTaskItemStatusMenu
                onClose={() => setShowStatusMenu(false)}
                onStatusChange={changeMenuStatus}
                onBackdatedComplete={task.status === 'done' ? undefined : () => setCompletedAtPicker('complete')}
                onMoveToNext={() => changeMenuStatus('next', true)}
                onToggleFocus={() => runMenuEdit({ type: 'focus' })}
                onAssignProject={projectId => runMenuEdit({ type: 'project', projectId })}
                task={task}
                projects={projects}
                canEdit={!task.deletedAt && isTaskProjectWritable(task, projects)}
                isDark={isDark}
                language={language}
                tc={tc}
                t={t}
            />}
            {!interactionDisabled && completedAtPicker ? (
                <CompletedAtPicker
                    initialValue={completedAtPicker === 'edit' ? (task.completedAt || task.updatedAt) : undefined}
                    initialTimeSpentMinutes={task.timeSpentMinutes}
                    showTimeSpent={completedAtPicker === 'complete' && timeSpentEnabled}
                    onCancel={() => setCompletedAtPicker(null)}
                    onConfirm={applyCompletedAt}
                    t={t}
                    tc={tc}
                />
            ) : null}
            {!interactionDisabled && projectNextActionPrompt ? (
                <ProjectNextActionPromptModal
                    visible={Boolean(projectNextActionPrompt)}
                    candidates={projectNextActionPrompt.candidates}
                    projectTitle={projectNextActionPrompt.projectTitle}
                    scope={projectNextActionPrompt.scope}
                    sectionTitle={projectNextActionPrompt.sectionTitle}
                    newTitle={projectNextActionTitle}
                    submitting={isProjectNextActionSubmitting}
                    tc={tc}
                    t={t}
                    onAddTask={handleAddProjectNextAction}
                    onCancel={closeProjectNextActionPrompt}
                    onChooseTask={handlePromoteProjectNextAction}
                    onCompleteProject={handleCompleteProjectNextAction}
                    onNewTitleChange={setProjectNextActionTitle}
                />
            ) : null}
            </MoeModalPresence>
        </>
    );
}
