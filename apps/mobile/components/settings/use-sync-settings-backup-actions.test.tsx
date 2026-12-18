import React from 'react';
import { act, create } from 'react-test-renderer';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Alert } from 'react-native';
import { applyMindwtrCsvImport, BackupSourceFileError, formatI18nTemplate, parseImportSource } from '@mindwtr/core';
import { mobileUiTranslation } from '@/moe/ui-text';
import * as dataTransfer from '@/lib/data-transfer';
import { useSyncSettingsBackupActions } from './use-sync-settings-backup-actions';

const appLogMocks = vi.hoisted(() => ({
    clearLog: vi.fn(),
    ensureLogFilePath: vi.fn(),
    logInfo: vi.fn(),
}));

const sharingMocks = vi.hoisted(() => ({
    isAvailableAsync: vi.fn(),
    shareAsync: vi.fn(),
}));

const coreMocks = vi.hoisted(() => ({
    getInMemoryAppDataSnapshot: vi.fn(),
}));

vi.mock('@mindwtr/core', async (importOriginal) => ({
    ...await importOriginal<typeof import('@mindwtr/core')>(),
    getInMemoryAppDataSnapshot: coreMocks.getInMemoryAppDataSnapshot,
}));

vi.mock('react-native', () => ({
    Alert: { alert: vi.fn() },
}));

vi.mock('expo-constants', () => ({
    default: { expoConfig: { extra: {} } },
}));

vi.mock('expo-sharing', () => sharingMocks);

vi.mock('@/lib/app-log', () => appLogMocks);

vi.mock('@/lib/settings-utils', () => ({
    logSettingsError: vi.fn(),
}));

vi.mock('@/lib/data-transfer', () => ({
    exportCurrentDataBackup: vi.fn(),
    importDgtData: vi.fn(),
    importMindwtrCsvData: vi.fn(),
    importOmniFocusData: vi.fn(),
    importTickTickData: vi.fn(),
    importTodoistData: vi.fn(),
    inspectBackupDocument: vi.fn(),
    inspectDgtDocument: vi.fn(),
    inspectMindwtrCsvDocument: vi.fn(),
    inspectOmniFocusDocument: vi.fn(),
    inspectTickTickDocument: vi.fn(),
    inspectTodoistDocument: vi.fn(),
    mergeDataFromBackup: vi.fn(),
    pickBackupDocument: vi.fn(),
    pickDgtDocument: vi.fn(),
    pickMindwtrCsvDocument: vi.fn(),
    pickOmniFocusDocument: vi.fn(),
    pickTickTickDocument: vi.fn(),
    pickTodoistDocument: vi.fn(),
    restoreDataFromBackup: vi.fn(),
    restoreLocalDataSnapshot: vi.fn(),
}));

type HookResult = ReturnType<typeof useSyncSettingsBackupActions>;

