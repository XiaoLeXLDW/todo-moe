import { mobileLabel } from '@/moe/ui-text';
import { AppPressable } from '@/components/app-pressable';
import { closeOpenSwipe } from '@/moe/use-swipe-row';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Check } from 'lucide-react-native';
import { MOE_VISUAL } from '@/moe/visual-system';
import { View, Text, FlatList, StyleSheet, Alert } from 'react-native';
import { buildTrashTimeline, getInlineMarkdownPreview, isAreaFilterSelectionActive, projectMatchesAreaFilterSelection, shallow, taskMatchesAreaFilterSelection, tFallback, useTaskStore } from '@mindwtr/core';
import { FilteredEmptyState } from '@/components/filtered-empty-state';
import type { Project, StoreActionResult, Task } from '@mindwtr/core';
import { MarkdownInlineText } from '@/components/markdown-text';
import { assertBulkActionSucceeded, useSelectionBackHandler } from '@/components/use-task-list-selection';
import { getBulkActionFailureMessage } from '@/components/task-list-utils';
import { useToast } from '@/contexts/toast-context';
import { logError } from '@/lib/app-log';
import { useTheme } from '../../contexts/theme-context';
import { useLanguage } from '../../contexts/language-context';

import { useMobileAreaFilter } from '@/hooks/use-mobile-area-filter';
import { useThemeColors, ThemeColors } from '@/hooks/use-theme-colors';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { MoeStatusSwipeRow } from '@/moe/MoeStatusSwipeRow';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

function TrashSelectionIndicator({ isSelected, tc }: { isSelected: boolean; tc: ThemeColors }) {
  return (
    <View
      style={[
        styles.selectionIndicator,
        { borderColor: tc.tint, backgroundColor: isSelected ? tc.tint : 'transparent' },
      ]}
    >
      {isSelected && <Check size={16} strokeWidth={2.8} color={tc.onTint} />}
    </View>
  );
}

function TrashTaskItem({
  task,
  tc,
  onRestore,
  onDelete,
  onToggleSelect,
  selectLabel,
  selectionMode,
  isSelected,
  isHighlighted,
  typeLabel,
  deletedLabel,
  restoreLabel,
  deleteLabel,
}: {
  task: Task;
  tc: ThemeColors;
  onRestore: () => void;
  onDelete: () => void;
  onToggleSelect: () => void;
  selectLabel: string;
  selectionMode: boolean;
  isSelected: boolean;
  isHighlighted?: boolean;
  typeLabel: string;
  deletedLabel: string;
  restoreLabel: string;
  deleteLabel: string;
}) {
  return (
    <MoeStatusSwipeRow
      tc={tc}
      rowMarginBottom={styles.taskItem.marginBottom}
      disabled={selectionMode}
      restore={{ label: restoreLabel, onPress: onRestore }}
      remove={{ label: deleteLabel, onPress: onDelete }}
    >
      <AppPressable unstable_pressDelay={0}
        onPress={onToggleSelect}
        accessibilityRole="button"
        accessibilityLabel={`${selectLabel} ${task.title}`}
        accessibilityState={selectionMode ? { selected: isSelected } : undefined}
        style={[
          styles.taskItem,
          { backgroundColor: tc.taskItemBg, borderColor: tc.border },
          isHighlighted && !selectionMode && { borderWidth: 2, borderColor: tc.tint },
          selectionMode && isSelected && { borderWidth: 2, borderColor: tc.tint },
        ]}
      >
        {selectionMode && <TrashSelectionIndicator isSelected={isSelected} tc={tc} />}
        <View style={styles.taskContent}>
          <Text style={[styles.taskTitle, { color: tc.secondaryText }]} numberOfLines={2}>
            {task.title}
          </Text>
          {task.description && (
            <MarkdownInlineText
              markdown={getInlineMarkdownPreview(task.description)}
              tc={tc}
              style={[styles.taskDescription, { color: tc.secondaryText }]}
              numberOfLines={1}
            />
          )}
          <Text style={[styles.archivedDate, { color: tc.secondaryText }]}>{typeLabel}</Text>
          <Text style={[styles.archivedDate, { color: tc.secondaryText }]}>{deletedLabel}: {task.deletedAt ? new Date(task.deletedAt).toLocaleDateString() : 'Unknown'}</Text>
        </View>
        <View style={[styles.statusIndicator, { backgroundColor: '#6B7280' }]} />
      </AppPressable>
    </MoeStatusSwipeRow>
  );
}

