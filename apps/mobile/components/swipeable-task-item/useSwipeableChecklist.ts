import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { getChecklistProgress, type Task } from '@mindwtr/core';

import {
    enqueueChecklistWrite,
    getChecklistWriteSnapshot,
    subscribeChecklistWrites,
    type ChecklistWriteCommitResult,
    type ChecklistItems,
} from './checklist-write-queue';

export type { ChecklistItems } from './checklist-write-queue';

// Use the same empty snapshot during mount and reconciliation. A fresh []
// in the effect caused every plain task to commit its complete row twice.
const emptyChecklist: ChecklistItems = [];

export type ChecklistItemMutation = {
    taskId: string;
    itemId: string;
    itemIndex: number;
    isCompleted: boolean;
    previousChecklist: ChecklistItems;
    nextChecklist: ChecklistItems;
};

export type CommitChecklistItemMutation = (
    mutation: ChecklistItemMutation,
) => Promise<ChecklistWriteCommitResult>;

/**
 * A virtualized list may remember expansion for each displayed copy. Business
 * writes use the original task so the final step shares its completion/Undo chain.
 * Writes are started without a debounce and kept in click order; optimistic
 * state therefore never jumps around when several items are tapped quickly.
 */
export function useSwipeableChecklist(
    task: Task,
    commitMutation: CommitChecklistItemMutation,
    writeDisabled = false,
    checklistRowKey?: string,
    expandedChecklistRows?: Set<string>,
) {
    const rowKey = checklistRowKey ?? task.id;
    const initialChecklist = getChecklistWriteSnapshot(task.id)?.checklist
        ?? task.checklist ?? emptyChecklist;
    const [showChecklist, setShowChecklist] = useState(() => expandedChecklistRows?.has(rowKey) ?? false);
    const [localChecklist, setLocalChecklist] = useState<ChecklistItems>(initialChecklist);
    const localChecklistRef = useRef<ChecklistItems>(initialChecklist);
    const taskIdRef = useRef(task.id);
    const writeDisabledRef = useRef(writeDisabled);
    const mounted = useRef(true);
    writeDisabledRef.current = writeDisabled;
    const latestCommit = useRef(commitMutation);
    useLayoutEffect(() => { latestCommit.current = commitMutation; }, [commitMutation]);

    const publishLocalChecklist = useCallback((checklist: ChecklistItems) => {
        localChecklistRef.current = checklist;
        if (mounted.current) setLocalChecklist(checklist);
    }, []);

    useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
        };
    }, []);

    useEffect(() => {
        taskIdRef.current = task.id;
        setShowChecklist(expandedChecklistRows?.has(rowKey) ?? false);
    }, [expandedChecklistRows, rowKey, task.id]);

    useEffect(() => {
        // A store echo must not replace a newer accepted sequence. A remounted
        // row reads the same task-level optimistic snapshot until the queue is
        // fully durable (or rolls back to its last durable snapshot).
        publishLocalChecklist(
            getChecklistWriteSnapshot(task.id)?.checklist
            ?? task.checklist ?? emptyChecklist,
        );
    }, [publishLocalChecklist, task.checklist, task.id]);

    useEffect(() => subscribeChecklistWrites(task.id, (snapshot) => {
        if (!mounted.current || taskIdRef.current !== task.id) return;
        publishLocalChecklist(snapshot.checklist);
    }), [publishLocalChecklist, task.id]);

    useEffect(() => {
        if (!writeDisabled) return;
        const acceptedSnapshot = getChecklistWriteSnapshot(task.id);
        publishLocalChecklist(acceptedSnapshot?.checklist ?? task.checklist ?? emptyChecklist);
    }, [publishLocalChecklist, task.checklist, task.id, writeDisabled]);

    const setChecklistExpanded = useCallback((expanded: boolean) => {
        if (expanded) expandedChecklistRows?.add(rowKey);
        else expandedChecklistRows?.delete(rowKey);
        setShowChecklist(expanded);
    }, [expandedChecklistRows, rowKey]);

    const toggleChecklist = useCallback(() => {
        if (expandedChecklistRows) setChecklistExpanded(!expandedChecklistRows.has(rowKey));
        else setShowChecklist((value) => !value);
    }, [expandedChecklistRows, rowKey, setChecklistExpanded]);

    const toggleChecklistItem = useCallback((itemId: string) => {
        if (writeDisabledRef.current) return Promise.resolve();
        const previousChecklist = getChecklistWriteSnapshot(task.id)?.checklist ?? localChecklistRef.current;
        const index = previousChecklist.findIndex((item) => item.id === itemId);
        const previousItem = previousChecklist[index];
        if (!previousItem) return Promise.resolve();
        const nextChecklist = previousChecklist.map((item, itemIndex) => (
            itemIndex === index ? { ...item, isCompleted: !item.isCompleted } : item
        ));
        const nextItem = nextChecklist[index];
        const operationTaskId = task.id;
        // Keep the callback shared by all steps stable across store echoes,
        // but bind the handler belonging to this tap before entering the queue.
        const commit = latestCommit.current;
        return enqueueChecklistWrite(
            { taskId: operationTaskId, previousChecklist, nextChecklist },
            () => commit({
                taskId: operationTaskId,
                itemId,
                itemIndex: index,
                isCompleted: nextItem.isCompleted,
                previousChecklist,
                nextChecklist,
            }),
        );
    }, [task.id]);

    const checklistProgress = useMemo(
        () => getChecklistProgress({ checklist: localChecklist }),
        [localChecklist],
    );

    return {
        checklistProgress,
        localChecklist,
        showChecklist,
        setChecklistExpanded,
        toggleChecklist,
        toggleChecklistItem,
    };
}
