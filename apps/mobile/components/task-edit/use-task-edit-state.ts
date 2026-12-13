import React from 'react';
import {
    areDraftAttachmentsDirty,
    flushPendingSave,
    isDeepJsonEqual,
    isTaskVisible,
    replayStartupEntityEdit,
    runAfterStoreWriteLock,
    toVisibleTask,
    useTaskStore,
    type Attachment,
    type AttachmentDraftSettlementInput,
    type Task,
} from '@mindwtr/core';
import {
    setTaskDraftField,
    type TaskDraft,
    type TaskDraftField,
} from '@mindwtr/core/task-draft';
import { getRecurrenceByDayValue } from './recurrence-utils';
import {
    createTaskEditDraft,
    buildTaskEditUpdatePatch,
    isTaskEditDraftDirty,
} from './task-edit-draft-adapter';
import { parseTokenList } from './task-edit-token-utils';
import {
    getActionErrorCode,
    getActionFailureMessage,
    getUnknownErrorMessage,
    isActionFailure,
} from '../store-action-result';
import { logInfo } from '../../lib/app-log';

export type TaskEditTab = 'task' | 'view';
const NOOP_ATTACHMENT_DRAFT_SETTLEMENT = () => {};

export type SetTaskEditDraftValue<T> = (
    value: T | ((current: T) => T),
    markDirty?: boolean,
) => void;

export type SetTaskEditDraftField = <K extends TaskDraftField>(
    field: K,
    value: TaskDraft[K],
    markDirty?: boolean,
) => void;

export type TaskEditDraftLifecycle = {
    cancel: () => Promise<boolean>;
    convertToReference: () => Promise<boolean>;
    discard: () => void;
    hasPendingChanges: () => boolean;
    save: () => Promise<boolean>;
};

export function resolveInitialTaskEditTab(target?: TaskEditTab, currentTask?: Task | null): TaskEditTab {
    if (target) return target;
    if (currentTask?.taskMode === 'list') return 'view';
    return 'view';
}

type UseTaskEditStateParams = {
    defaultTab?: TaskEditTab;
    onClose: () => void;
    onSave: (taskId: string, updates: Partial<Task>) => unknown;
    onSaveError: (message?: string) => void;
    resetCopilotStateRef: React.MutableRefObject<() => void>;
    settleAttachmentDraft?: (input: AttachmentDraftSettlementInput) => void;
    sections: { id: string; projectId?: string; deletedAt?: string | null }[];
    sessionId?: number;
    task: Task | null;
    tasks: Task[];
    tasksById?: ReadonlyMap<string, Task>;
    visible: boolean;
};

type DatePicker = 'start' | 'start-time' | 'due' | 'due-time' | 'review' | 'recurrence-end';
type AiModal = {
    title: string;
    message?: string;
    actions: { label: string; variant?: 'primary' | 'secondary'; onPress: () => void }[];
};

function initialEditorState(
    task: Task | null,
    defaultTab: TaskEditTab | undefined,
    sections: UseTaskEditStateParams['sections'],
    session: { id?: number },
) {
    const taskEditDraft = task ? createTaskEditDraft(task) : null;
    if (taskEditDraft?.draft.sectionId) {
        const { projectId, sectionId } = taskEditDraft.draft;
        if (!projectId || !sections.some((section) =>
            section.id === sectionId && section.projectId === projectId && !section.deletedAt
        )) {
            taskEditDraft.draft = setTaskDraftField(taskEditDraft.draft, 'sectionId', '');
        }
    }
    return {
        session,
        source: task,
        taskEditDraft,
        titleDraft: taskEditDraft?.draft.title ?? '',
        descriptionDraft: taskEditDraft?.draft.description ?? '',
        contextInputDraft: taskEditDraft?.draft.contexts ?? '',
        tagInputDraft: taskEditDraft?.draft.tags ?? '',
        customWeekdays: getRecurrenceByDayValue(task?.recurrence),
        editTab: resolveInitialTaskEditTab(defaultTab, task),
        showDescriptionPreview: false,
        isContextInputFocused: false,
        isTagInputFocused: false,
        showDatePicker: null as DatePicker | null,
        pendingStartDate: null as Date | null,
        pendingDueDate: null as Date | null,
        isAIWorking: false,
        aiModal: null as AiModal | null,
    };
}

