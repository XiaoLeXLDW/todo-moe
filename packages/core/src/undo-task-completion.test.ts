import { beforeEach, describe, expect, it, vi } from 'vitest';

const storeState = vi.hoisted(() => ({
    _allTasks: [] as any[],
    deleteTask: vi.fn(),
    batchUpdateTasks: vi.fn(),
    restoreTask: vi.fn(),
    updateTask: vi.fn(),
    moveTask: vi.fn(),
    settings: { gtd: {} },
    getFocusedCount: vi.fn(() => 0),
}));

vi.mock('./store', () => ({
    getStorageAdapter: () => storeState,
    useTaskStore: { getState: () => storeState },
}));

import {
    formatTaskMarkedDoneMessage,
    formatTaskMovedMessage,
    undoTaskCompletion,
} from './undo-task-completion';

beforeEach(() => {
    vi.clearAllMocks();
    storeState._allTasks = [];
    storeState.deleteTask.mockResolvedValue({ success: true });
    storeState.batchUpdateTasks.mockResolvedValue({ success: true });
    storeState.restoreTask.mockResolvedValue({ success: true });
    storeState.updateTask.mockResolvedValue({ success: true });
    storeState.moveTask.mockResolvedValue({ success: true });
});

// The two keys ship with different placeholder conventions ('{title}' vs
// '{{title}}'); the formatters interpret the keys as they are, so both platforms
// get the same text from one home instead of hand-rolling a `.replace` each.
describe('task action toast text', () => {
    const passthrough = (key: string) => key;

    it('falls back to English when the key is missing', () => {
        expect(formatTaskMarkedDoneMessage(passthrough, 'File taxes')).toBe('File taxes marked Done');
        expect(formatTaskMovedMessage(passthrough, 'File taxes', 'waiting'))
            .toBe('File taxes moved to waiting');
    });

    it('fills a translated template and the translated status name', () => {
        const t = (key: string) => (
            key === 'task.markedDone' ? '{title} erledigt'
                : key === 'task.movedToStatus' ? '{{title}} nach {{status}} verschoben'
                    : key === 'status.waiting' ? 'Wartend'
                        : key
        );
        expect(formatTaskMarkedDoneMessage(t, 'Steuern')).toBe('Steuern erledigt');
        expect(formatTaskMovedMessage(t, 'Steuern', 'waiting')).toBe('Steuern nach Wartend verschoben');
    });
});

describe('guarded completion undo', () => {
    const completedChecklist = [
        { id: 'build', title: 'Build', isCompleted: true },
        { id: 'upload', title: 'Upload', isCompleted: true },
    ];
    const priorChecklist = [
        { id: 'build', title: 'Build', isCompleted: true },
        { id: 'upload', title: 'Upload', isCompleted: false },
    ];

    it('restores the checklist when the completion snapshot is still current', async () => {
        storeState._allTasks = [{
            id: 'release',
            title: 'Release',
            status: 'done',
            checklist: completedChecklist,
        }];

        await undoTaskCompletion('release', 'next', false, {
            restoreUpdates: { checklist: priorChecklist },
            expectedCurrent: { status: 'done', checklist: completedChecklist },
        });

        expect(storeState.batchUpdateTasks).toHaveBeenCalledWith([{ id: 'release', updates: expect.objectContaining({
            checklist: priorChecklist,
            status: 'next',
        }) }]);
    });

    it('refuses to overwrite a checklist edited after completion', async () => {
        storeState._allTasks = [{
            id: 'release',
            title: 'Release',
            status: 'done',
            checklist: [
                { id: 'build', title: 'Build v2', isCompleted: true },
                { id: 'upload', title: 'Upload', isCompleted: true },
                { id: 'notify', title: 'Notify Tibo', isCompleted: false },
            ],
        }];

        await expect(undoTaskCompletion('release', 'next', false, {
            restoreUpdates: { checklist: priorChecklist },
            expectedCurrent: { status: 'done', checklist: completedChecklist },
        })).rejects.toThrow('undo is no longer available');

        expect(storeState.deleteTask).not.toHaveBeenCalled();
        expect(storeState.updateTask).not.toHaveBeenCalled();
        expect(storeState.moveTask).not.toHaveBeenCalled();
    });

    it('refuses a legacy undo after the parent was moved or deleted', async () => {
        for (const changed of [{ status: 'waiting' }, { status: 'done', deletedAt: '2026-09-18T12:00:00Z' }]) {
            storeState._allTasks = [{ id: 'parent', ...changed }];
            await expect(undoTaskCompletion('parent', 'next', false)).rejects.toThrow('undo is no longer available');
        }
        expect(storeState.batchUpdateTasks).not.toHaveBeenCalled();
    });

    it('propagates a failed atomic undo without deleting or restoring either row separately', async () => {
        const completedAt = '2026-09-17T10:00:00.000Z';
        storeState._allTasks = [{
            id: 'release',
            title: 'Release',
            status: 'done',
            completedAt,
            rev: 2,
            revBy: 'local',
            checklist: completedChecklist,
            recurrence: { seriesId: 'release-series', frequency: 'weekly' },
        }, {
            id: 'release-next',
            title: 'Release',
            status: 'next',
            createdAt: completedAt,
            updatedAt: completedAt,
            rev: 1,
            revBy: 'local',
            recurrence: { seriesId: 'release-series', frequency: 'weekly' },
        }];
        storeState.batchUpdateTasks.mockResolvedValueOnce({ success: false, error: 'Batch rejected' });

        await expect(undoTaskCompletion('release', 'next', false, {
            restoreUpdates: { checklist: priorChecklist },
            expectedCurrent: { status: 'done', checklist: completedChecklist },
            recurringCompletion: {
                taskId: 'release',
                completedAt,
                rev: 2, revBy: 'local',
                successor: { id: 'release-next', status: 'next', rev: 1, revBy: 'local', updatedAt: completedAt },
            },
        })).rejects.toThrow('Batch rejected');

        expect(storeState.batchUpdateTasks).toHaveBeenCalledWith([
            { id: 'release', updates: expect.objectContaining({ status: 'next', checklist: priorChecklist }) },
            { id: 'release-next', updates: { deletedAt: expect.any(String) } },
        ]);
        expect(storeState.deleteTask).not.toHaveBeenCalled();
        expect(storeState.restoreTask).not.toHaveBeenCalled();
        expect(storeState.updateTask).not.toHaveBeenCalled();
    });
});