describe('useSyncSettingsBackupActions', () => {
    let latest: HookResult | null = null;
    const showToast = vi.fn();
    const showSettingsErrorToast = vi.fn();
    const showSettingsWarning = vi.fn();
    const setBackupAction = vi.fn();

    function Harness() {
        latest = useSyncSettingsBackupActions({
            refreshRecoverySnapshots: vi.fn(),
            settings: {},
            setBackupAction,
            showSettingsErrorToast,
            showSettingsWarning,
            showToast,
            t: (key: string) => key,
            tr: (key, values) => formatI18nTemplate(mobileUiTranslation(key, 'zh') ?? key, values ?? {}),
            updateSettings: vi.fn().mockResolvedValue(undefined),
        });
        return null;
    }

    beforeEach(() => {
        vi.clearAllMocks();
        latest = null;
        appLogMocks.ensureLogFilePath.mockResolvedValue('file://logs/mindwtr.log');
        sharingMocks.isAvailableAsync.mockResolvedValue(true);
        sharingMocks.shareAsync.mockResolvedValue(undefined);
        coreMocks.getInMemoryAppDataSnapshot.mockReturnValue({
            tasks: [], projects: [], sections: [], areas: [], people: [], settings: {},
        });
    });

    it.each([
        ['handleImportTodoist', 'import:todoist'],
        ['handleImportTickTick', 'import:ticktick'],
        ['handleImportDgt', 'import:dgt'],
        ['handleImportOmniFocus', 'import:omnifocus'],
        ['handleImportMindwtrCsv', 'import:mindwtr-csv'],
    ] as const)('tracks and clears the exact operation for %s cancellation', async (handlerName, action) => {
        await act(async () => {
            create(<Harness />);
        });

        await latest?.[handlerName]();

        expect(setBackupAction.mock.calls).toEqual([[action], [null]]);
    });

    it('tracks the exact recovery snapshot through confirmation', async () => {
        vi.mocked(dataTransfer.restoreLocalDataSnapshot).mockResolvedValue(undefined);
        await act(async () => {
            create(<Harness />);
        });

        await latest?.handleRestoreRecoverySnapshot('data.second.snapshot.json');
        expect(vi.mocked(Alert.alert).mock.calls[0][1]).toContain('导入前的快照可能为空');
        expect(vi.mocked(Alert.alert).mock.calls[0][1]).toContain('不会另存当前数据');
        expect(dataTransfer.restoreLocalDataSnapshot).not.toHaveBeenCalled();
        const [, , buttons] = vi.mocked(Alert.alert).mock.calls[0] as [string, string, Array<{ onPress?: () => Promise<void> }>];
        await act(async () => {
            await buttons[1].onPress?.();
        });

        expect(setBackupAction.mock.calls).toEqual([
            ['snapshot:data.second.snapshot.json'],
            [null],
        ]);
    });

    it('formats collision-safe recovery snapshot names as dates', async () => {
        await act(async () => {
            create(<Harness />);
        });

        const snapshotName = 'data.2026-08-09T12-34-05.123.1.snapshot.json';
        expect(latest?.formatRecoverySnapshotLabel(snapshotName)).toMatch(/:\d\d:05\.123 #1$/);
        expect(latest?.formatRecoverySnapshotLabel(snapshotName.replace('.1.snapshot', '.2.snapshot'))).toMatch(/ #2$/);
        expect(latest?.formatRecoverySnapshotLabel(snapshotName.replace('T12', 'T99'))).toContain('T99');
        expect(latest?.formatRecoverySnapshotLabel('unrecognized.snapshot.json')).toBe('unrecognized.snapshot.json');
    });

    it.each([0, 1])('explains completed and deleted CSV duplicates with %i new tasks and keeps Undo guarded', async (added) => {
        const fileName = '项目.csv';
        const original = 'Title,ID\nFirst,one\nSecond,two';
        const initial = parseImportSource('mindwtr-csv', { fileName, text: original });
        const current = applyMindwtrCsvImport(coreMocks.getInMemoryAppDataSnapshot(), initial.parsedData!).data;
        current.tasks[0].status = 'done';
        current.tasks[1].deletedAt = '2026-08-12T00:00:00Z';
        const parsed = parseImportSource('mindwtr-csv', { fileName, text: added ? original + '\nThird,three' : original });
        const result = applyMindwtrCsvImport(current, parsed.parsedData!);
        expect(result.importedTaskCount).toBe(added);
        const snapshotName = 'data.2026-08-13T10-00-00.020.snapshot.json';
        vi.mocked(dataTransfer.pickMindwtrCsvDocument).mockResolvedValueOnce({ fileName, uri: 'file://example.csv' });
        vi.mocked(dataTransfer.inspectMindwtrCsvDocument).mockResolvedValueOnce(parsed);
        vi.mocked(dataTransfer.importMindwtrCsvData).mockResolvedValueOnce({ result, snapshotName });
        await act(async () => { create(<Harness />); });
        await latest!.handleImportMindwtrCsv();
        const calls = vi.mocked(Alert.alert).mock.calls;
        expect(dataTransfer.importMindwtrCsvData).not.toHaveBeenCalled();
        await act(async () => { calls[0][2]![1].onPress?.(); });
        const [, message, buttons] = calls[1];
        expect(message).toContain(`新增 ${added} 个任务，跳过 2 个`);
        expect(message).toContain('相同 ID');
        expect(message).toContain('已完成');
        expect(message).toContain('回收站');
        expect(message).toContain('其中 1 个任务已在本机删除');
        expect(message).toContain('永久删除的任务不会重新导入');
        expect(message).toContain('完整替换本机数据');
        expect(message).not.toMatch(/skippedExistingRecords|adjustedRecords|already imported/);
        expect(showToast).not.toHaveBeenCalled();
        expect(buttons![0].text).toBe('settings.undoImport');
        await act(async () => { buttons![0].onPress?.(); });
        expect(dataTransfer.restoreLocalDataSnapshot).not.toHaveBeenCalled();
        expect(calls[2][2]![1].style).toBe('destructive');
        await act(async () => { await calls[2][2]![1].onPress?.(); });
        expect(dataTransfer.restoreLocalDataSnapshot).toHaveBeenCalledWith(snapshotName);
    });

    it.each([
        ['Dgt', dataTransfer.pickDgtDocument, dataTransfer.inspectDgtDocument, dataTransfer.importDgtData],
        ['TickTick', dataTransfer.pickTickTickDocument, dataTransfer.inspectTickTickDocument, dataTransfer.importTickTickData],
        ['OmniFocus', dataTransfer.pickOmniFocusDocument, dataTransfer.inspectOmniFocusDocument, dataTransfer.importOmniFocusData],
        ['Todoist', dataTransfer.pickTodoistDocument, dataTransfer.inspectTodoistDocument, dataTransfer.importTodoistData],
        ['MindwtrCsv', dataTransfer.pickMindwtrCsvDocument, dataTransfer.inspectMindwtrCsvDocument, dataTransfer.importMindwtrCsvData],
    ] as const)(
        'reports partial imports from %s without attributing a skipped list to a task ID', async (source, pick, inspect, execute) => {
            vi.mocked(pick).mockResolvedValueOnce({ fileName: 'x', uri: 'file://x' });
            vi.mocked(inspect).mockResolvedValueOnce({
                valid: true, parsedData: {}, parsedProjects: [],
                preview: { taskCount: 5, projects: [], warnings: [] },
            } as never);
            vi.mocked(execute).mockResolvedValueOnce({
                snapshotName: 'snapshot', result: { importedTaskCount: 3, warnings: ['1 unsupported repeat rule'] },
            } as never);
            await act(async () => { create(<Harness />); });
            await latest![`handleImport${source}`]();
            const calls = vi.mocked(Alert.alert).mock.calls;
            if (source === 'Todoist') expect(calls[0][1]).toContain('下一步');
            if (source === 'TickTick') expect(calls[0][1]).toContain('保留完成状态');
            await act(async () => { calls[0][2]![1].onPress?.(); });
            expect(calls[1][1]).toContain('新增 3 个任务，跳过 2 个');
            expect(calls[1][1]).toContain(source === 'Todoist' ? '相同 ID 的 Todoist 清单' : '相同 ID 的任务');
            expect(calls[1][1]).toContain('settings.importDiagnostics.unsupportedRecurrence');
            expect(showSettingsErrorToast).not.toHaveBeenCalled();
        },
    );

    it.each([false, true])('distinguishes a normal CSV success from legacy row moves (%s)', async (moved) => {
        vi.mocked(dataTransfer.pickMindwtrCsvDocument).mockResolvedValueOnce({ fileName: 'x', uri: 'file://x' });
        vi.mocked(dataTransfer.inspectMindwtrCsvDocument).mockResolvedValueOnce({
            valid: true, parsedData: {}, preview: { taskCount: 1, projects: [], warnings: [] },
        } as never);
        vi.mocked(dataTransfer.importMindwtrCsvData).mockResolvedValueOnce({
            snapshotName: 'snapshot', result: {
                importedTaskCount: moved ? 0 : 1,
                warnings: moved ? ['1 previously imported task was moved to match its CSV container.'] : [],
            },
        } as never);
        await act(async () => { create(<Harness />); });
        await latest!.handleImportMindwtrCsv();
        const calls = vi.mocked(Alert.alert).mock.calls;
        await act(async () => { calls[0][2]![1].onPress?.(); });
        if (moved) {
            expect(calls[1][1]).toContain('跳过 0 个');
            expect(calls[1][1]).toContain('调整 1 个已有任务');
            expect(calls[1][1]).not.toContain('相同 ID');
        } else {
            expect(calls).toHaveLength(1);
            expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ tone: 'success', actionLabel: 'settings.undoImport' }));
        }
    });

    it('exports the authoritative in-memory snapshot at press time', async () => {
        const snapshot = {
            tasks: [{ id: 'deleted-task', deleted: true, attachments: [{ id: 'deleted-file', deleted: true }] }],
            projects: [],
            sections: [],
            areas: [],
            people: [{ id: 'person-1', name: 'Ada' }],
            settings: { theme: 'dark' },
        };
        coreMocks.getInMemoryAppDataSnapshot.mockReturnValue(snapshot);

        await act(async () => {
            create(<Harness />);
        });
        await latest?.handleBackup();

        expect(coreMocks.getInMemoryAppDataSnapshot).toHaveBeenCalledTimes(1);
        expect(dataTransfer.exportCurrentDataBackup).toHaveBeenCalledWith(snapshot);
    });

    it('shows a warning instead of rejecting when Expo Go sharing fails', async () => {
        sharingMocks.isAvailableAsync.mockRejectedValue(new TypeError("Cannot read property 'replace' of undefined"));

        await act(async () => {
            create(<Harness />);
        });

        await expect(latest?.handleShareLog()).resolves.toBeUndefined();
        expect(showToast).toHaveBeenCalledWith({
            title: 'settings.debugLogging',
            message: 'settings.shareUnavailable',
            tone: 'warning',
        });
        expect(showSettingsErrorToast).not.toHaveBeenCalled();
    });

    it('shares the diagnostics log when sharing is available', async () => {
        await act(async () => {
            create(<Harness />);
        });

        await latest?.handleShareLog();

        expect(sharingMocks.shareAsync).toHaveBeenCalledWith('file://logs/mindwtr.log', { mimeType: 'text/plain' });
        expect(showToast).not.toHaveBeenCalled();
    });

    it('waits for the encryption posture line to reach the log file before sharing it', async () => {
        // `Share log` shares the log FILE. A fire-and-forget stamp races the share sheet and
        // the posture can miss the copy the user hands over (#1056 diagnostics review).
        let releaseWrite: (() => void) | undefined;
        appLogMocks.logInfo.mockImplementation(() => new Promise<null>((resolve) => {
            releaseWrite = () => resolve(null);
        }));

        await act(async () => {
            create(<Harness />);
        });

        const shared = latest!.handleShareLog();
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(appLogMocks.logInfo).toHaveBeenCalledWith(
            expect.stringContaining('[sync-encryption]'),
            expect.anything(),
        );
        expect(sharingMocks.shareAsync).not.toHaveBeenCalled();

        releaseWrite?.();
        await shared;

        expect(sharingMocks.shareAsync).toHaveBeenCalledWith('file://logs/mindwtr.log', { mimeType: 'text/plain' });
    });

    it('merges a backup only after the confirmation is accepted, and reports what changed', async () => {
        const backupData = { tasks: [], projects: [], sections: [], areas: [], settings: {} };
        vi.mocked(dataTransfer.pickBackupDocument).mockResolvedValue({ uri: 'file://backup.json', fileName: 'backup.json' });
        vi.mocked(dataTransfer.inspectBackupDocument).mockResolvedValue({
            valid: true,
            data: backupData,
            errors: [],
            warnings: [],
            metadata: { taskCount: 3, projectCount: 1, sectionCount: 0, areaCount: 0 },
        } as unknown as Awaited<ReturnType<typeof dataTransfer.inspectBackupDocument>>);
        vi.mocked(dataTransfer.mergeDataFromBackup).mockResolvedValue({
            snapshotName: 'data.snapshot.json',
            result: { stats: { tasks: { incomingOnly: 2, resolvedUsingIncoming: 3 } } },
        } as unknown as Awaited<ReturnType<typeof dataTransfer.mergeDataFromBackup>>);

        await act(async () => {
            create(<Harness />);
        });
        await latest?.handleMergeBackup();

        // Nothing is written until the user accepts the confirmation.
        expect(dataTransfer.mergeDataFromBackup).not.toHaveBeenCalled();
        const [title, , buttons] = vi.mocked(Alert.alert).mock.calls[0] as [string, string, Array<{ onPress?: () => void }>];
        expect(title).toBe('settings.mergeBackup');

        await act(async () => {
            buttons[1].onPress?.();
        });

        expect(dataTransfer.mergeDataFromBackup).toHaveBeenCalledWith(backupData);
        expect(showToast).toHaveBeenCalledWith(expect.objectContaining({
            title: 'settings.mergeBackup',
            tone: 'success',
        }));
        expect(dataTransfer.restoreDataFromBackup).not.toHaveBeenCalled();
    });

    it('exports CSV through the shared export path', async () => {
        await act(async () => {
            create(<Harness />);
        });
        await latest?.handleExportCsv();

        expect(dataTransfer.exportCurrentDataBackup).toHaveBeenCalledWith(expect.anything(), 'csv');
    });

    // D3: restore shipped without the undo action every other result path got, while the
    // release note already promised it.
    it('offers Undo on a restore result too', async () => {
        vi.mocked(dataTransfer.pickBackupDocument).mockResolvedValue({ uri: 'file://backup.json', fileName: 'backup.json' });
        vi.mocked(dataTransfer.inspectBackupDocument).mockResolvedValue({
            valid: true,
            data: { tasks: [], projects: [], sections: [], areas: [], people: [], settings: {} },
            errors: [],
            warnings: [],
            metadata: { taskCount: 0, projectCount: 0, sectionCount: 0, areaCount: 0 },
        } as never);
        vi.mocked(dataTransfer.restoreDataFromBackup).mockResolvedValue({
            snapshotName: 'data.2026-08-13T10-00-00.000.snapshot.json',
        } as never);

        await act(async () => { create(<Harness />); });
        await latest?.handleRestoreBackup();
        const [, , buttons] = vi.mocked(Alert.alert).mock.calls[0] as [string, string, Array<{ onPress?: () => void }>];
        await act(async () => { buttons[1].onPress?.(); });

        const toast = showToast.mock.calls[showToast.mock.calls.length - 1]?.[0];
        expect(toast.actionLabel).toBe('settings.undoImport');

        vi.mocked(Alert.alert).mockClear();
        await act(async () => { await toast.onAction?.(); });
        const [, , undoButtons] = vi.mocked(Alert.alert).mock.calls[0] as [string, string, Array<{ onPress?: () => void }>];
        await act(async () => { await undoButtons[1].onPress?.(); });

        expect(dataTransfer.restoreLocalDataSnapshot).toHaveBeenCalledWith('data.2026-08-13T10-00-00.000.snapshot.json');
    });

    // #Q-03: the result toast carries the rollback, so it dies with the message
    // instead of leaving a persistent affordance.
    it('offers Undo import on the result and restores that exact snapshot', async () => {
        vi.mocked(dataTransfer.pickBackupDocument).mockResolvedValue({ uri: 'file://backup.json', fileName: 'backup.json' });
        vi.mocked(dataTransfer.inspectBackupDocument).mockResolvedValue({
            valid: true,
            data: { tasks: [], projects: [], sections: [], areas: [], people: [], settings: {} },
            errors: [],
            warnings: [],
            metadata: { taskCount: 0, projectCount: 0, sectionCount: 0, areaCount: 0 },
        } as never);
        vi.mocked(dataTransfer.mergeDataFromBackup).mockResolvedValue({
            snapshotName: 'data.2026-08-13T10-00-00.000.snapshot.json',
            result: { stats: { tasks: { incomingOnly: 0, resolvedUsingIncoming: 0 } } },
        } as never);

        await act(async () => {
            create(<Harness />);
        });
        await latest?.handleMergeBackup();
        const [, , confirmButtons] = vi.mocked(Alert.alert).mock.calls[0] as [string, string, Array<{ onPress?: () => void }>];
        await act(async () => { confirmButtons[1].onPress?.(); });

        const toast = showToast.mock.calls.at(-1)?.[0];
        expect(toast.actionLabel).toBe('settings.undoImport');

        vi.mocked(Alert.alert).mockClear();
        await act(async () => { await toast.onAction?.(); });

        // Same destructive confirmation as a manual snapshot restore.
        const [undoTitle, , undoButtons] = vi.mocked(Alert.alert).mock.calls[0] as [string, string, Array<{ onPress?: () => void }>];
        expect(undoTitle).toBe('settings.undoImportConfirmTitle');
        expect(dataTransfer.restoreLocalDataSnapshot).not.toHaveBeenCalled();

        await act(async () => { await undoButtons[1].onPress?.(); });
        expect(dataTransfer.restoreLocalDataSnapshot).toHaveBeenCalledWith('data.2026-08-13T10-00-00.000.snapshot.json');
    });

    it('renders structured backup warnings through the active locale', async () => {
        vi.mocked(dataTransfer.pickBackupDocument).mockResolvedValue({ uri: 'file://backup.json', fileName: 'backup.json' });
        vi.mocked(dataTransfer.inspectBackupDocument).mockResolvedValue({
            valid: true,
            data: { tasks: [], projects: [], sections: [], areas: [], people: [], settings: {} },
            errors: [],
            warnings: ['raw newer-version warning'],
            diagnostics: [{
                code: 'backup-newer-version',
                params: { version: '2.0.0' },
                severity: 'warning',
            }],
            metadata: { taskCount: 0, projectCount: 0, sectionCount: 0, areaCount: 0 },
        } as Awaited<ReturnType<typeof dataTransfer.inspectBackupDocument>>);

        await act(async () => {
            create(<Harness />);
        });
        await latest?.handleRestoreBackup();

        expect(vi.mocked(Alert.alert).mock.calls[0]?.[1]).toContain('settings.backupDiagnostics.newerVersion');
        expect(vi.mocked(Alert.alert).mock.calls[0]?.[1]).not.toContain('raw newer-version warning');
    });

    it('localizes a structured oversized-backup error', async () => {
        vi.mocked(dataTransfer.pickBackupDocument).mockResolvedValue({ uri: 'file://backup.json', fileName: 'backup.json' });
        vi.mocked(dataTransfer.inspectBackupDocument).mockRejectedValue(new BackupSourceFileError(
            'backup-source-too-large',
            'raw oversized error',
            { maxSizeMb: 128 },
        ));

        await act(async () => {
            create(<Harness />);
        });
        await latest?.handleRestoreBackup();

        expect(showSettingsErrorToast).toHaveBeenCalledWith(
            'settings.backupMobile.restoreFailed',
            'settings.backupDiagnostics.tooLarge',
            5200,
        );
    });

    it('uses the active locale for an unknown backup size', async () => {
        function LocalizedHarness() {
            latest = useSyncSettingsBackupActions({
                refreshRecoverySnapshots: vi.fn(),
                settings: {},
                setBackupAction: vi.fn(),
                showSettingsErrorToast,
                showSettingsWarning,
                showToast,
                t: (key: string) => key,
                tr: (key: string) => key === 'settings.backupDiagnostics.unknownSize'
                    ? 'Impossible de vérifier la taille de la sauvegarde.'
                    : key,
                updateSettings: vi.fn().mockResolvedValue(undefined),
            });
            return null;
        }
        vi.mocked(dataTransfer.pickBackupDocument).mockResolvedValue({ uri: 'file://backup.json', fileName: 'backup.json' });
        vi.mocked(dataTransfer.inspectBackupDocument).mockRejectedValue(new BackupSourceFileError(
            'backup-source-size-unknown',
            'raw English error',
        ));

        await act(async () => {
            create(<LocalizedHarness />);
        });
        await latest?.handleRestoreBackup();

        expect(showSettingsErrorToast).toHaveBeenCalledWith(
            'settings.backupMobile.restoreFailed',
            'Impossible de vérifier la taille de la sauvegarde.',
            5200,
        );
    });
});