export function useTaskEditState({
    defaultTab,
    onClose,
    onSave,
    onSaveError,
    resetCopilotStateRef,
    settleAttachmentDraft = NOOP_ATTACHMENT_DRAFT_SETTLEMENT,
    sections,
    sessionId,
    task,
    tasks,
    tasksById,
    visible,
}: UseTaskEditStateParams) {
    const liveTask = React.useMemo(() => {
        if (!task?.id) return task ?? null;
        if (!tasksById) return tasks.find((item) => item.id === task.id) ?? task;
        // The store index includes tombstones. Match the visible collection.
        const indexed = tasksById.get(task.id);
        return indexed && isTaskVisible(indexed) ? toVisibleTask(indexed) : task;
    }, [task, tasks, tasksById]);

    const source = visible ? liveTask : null;
    const isDirtyRef = React.useRef(false);
    const [stored, setEditor] = React.useState(() => initialEditorState(source, defaultTab, sections, { id: sessionId }));
    const newSession = stored.source?.id !== source?.id || stored.session.id !== sessionId;
    const refresh = !newSession && stored.source !== source && !isDirtyRef.current && !isDeepJsonEqual(stored.source, source);
    // Return the new draft even on the render that requests the reset. The
    // retained native window never commits a placeholder or the previous page.
    const editor = newSession || refresh
        ? initialEditorState(source, defaultTab, sections, newSession ? { id: sessionId } : stored.session)
        : stored;
    if (editor !== stored) setEditor(editor);

    const {
        session, taskEditDraft, titleDraft, descriptionDraft, contextInputDraft, tagInputDraft, customWeekdays,
        editTab, showDescriptionPreview, isContextInputFocused, isTagInputFocused, showDatePicker,
        pendingStartDate, pendingDueDate, isAIWorking, aiModal,
    } = editor;
    const activeSession = React.useRef(session);
    const taskEditDraftRef = React.useRef(taskEditDraft);
    const baseTaskRef = React.useRef(source);
    const attachmentDraftSettledRef = React.useRef(!source);
    const pendingDurability = React.useRef(new Set<string>());
    const titleDraftRef = React.useRef(titleDraft);
    const titleDebounceRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
    const descriptionDraftRef = React.useRef(descriptionDraft);
    const descriptionDebounceRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
    const {
        setTaskEditDraftState, setTitleDraft, setDescriptionDraft, setEditTab, setShowDescriptionPreview,
        setContextInputDraft, setTagInputDraft, setIsContextInputFocused, setIsTagInputFocused, setCustomWeekdays,
        setShowDatePicker, setPendingStartDate, setPendingDueDate, setIsAIWorking, setAiModal,
    } = React.useMemo(() => {
        // Late picker or async callbacks from a previous opening cannot edit
        // the next draft, including when both openings target the same task.
        function bind<K extends keyof typeof stored>(key: K, dirty = false) {
            return (value: React.SetStateAction<typeof stored[K]>, markDirty = dirty) => {
                if (activeSession.current !== session) return;
                if (markDirty) isDirtyRef.current = true;
                setEditor((current) => {
                    if (current.session !== session) return current;
                    const next = typeof value === 'function' ? value(current[key]) : value;
                    return Object.is(next, current[key]) ? current : { ...current, [key]: next };
                });
            };
        }
        return {
            setTaskEditDraftState: bind('taskEditDraft'),
            setTitleDraft: bind('titleDraft', true),
            setDescriptionDraft: bind('descriptionDraft', true),
            setEditTab: bind('editTab'),
            setShowDescriptionPreview: bind('showDescriptionPreview'),
            setContextInputDraft: bind('contextInputDraft'),
            setTagInputDraft: bind('tagInputDraft'),
            setIsContextInputFocused: bind('isContextInputFocused'),
            setIsTagInputFocused: bind('isTagInputFocused'),
            setCustomWeekdays: bind('customWeekdays'),
            setShowDatePicker: bind('showDatePicker'),
            setPendingStartDate: bind('pendingStartDate'),
            setPendingDueDate: bind('pendingDueDate'),
            setIsAIWorking: bind('isAIWorking'),
            setAiModal: bind('aiModal'),
        };
    }, [session]);
    const setDraftField = React.useCallback<SetTaskEditDraftField>((field, value, markDirty = true) => {
        setTaskEditDraftState((current) => {
            if (!current) return current;
            const draft = setTaskDraftField(current.draft, field, value);
            return draft === current.draft ? current : { ...current, draft };
        }, markDirty);
    }, [setTaskEditDraftState]);
    const setChecklist = React.useCallback<SetTaskEditDraftValue<Task['checklist']>>((value, markDirty = true) => {
        setTaskEditDraftState((current) => {
            if (!current) return current;
            const checklist = typeof value === 'function' ? value(current.checklist) : value;
            return checklist === current.checklist ? current : { ...current, checklist };
        }, markDirty);
    }, [setTaskEditDraftState]);
    const setAttachments = React.useCallback<SetTaskEditDraftValue<Attachment[] | undefined>>((value, markDirty = true) => {
        setTaskEditDraftState((current) => {
            if (!current) return current;
            const attachments = typeof value === 'function' ? value(current.attachments) : value;
            return attachments === current.attachments ? current : { ...current, attachments };
        }, markDirty);
    }, [setTaskEditDraftState]);

    const clearPendingTextChanges = React.useCallback(() => {
        if (titleDebounceRef.current) {
            clearTimeout(titleDebounceRef.current);
            titleDebounceRef.current = null;
        }
        if (descriptionDebounceRef.current) {
            clearTimeout(descriptionDebounceRef.current);
            descriptionDebounceRef.current = null;
        }
    }, []);

    const settleCurrentAttachmentDraft = React.useCallback((committedAttachments?: readonly Attachment[]) => {
        if (attachmentDraftSettledRef.current) return;
        // A successful store action is still optimistic: its immediate SQLite
        // write may be in flight. On a durability failure preserve every file
        // that either the old snapshot or the retrying new snapshot can own.
        const baselineTask = baseTaskRef.current;
        if (baselineTask && pendingDurability.current.has(baselineTask.id)) return;
        const currentDraft = taskEditDraftRef.current;
        if (baselineTask && currentDraft) {
            settleAttachmentDraft({
                baselineAttachments: baselineTask.attachments,
                draftAttachments: currentDraft.attachments,
                committedAttachments,
            });
        }
        attachmentDraftSettledRef.current = true;
    }, [settleAttachmentDraft]);
    const settleCurrentAttachmentDraftRef = React.useRef(settleCurrentAttachmentDraft);
    const committedSource = React.useRef(editor.source);
    React.useLayoutEffect(() => {
        const switched = activeSession.current !== session;
        if (switched || committedSource.current !== editor.source) {
            // Settle with both old references intact, never during render.
            if (switched) settleCurrentAttachmentDraftRef.current(baseTaskRef.current?.attachments);
            clearPendingTextChanges();
            activeSession.current = session;
            committedSource.current = editor.source;
            baseTaskRef.current = editor.source;
            attachmentDraftSettledRef.current = !editor.source;
            isDirtyRef.current = false;
            titleDraftRef.current = titleDraft;
            descriptionDraftRef.current = descriptionDraft;
            if (!switched) resetCopilotStateRef.current();
        }
        taskEditDraftRef.current = taskEditDraft;
        settleCurrentAttachmentDraftRef.current = settleCurrentAttachmentDraft;
    }, [clearPendingTextChanges, descriptionDraft, editor.source, resetCopilotStateRef, session,
        settleCurrentAttachmentDraft, taskEditDraft, titleDraft]);

    React.useEffect(() => () => {
        clearPendingTextChanges();
        settleCurrentAttachmentDraftRef.current(baseTaskRef.current?.attachments);
    }, [clearPendingTextChanges]);

    const writePatch = React.useCallback((taskId: string, updates: Partial<Task>): boolean | Promise<boolean> => {
        // This prop boundary intentionally retains its synchronous branch:
        // void-returning modal callbacks must close in the same tick.
        const settle = (result: unknown) => {
            if (!isActionFailure(result)) return true;
            onSaveError(getActionErrorCode(result) ?? getActionFailureMessage(result));
            return false;
        };
        const baseline = baseTaskRef.current;
        try {
            const result = runAfterStoreWriteLock(() => {
                const current = useTaskStore.getState()._tasksById.get(taskId);
                return onSave(taskId, baseline && current && current !== baseline
                    ? replayStartupEntityEdit(baseline, current, updates)
                    : updates);
            });
            if (result && typeof (result as PromiseLike<unknown>).then === 'function') {
                return Promise.resolve(result).then(settle).catch((error) => {
                    onSaveError(getActionErrorCode(error) ?? getUnknownErrorMessage(error));
                    return false;
                });
            }
            return settle(result);
        } catch (error) {
            onSaveError(getActionErrorCode(error) ?? getUnknownErrorMessage(error));
        }
        return false;
    }, [onSave, onSaveError]);

    const saveDraft = React.useCallback(async (mode: 'save' | 'cancel' = 'save'): Promise<boolean> => {
        if (activeSession.current !== session) return false;
        const currentTask = baseTaskRef.current ?? liveTask;
        if (!currentTask || !taskEditDraft) return Promise.resolve(false);
        clearPendingTextChanges();

        let saveDraftState = taskEditDraft;
        const nextProjectId = saveDraftState.draft.projectId;
        const nextSectionId = saveDraftState.draft.sectionId;
        if (nextProjectId && nextSectionId) {
            const isValid = sections.some((section) =>
                section.id === nextSectionId && section.projectId === nextProjectId && !section.deletedAt
            );
            if (!isValid) {
                saveDraftState = {
                    ...saveDraftState,
                    draft: setTaskDraftField(saveDraftState.draft, 'sectionId', ''),
                };
            }
        }

        let updates: Partial<Task> | null = buildTaskEditUpdatePatch(saveDraftState, currentTask, {
            title: titleDraftRef.current,
            description: descriptionDraftRef.current,
        });
        if (mode === 'cancel') {
            if (!updates) return false;
            updates = {
                ...updates,
                status: 'archived',
                cancelledAt: new Date().toISOString(),
                completedAt: undefined,
            };
        }
        const wasAwaitingDurability = pendingDurability.current.has(currentTask.id);
        if (updates && Object.keys(updates).length > 0) {
            const attachmentSaveRequiresDurability = areDraftAttachmentsDirty(
                saveDraftState.attachments,
                currentTask,
            );
            if (attachmentSaveRequiresDurability || mode === 'cancel') pendingDurability.current.add(currentTask.id);
            const saved = await Promise.resolve(writePatch(currentTask.id, updates));
            if (!saved) {
                if (!wasAwaitingDurability) pendingDurability.current.delete(currentTask.id);
                return false;
            }
        }
        if (pendingDurability.current.has(currentTask.id)) {
            try {
                await flushPendingSave();
            } catch (error) {
                onSaveError(getUnknownErrorMessage(error));
                // Keep the guard raised. The store retains a retry snapshot, so
                // neither the baseline bytes nor newly submitted bytes are yet
                // safe to classify as orphaned.
                return false;
            }
        }
        pendingDurability.current.delete(currentTask.id);
        if (activeSession.current !== session) return false;
        if (mode === 'cancel') {
            void logInfo('Mobile task cancellation draft saved', {
                scope: 'task-edit',
                extra: {
                    releaseCheck: 'v1.3.0/mobile-cancel-draft',
                    outcome: 'cancelled',
                },
            });
        }
        settleCurrentAttachmentDraft(saveDraftState.attachments ?? currentTask.attachments);
        onClose();
        return true;
    }, [
        clearPendingTextChanges,
        liveTask,
        onClose,
        onSaveError,
        sections,
        session,
        settleCurrentAttachmentDraft,
        taskEditDraft,
        writePatch,
    ]);

    const cancelDraft = React.useCallback(() => saveDraft('cancel'), [saveDraft]);

    const discardDraft = React.useCallback(() => {
        if (activeSession.current !== session) return;
        clearPendingTextChanges();
        const currentTask = baseTaskRef.current ?? liveTask;
        settleCurrentAttachmentDraft(currentTask?.attachments);
        onClose();
    }, [clearPendingTextChanges, liveTask, onClose, session, settleCurrentAttachmentDraft]);

    const hasPendingChanges = React.useCallback(() => {
        const currentTask = baseTaskRef.current ?? liveTask;
        if (!currentTask || !taskEditDraft) return false;
        let pendingDraft = taskEditDraft.draft;
        pendingDraft = setTaskDraftField(pendingDraft, 'title', titleDraftRef.current);
        pendingDraft = setTaskDraftField(pendingDraft, 'description', descriptionDraftRef.current);
        if (isContextInputFocused) {
            pendingDraft = setTaskDraftField(
                pendingDraft,
                'contexts',
                parseTokenList(contextInputDraft, '@').join(', '),
            );
        }
        if (isTagInputFocused) {
            pendingDraft = setTaskDraftField(
                pendingDraft,
                'tags',
                parseTokenList(tagInputDraft, '#').join(', '),
            );
        }
        return isTaskEditDraftDirty({ ...taskEditDraft, draft: pendingDraft }, currentTask);
    }, [
        contextInputDraft,
        isContextInputFocused,
        isTagInputFocused,
        liveTask,
        tagInputDraft,
        taskEditDraft,
    ]);

    const convertToReference = React.useCallback((): Promise<boolean> => {
        const currentTask = baseTaskRef.current ?? liveTask;
        if (!currentTask || activeSession.current !== session) return Promise.resolve(false);
        const referenceUpdate: Partial<Task> = {
            status: 'reference',
            startTime: undefined,
            dueDate: undefined,
            reviewAt: undefined,
            recurrence: undefined,
            showFutureRecurrence: undefined,
            priority: undefined,
            timeEstimate: undefined,
            isFocusedToday: false,
            pushCount: 0,
        };
        const applyReference = (saved: boolean) => {
            if (!saved || activeSession.current !== session) return false;
            const nextBaseTask = { ...currentTask, ...referenceUpdate };
            baseTaskRef.current = nextBaseTask;
            setTaskEditDraftState((current) => {
                if (!current) return current;
                let draft = current.draft;
                draft = setTaskDraftField(draft, 'status', 'reference');
                draft = setTaskDraftField(draft, 'startTime', '');
                draft = setTaskDraftField(draft, 'dueDate', '');
                draft = setTaskDraftField(draft, 'reviewAt', '');
                draft = setTaskDraftField(draft, 'recurrence', '');
                draft = setTaskDraftField(draft, 'recurrenceRRule', '');
                draft = setTaskDraftField(draft, 'showFutureRecurrence', false);
                draft = setTaskDraftField(draft, 'priority', '');
                draft = setTaskDraftField(draft, 'timeEstimate', '');
                draft = setTaskDraftField(draft, 'focusedToday', false);
                const next = { ...current, draft };
                isDirtyRef.current = isTaskEditDraftDirty(next, nextBaseTask);
                return next;
            });
            return true;
        };
        const saved = writePatch(currentTask.id, referenceUpdate);
        return saved instanceof Promise
            ? saved.then(applyReference)
            : Promise.resolve(applyReference(saved));
    }, [liveTask, session, setTaskEditDraftState, writePatch]);

    const draftLifecycle = React.useMemo<TaskEditDraftLifecycle>(() => ({
        cancel: cancelDraft,
        convertToReference,
        discard: discardDraft,
        hasPendingChanges,
        save: saveDraft,
    }), [cancelDraft, convertToReference, discardDraft, hasPendingChanges, saveDraft]);

    React.useEffect(() => {
        if (!visible || isContextInputFocused) return;
        const normalized = taskEditDraft?.draft.contexts ?? '';
        if (contextInputDraft !== normalized) {
            setContextInputDraft(normalized);
        }
    }, [contextInputDraft, isContextInputFocused, setContextInputDraft, taskEditDraft?.draft.contexts, visible]);

    React.useEffect(() => {
        if (!visible || isTagInputFocused) return;
        const normalized = taskEditDraft?.draft.tags ?? '';
        if (tagInputDraft !== normalized) {
            setTagInputDraft(normalized);
        }
    }, [isTagInputFocused, setTagInputDraft, tagInputDraft, taskEditDraft?.draft.tags, visible]);

    return {
        aiModal,
        contextInputDraft,
        customWeekdays,
        descriptionDebounceRef,
        descriptionDraft,
        descriptionDraftRef,
        editTab,
        isAIWorking,
        isContextInputFocused,
        isDirtyRef,
        isTagInputFocused,
        liveTask,
        pendingDueDate,
        pendingStartDate,
        setAiModal,
        setAttachments,
        setChecklist,
        setContextInputDraft,
        setCustomWeekdays,
        setDescriptionDraft,
        setDraftField,
        setEditTab,
        setIsAIWorking,
        setIsContextInputFocused,
        setIsTagInputFocused,
        setPendingDueDate,
        setPendingStartDate,
        setShowDatePicker,
        setShowDescriptionPreview,
        setTagInputDraft,
        setTitleDraft,
        showDatePicker,
        showDescriptionPreview,
        tagInputDraft,
        taskEditDraft,
        draftLifecycle,
        titleDebounceRef,
        titleDraft,
        titleDraftRef,
    };
}