function TrashProjectItem({
  project,
  tc,
  onRestore,
  onDelete,
  onToggleSelect,
  selectLabel,
  selectionMode,
  isSelected,
  typeLabel,
  deletedLabel,
  restoreLabel,
  deleteLabel,
}: {
  project: Project;
  tc: ThemeColors;
  onRestore: () => void;
  onDelete: () => void;
  onToggleSelect: () => void;
  selectLabel: string;
  selectionMode: boolean;
  isSelected: boolean;
  typeLabel: string;
  deletedLabel: string;
  restoreLabel: string;
  deleteLabel: string;
}) {
  return (
    <MoeStatusSwipeRow
      tc={tc}
      rowMarginBottom={styles.taskItem.marginBottom}
      disabled={selectionMode}
      restore={{ label: restoreLabel, onPress: onRestore }}
      remove={{ label: deleteLabel, onPress: onDelete }}
    >
      <AppPressable unstable_pressDelay={0}
        onPress={onToggleSelect}
        accessibilityRole="button"
        accessibilityLabel={`${selectLabel} ${project.title}`}
        accessibilityState={selectionMode ? { selected: isSelected } : undefined}
        style={[
          styles.taskItem,
          { backgroundColor: tc.taskItemBg, borderColor: tc.border },
          selectionMode && isSelected && { borderWidth: 2, borderColor: tc.tint },
        ]}
      >
        {selectionMode && <TrashSelectionIndicator isSelected={isSelected} tc={tc} />}
        <View style={styles.taskContent}>
          <Text style={[styles.taskTitle, { color: tc.secondaryText }]} numberOfLines={2}>
            {project.title}
          </Text>
          <Text style={[styles.archivedDate, { color: tc.secondaryText }]}>{typeLabel}</Text>
          <Text style={[styles.archivedDate, { color: tc.secondaryText }]}>{deletedLabel}: {project.deletedAt ? new Date(project.deletedAt).toLocaleDateString() : 'Unknown'}</Text>
        </View>
        <View style={[styles.statusIndicator, { backgroundColor: project.color || '#6B7280' }]} />
      </AppPressable>
    </MoeStatusSwipeRow>
  );
}

export default function TrashScreen() {
  const {
    _allTasks,
    _allProjects,
    projects,
    restoreTask,
    restoreTasks,
    restoreProject,
    purgeTask,
    purgeTasks,
    purgeProject,
    purgeDeletedTasks,
    purgeDeletedProjects,
    highlightTaskId,
    setHighlightTask,
  } = useTaskStore((state) => ({
    _allTasks: state._allTasks,
    _allProjects: state._allProjects,
    projects: state.projects,
    restoreTask: state.restoreTask,
    restoreTasks: state.restoreTasks,
    restoreProject: state.restoreProject,
    purgeTask: state.purgeTask,
    purgeTasks: state.purgeTasks,
    purgeProject: state.purgeProject,
    purgeDeletedTasks: state.purgeDeletedTasks,
    purgeDeletedProjects: state.purgeDeletedProjects,
    highlightTaskId: state.highlightTaskId,
    setHighlightTask: state.setHighlightTask,
  }), shallow);
  const { t } = useLanguage();
  const { showToast } = useToast();
  useTheme();
  const tc = useThemeColors();
  const insets = useSafeAreaInsets();
  const { areaById, resolvedAreaFilter, setAreaFilter } = useMobileAreaFilter();
  const areaFiltered = isAreaFilterSelectionActive(resolvedAreaFilter);
  const projectById = useMemo(() => new Map(projects.map((project) => [project.id, project])), [projects]);

  const trashedTasks = useMemo(() => _allTasks.filter((task) => (
    task.deletedAt
    && !task.purgedAt
    && taskMatchesAreaFilterSelection(task, resolvedAreaFilter, projectById, areaById)
  )), [_allTasks, areaById, projectById, resolvedAreaFilter]);

  const trashedProjects = useMemo(() => _allProjects.filter((project) => (
      project.deletedAt
      && !project.purgedAt
      && projectMatchesAreaFilterSelection(project, resolvedAreaFilter, areaById)
    )), [_allProjects, areaById, resolvedAreaFilter]);

  const trashItems = useMemo(
    () => buildTrashTimeline(trashedTasks, trashedProjects),
    [trashedProjects, trashedTasks],
  );
  const areaHidesAll = areaFiltered && trashItems.length === 0 && (
    _allTasks.some(task => task.deletedAt && !task.purgedAt)
    || _allProjects.some(project => project.deletedAt && !project.purgedAt)
  );

  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedTaskIds, setSelectedTaskIds] = useState<Set<string>>(new Set());
  const [selectedProjectIds, setSelectedProjectIds] = useState<Set<string>>(new Set());
  const selectionCount = selectedTaskIds.size + selectedProjectIds.size;
  const listExtraData = useMemo(
    () => ({ highlightTaskId, selectedProjectIds, selectedTaskIds, selectionMode }),
    [highlightTaskId, selectedProjectIds, selectedTaskIds, selectionMode],
  );

  useEffect(() => {
    const visibleTaskIds = new Set(trashedTasks.map((task) => task.id));
    setSelectedTaskIds((previous) => {
      const next = new Set(Array.from(previous).filter((id) => visibleTaskIds.has(id)));
      return next.size === previous.size ? previous : next;
    });
    const visibleProjectIds = new Set(trashedProjects.map((project) => project.id));
    setSelectedProjectIds((previous) => {
      const next = new Set(Array.from(previous).filter((id) => visibleProjectIds.has(id)));
      return next.size === previous.size ? previous : next;
    });
  }, [trashedProjects, trashedTasks]);

  const exitSelectionMode = useCallback(() => {
    setSelectionMode(false);
    setSelectedTaskIds(new Set());
    setSelectedProjectIds(new Set());
  }, []);

  useSelectionBackHandler(selectionMode, exitSelectionMode);

  const runTrashBulkAction = useCallback(async (
    label: string,
    action: () => Promise<(void | StoreActionResult)[]>,
  ) => {
    try {
      const results = await action();
      results.forEach(assertBulkActionSucceeded);
      exitSelectionMode();
    } catch (error) {
      void logError(error, { scope: 'tasks', extra: { message: `Trash bulk action failed: ${label}` } });
      showToast({
        title: t('common.notice'),
        message: getBulkActionFailureMessage(error, `${label} failed.`),
        tone: 'warning',
        durationMs: 4200,
      });
    }
  }, [exitSelectionMode, showToast, t]);

  const toggleTaskSelection = useCallback((taskId: string) => {
    setSelectionMode(true);
    setSelectedTaskIds((previous) => {
      const next = new Set(previous);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  }, []);

  const toggleProjectSelection = useCallback((projectId: string) => {
    setSelectionMode(true);
    setSelectedProjectIds((previous) => {
      const next = new Set(previous);
      if (next.has(projectId)) next.delete(projectId);
      else next.add(projectId);
      return next;
    });
  }, []);

  const selectAllItems = useCallback(() => {
    setSelectedTaskIds(new Set(trashedTasks.map((task) => task.id)));
    setSelectedProjectIds(new Set(trashedProjects.map((project) => project.id)));
  }, [trashedProjects, trashedTasks]);

  const handleBulkRestore = useCallback(async () => {
    if (selectionCount === 0) return;
    const taskIds = Array.from(selectedTaskIds);
    const projectIds = Array.from(selectedProjectIds);
    await runTrashBulkAction(t('trash.restore'), () => Promise.all([
      taskIds.length > 0 ? restoreTasks(taskIds) : Promise.resolve(undefined),
      ...projectIds.map((projectId) => restoreProject(projectId)),
    ]));
  }, [restoreProject, restoreTasks, runTrashBulkAction, selectedProjectIds, selectedTaskIds, selectionCount, t]);

  const handleBulkPurge = useCallback(() => {
    if (selectionCount === 0) return;
    Alert.alert(
      tFallback(t, 'trash.deleteConfirm', 'Delete permanently?'),
      tFallback(t, 'trash.deleteConfirmBody', 'This action cannot be undone.'),
      [
        { text: tFallback(t, 'common.cancel', 'Cancel'), style: 'cancel' },
        {
          text: tFallback(t, 'trash.deletePermanently', 'Delete'),
          style: 'destructive',
          onPress: async () => {
            const taskIds = Array.from(selectedTaskIds);
            const projectIds = Array.from(selectedProjectIds);
            await runTrashBulkAction(t('trash.deletePermanently'), () => Promise.all([
              taskIds.length > 0 ? purgeTasks(taskIds) : Promise.resolve(undefined),
              ...projectIds.map((projectId) => purgeProject(projectId)),
            ]));
          },
        },
      ],
    );
  }, [purgeProject, purgeTasks, runTrashBulkAction, selectedProjectIds, selectedTaskIds, selectionCount, t]);

  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!highlightTaskId) return;
    if (highlightTimerRef.current) {
      clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = setTimeout(() => {
      setHighlightTask(null);
    }, 3500);
    return () => {
      if (highlightTimerRef.current) {
        clearTimeout(highlightTimerRef.current);
      }
    };
  }, [highlightTaskId, setHighlightTask]);

  const handleRestoreTask = (taskId: string) => {
    restoreTask(taskId);
  };

  const handleRestoreProject = (projectId: string) => {
    restoreProject(projectId);
  };

  const handleDeleteTask = (taskId: string) => {
    Alert.alert(
      tFallback(t, 'trash.deleteConfirm', 'Delete Permanently?'),
      tFallback(t, 'trash.deleteConfirmBody', 'This action cannot be undone.'),
      [
        { text: tFallback(t, 'common.cancel', 'Cancel'), style: 'cancel' },
        {
          text: tFallback(t, 'trash.deletePermanently', 'Delete'),
          style: 'destructive',
          onPress: () => purgeTask(taskId),
        },
      ]
    );
  };

  const handleDeleteProject = (projectId: string) => {
    Alert.alert(
      tFallback(t, 'trash.deleteConfirm', 'Delete Permanently?'),
      tFallback(t, 'trash.deleteConfirmBody', 'This action cannot be undone.'),
      [
        { text: tFallback(t, 'common.cancel', 'Cancel'), style: 'cancel' },
        {
          text: tFallback(t, 'trash.deletePermanently', 'Delete'),
          style: 'destructive',
          onPress: () => purgeProject(projectId),
        },
      ]
    );
  };

  const handleClearAll = () => {
    // Both purgeDeleted* commands operate globally, regardless of the visible selection.
    if (areaFiltered || selectionMode || trashItems.length === 0) return;
    Alert.alert(
      tFallback(t, 'trash.clearAllConfirm', 'Clear trash?'),
      tFallback(t, 'trash.clearAllConfirmBodyWithProjects', 'This will permanently delete all trashed tasks and projects.'),
      [
        { text: tFallback(t, 'common.cancel', 'Cancel'), style: 'cancel' },
        {
          text: tFallback(t, 'trash.clearAll', 'Clear Trash'),
          style: 'destructive',
          onPress: () => {
            void purgeDeletedTasks();
            void purgeDeletedProjects();
          },
        },
      ]
    );
  };

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <View style={[styles.container, { backgroundColor: tc.bg }]}>
        {trashItems.length > 0 && (
          <View style={styles.summaryRow}>
            <View style={{ flexShrink: 1 }}>
              <Text style={[styles.summaryText, { color: tc.secondaryText }]}>
                {trashedTasks.length} {tFallback(t, 'common.tasks', 'tasks')} · {trashedProjects.length} {tFallback(t, 'projects.title', 'projects')}
              </Text>
              {!selectionMode && <Text style={[styles.summaryText, { color: tc.secondaryText }]}>{mobileLabel(t, 'mobile.history.swipeRestore')}</Text>}
            </View>
            <View style={styles.summaryActions}>
              <AppPressable unstable_pressDelay={0}
                onPress={selectionMode ? exitSelectionMode : () => setSelectionMode(true)}
                accessibilityRole="button"
                accessibilityLabel={selectionMode ? tFallback(t, 'common.done', 'Done') : tFallback(t, 'bulk.select', 'Select')}
                style={[styles.clearButton, { borderColor: tc.border, backgroundColor: tc.cardBg }]}
              >
                <Text style={[styles.clearButtonText, { color: tc.text }]}>
                  {selectionMode ? tFallback(t, 'common.done', 'Done') : tFallback(t, 'bulk.select', 'Select')}
                </Text>
              </AppPressable>
              {!selectionMode && (
                <AppPressable unstable_pressDelay={0}
                  accessibilityRole="button"
                  onPress={areaFiltered ? () => setAreaFilter({ included: [], excluded: [] }) : handleClearAll}
                  style={[styles.clearButton, { borderColor: tc.border, backgroundColor: tc.cardBg }]}
                >
                  <Text style={[styles.clearButtonText, { color: areaFiltered ? tc.tint : tc.secondaryText }]}>
                    {areaFiltered ? mobileLabel(t, 'mobile.empty.showAll') : tFallback(t, 'trash.clearAll', 'Clear Trash')}
                  </Text>
                </AppPressable>
              )}
            </View>
          </View>
        )}
        {selectionMode && (
          <View style={[styles.bulkBar, { borderColor: tc.border, backgroundColor: tc.cardBg }]}>
            <Text
              accessibilityLabel={`${selectionCount} ${t('bulk.selected')}`}
              style={[styles.bulkCount, { color: tc.secondaryText }]}
            >
              {selectionCount} {t('bulk.selected')}
            </Text>
            <View style={styles.bulkActions}>
              <AppPressable unstable_pressDelay={0}
                onPress={selectAllItems}
                disabled={trashItems.length === 0 || selectionCount === trashItems.length}
                accessibilityRole="button"
                accessibilityLabel={`${tFallback(t, 'bulk.select', 'Select')} ${tFallback(t, 'common.all', 'all')}`}
                style={[styles.bulkButton, { backgroundColor: tc.taskItemBg }]}
              >
                <Text style={[styles.bulkButtonText, { color: tc.text }]}>
                  {tFallback(t, 'bulk.select', 'Select')} {tFallback(t, 'common.all', 'all')}
                </Text>
              </AppPressable>
              <AppPressable unstable_pressDelay={0}
                onPress={() => { void handleBulkRestore(); }}
                disabled={selectionCount === 0}
                accessibilityRole="button"
                accessibilityLabel={t('trash.restore')}
                style={[styles.bulkButton, { backgroundColor: tc.taskItemBg }]}
              >
                <Text style={[styles.bulkButtonText, { color: tc.text }]}>
                  {t('trash.restore')}
                </Text>
              </AppPressable>
              <AppPressable unstable_pressDelay={0}
                onPress={handleBulkPurge}
                disabled={selectionCount === 0}
                accessibilityRole="button"
                accessibilityLabel={t('trash.deletePermanently')}
                style={[styles.bulkButton, { backgroundColor: tc.taskItemBg }]}
              >
                <Text style={[styles.bulkButtonText, { color: tc.danger }]}>
                  {t('trash.deletePermanently')}
                </Text>
              </AppPressable>
            </View>
          </View>
        )}
        <FlatList
          onScrollBeginDrag={closeOpenSwipe}
          data={trashItems}
          renderItem={({ item }) => (
            item.type === 'project'
              ? (
                <TrashProjectItem
                  project={item.project}
                  tc={tc}
                  onRestore={() => handleRestoreProject(item.project.id)}
                  onDelete={() => handleDeleteProject(item.project.id)}
                  onToggleSelect={() => toggleProjectSelection(item.project.id)}
                  selectLabel={tFallback(t, 'bulk.select', 'Select')}
                  selectionMode={selectionMode}
                  isSelected={selectedProjectIds.has(item.project.id)}
                  typeLabel={tFallback(t, 'trash.projectType', 'Project')}
                  deletedLabel={tFallback(t, 'trash.deletedAt', 'Deleted')}
                  restoreLabel={tFallback(t, 'trash.restore', 'Restore')}
                  deleteLabel={tFallback(t, 'common.delete', 'Delete')}
                />
              )
              : (
                <TrashTaskItem
                  task={item.task}
                  tc={tc}
                  onRestore={() => handleRestoreTask(item.task.id)}
                  onDelete={() => handleDeleteTask(item.task.id)}
                  onToggleSelect={() => toggleTaskSelection(item.task.id)}
                  selectLabel={tFallback(t, 'bulk.select', 'Select')}
                  selectionMode={selectionMode}
                  isSelected={selectedTaskIds.has(item.task.id)}
                  isHighlighted={item.task.id === highlightTaskId}
                  typeLabel={tFallback(t, 'trash.taskType', 'Task')}
                  deletedLabel={tFallback(t, 'trash.deletedAt', 'Deleted')}
                  restoreLabel={tFallback(t, 'trash.restore', 'Restore')}
                  deleteLabel={tFallback(t, 'common.delete', 'Delete')}
                />
              )
          )}
          keyExtractor={(item) => item.type === 'project' ? 'project-' + item.project.id : 'task-' + item.task.id}
          extraData={listExtraData}
          style={styles.taskList}
          contentContainerStyle={[
            styles.taskListContent,
            { paddingBottom: 16 + insets.bottom },
            trashItems.length === 0 && styles.emptyContent,
          ]}
          initialNumToRender={12}
          maxToRenderPerBatch={12}
          windowSize={5}
          updateCellsBatchingPeriod={50}
          removeClippedSubviews={false}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={areaHidesAll ? <FilteredEmptyState setAreaFilter={setAreaFilter} /> :
            <View style={styles.emptyState}>
              <Text style={styles.emptyIcon}>🗑️</Text>
              <Text style={[styles.emptyTitle, { color: tc.text }]}>
                {tFallback(t, 'trash.empty', 'Trash is empty')}
              </Text>
              <Text style={[styles.emptyText, { color: tc.secondaryText }]}>{tFallback(t, 'trash.emptyHintWithProjects', 'Deleted tasks and projects will appear here')}</Text>
            </View>
          }
        />
      </View>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  summaryRow: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  summaryText: {
    fontSize: 13,
    fontWeight: '500',
  },
  summaryActions: {
    flexDirection: 'row',
    gap: 8,
  },
  clearButton: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: MOE_VISUAL.pillRadius,
    borderWidth: 1,
  },
  clearButtonText: {
    fontSize: 12,
    fontWeight: '600',
  },
  bulkBar: {
    marginHorizontal: 16,
    marginTop: 10,
    borderWidth: 1,
    borderRadius: MOE_VISUAL.cardRadius,
    padding: 10,
    gap: 8,
  },
  bulkCount: {
    fontSize: 12,
    fontWeight: '600',
  },
  bulkActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  bulkButton: {
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: MOE_VISUAL.pillRadius,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  bulkButtonText: {
    fontSize: 12,
    fontWeight: '600',
  },
  selectionIndicator: {
    width: 24,
    height: 24,
    borderWidth: 1.8,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  taskList: {
    flex: 1,
  },
  taskListContent: {
    padding: 16,
  },
  emptyContent: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  taskItem: {
    flexDirection: 'row',
    borderRadius: MOE_VISUAL.cardRadius,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
  },
  taskContent: {
    flex: 1,
  },
  taskTitle: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 4,
    textDecorationLine: 'line-through',
  },
  taskDescription: {
    fontSize: 14,
    marginBottom: 4,
  },
  archivedDate: {
    fontSize: 12,
    fontStyle: 'italic',
  },
  statusIndicator: {
    width: 4,
    borderRadius: 2,
    marginLeft: 12,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
  },
  emptyIcon: {
    fontSize: 40,
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 6,
  },
  emptyText: {
    fontSize: 14,
  },
});
