import { closeOpenSwipe } from '@/moe/use-swipe-row';
import { useTabTaskStore } from '@/moe/use-tab-task-store';
import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useStartupScreenReady } from '@/hooks/use-startup-screen-ready';
import { workspaceSessionStorage as AsyncStorage } from '@/lib/workspace-session-storage';
import { View, Text, TextInput, TouchableOpacity, FlatList, Platform, useWindowDimensions } from 'react-native';
import type { GettingStartedAction } from '@/components/GettingStartedActions';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { AREA_PRESET_COLORS, Attachment, DEFAULT_PROJECT_COLOR, getProjectSectionsForView, Project, shallow, Task, type Section, type TaskSortBy, useTaskStore } from '@mindwtr/core';
import { useFocusEffect, useLocalSearchParams, usePathname, useRouter } from 'expo-router';
import { Plus } from 'lucide-react-native';

import {
  DEFAULT_PROJECT_LIST_VIEW_STATE,
  PROJECT_LIST_VIEW_STATE_STORAGE_KEY,
  type ProjectListViewState,
  compactCollapsedAreas,
  readProjectListViewState,
  serializeProjectListViewState,
} from '@/lib/view-state/project-list-view-state';
import { projectsScreenStyles as styles } from '@/components/projects-screen/projects-screen.styles';
import { persistLastRoute, setSessionRestoreOpenProject } from '@/lib/session-restore';
import {
  buildProjectQuickCaptureReturnTo,
  buildProjectStatusPalette,
  normalizeProjectTag,
  resolveAttachmentValidationMessage,
} from '@/components/projects-screen/projects-screen.utils';
import {
  applyLiveProjectUpdate,
  getLiveMutableProject,
  openProjectAreaPicker,
  openProjectTagPicker,
} from '@/components/projects-screen/project-meta-pickers';
import { ProjectAreaModals } from '@/components/projects-screen/ProjectAreaModals';
import { ProjectDetailModal } from '@/components/projects-screen/ProjectDetailModal';
import { ProjectImagePreviewModal, ProjectLinkModal, ProjectTagPickerModal } from '@/components/projects-screen/ProjectOverlayModals';
import { ProjectRow } from '@/components/projects-screen/ProjectRow';
import {
  buildProjectListRows,
  type ProjectListRow,
} from '@/components/projects-screen/project-list-model';
import { useProjectAttachments } from '@/components/projects-screen/use-project-attachments';
import { useProjectNotesEditor } from '@/components/projects-screen/use-project-notes-editor';
import { TaskEditModalHost, useTaskEditor } from '@/components/task-edit-modal-host';
import type { TaskEditTab } from '@/components/task-edit/use-task-edit-state';
import { useProjectFiltering } from '@/hooks/use-project-filtering';
import { useMobileAreaFilter } from '@/hooks/use-mobile-area-filter';
import { useQuickCapture } from '../../contexts/quick-capture-context';
import { useLanguage } from '../../contexts/language-context';
import { useToast } from '../../contexts/toast-context';
import { AppPressable } from '@/components/app-pressable';
import { useThemeColors } from '@/hooks/use-theme-colors';
import { useFilledButtonColors } from '@/hooks/use-filled-button-colors';
import { ListSectionHeader, defaultListContentStyle } from '@/components/list-layout';
import { logError, logWarn } from '../../lib/app-log';
import { AREA_FILTER_ALL, AREA_FILTER_NONE, areaFilterSelectionToValue, isAreaFilterSelectionActive, projectMatchesAreaFilterSelection } from '@mindwtr/core';
import { FilteredEmptyState } from '@/components/filtered-empty-state';
import { consumePendingCaptureTaskOpen, openContextsScreen, openProjectScreen } from '@/lib/task-meta-navigation';
import { CompactText, CompactTextInput } from '@/components/compact-text';
import { useMoeTabInset } from '@/moe/tab-insets';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import Animated, { LinearTransition } from 'react-native-reanimated';
import { MoeSectionChevron } from '@/moe/MoeSectionChevron';
import { requestMotionFrames } from '@/moe/frame-rate';
import { cubicRelease, MOE_LIST_REFLOW_MS } from '@/moe/completion-motion';
import { MOE_VISUAL } from '@/moe/visual-system';
import { MoeFolderIcon } from '@/moe/MoeFolderIcon';

type ProjectTaskSortBy = TaskSortBy;
const EMPTY_PROJECT_TASKS: Task[] = [];
function resolveTaskRouteTab(value?: string | string[]): TaskEditTab {
  const routeValue = Array.isArray(value) ? value[0] : value;
  return routeValue === 'task' ? 'task' : 'view';
}

export default function ProjectsScreen() {
  const { height: windowHeight } = useWindowDimensions();
  const moeTabInset = useMoeTabInset();
  const reducedMotion = useReducedMotion();
  const listLayout = useMemo(() => reducedMotion ? undefined :
    LinearTransition.duration(MOE_LIST_REFLOW_MS).easing(cubicRelease), [reducedMotion]);
  const onStartupLayout = useStartupScreenReady('projects');
  const {
    projects,
    allProjects,
    tasks,
    allTasks,
    tasksById,
    sections,
    allSections,
    addProject,
    updateProject,
    deleteProject,
    restoreProject,
    duplicateProject,
    toggleProjectFocus,
    addArea,
    updateArea,
    deleteArea,
    reorderAreas,
    setHighlightTask,
    getDerivedState,
  } = useTabTaskStore((state) => ({
    projects: state.projects,
    allProjects: state._allProjects,
    tasks: state.tasks,
    allTasks: state._allTasks,
    tasksById: state._tasksById,
    sections: state.sections,
    allSections: state._allSections,
    addProject: state.addProject,
    updateProject: state.updateProject,
    deleteProject: state.deleteProject,
    restoreProject: state.restoreProject,
    duplicateProject: state.duplicateProject,
    toggleProjectFocus: state.toggleProjectFocus,
    addArea: state.addArea,
    updateArea: state.updateArea,
    deleteArea: state.deleteArea,
    reorderAreas: state.reorderAreas,
    setHighlightTask: state.setHighlightTask,
    getDerivedState: state.getDerivedState,
  }), shallow);
  // Inactive screens still receive store notifications. Subscribe to the input
  // snapshots above, and only materialize the cached summaries when rendering.
  const { projectTaskSummaryById } = getDerivedState();
  const { t, language } = useLanguage();
  const { showToast } = useToast();
  const { openQuickCapture } = useQuickCapture();
  const tc = useThemeColors();
  const filledButton = useFilledButtonColors();
  const focusedProjectCount = useMemo(
    () => projects.reduce(
      (count, project) => count + (!project.deletedAt && project.isFocused ? 1 : 0),
      0,
    ),
    [projects],
  );
  const router = useRouter();
  const statusPalette = useMemo(() => buildProjectStatusPalette(tc), [tc]);
  const [newProjectTitle, setNewProjectTitle] = useState('');
  const [newProjectAreaId, setNewProjectAreaId] = useState('');
  const [creatingProject, setCreatingProject] = useState(false);
  const projectCreatePending = useRef(false);
  const newProjectInputRef = useRef<TextInput>(null);
  const projectListRef = useRef<FlatList<ProjectListRow>>(null);
  const projectListOffsetRef = useRef(0);
  const restoreListFrameRef = useRef<number | null>(null);
  const screenMountedRef = useRef(true);
  const [selectedProject, setSelectedProjectState] = useState<Project | null>(null);
  const selectedProjectIdRef = useRef<string | null>(null);
  const projectPickerSessionRef = useRef(0);
  const syncSelectedProject = useCallback((project: Project | null) => {
    const nextProjectId = project?.id ?? null;
    if (selectedProjectIdRef.current !== nextProjectId) {
      selectedProjectIdRef.current = nextProjectId;
      projectPickerSessionRef.current += 1;
    }
  }, []);
  const setSelectedProject = useCallback<React.Dispatch<React.SetStateAction<Project | null>>>((nextProject) => {
    if (typeof nextProject === 'function') {
      setSelectedProjectState((currentProject) => {
        const project = nextProject(currentProject);
        syncSelectedProject(project);
        return project;
      });
      return;
    }
    syncSelectedProject(nextProject);
    setSelectedProjectState(nextProject);
    // Refs above are intentionally updated synchronously so a delayed picker
    // completion cannot win the gap before React renders the new project.
  }, [syncSelectedProject]);
  const [projectTaskSortBy, setProjectTaskSortBy] = useState<ProjectTaskSortBy>('default');
  const { editorRef, openTaskEditor } = useTaskEditor();
  const [showAreaPicker, setShowAreaPicker] = useState(false);
  const [showAreaManager, setShowAreaManager] = useState(false);
  const [standaloneAreaManager, setStandaloneAreaManager] = useState(false);
  const [newAreaName, setNewAreaName] = useState('');
  const [newAreaColor, setNewAreaColor] = useState('#3b82f6');
  const [expandedAreaColorId, setExpandedAreaColorId] = useState<string | null>(null);
  const { projectId, taskId, openToken, taskTab } = useLocalSearchParams<{ projectId?: string; taskId?: string; openToken?: string; taskTab?: string }>();
  const lastOpenedTaskKeyRef = useRef<string | null>(null);
  const handledRouteProjectKeyRef = useRef<string | null>(null);
  const pathname = usePathname();

  // The open project lives in component state, not the route — mirror it into
  // the session snapshot so an interrupted session reopens the project, not
  // just the projects list (#842). Re-persist immediately: an OS kill can
  // arrive without another navigation or background event.
  useEffect(() => {
    setSessionRestoreOpenProject(selectedProject?.id ?? null);
    void persistLastRoute(pathname);
  }, [pathname, selectedProject?.id]);
  useEffect(() => () => {
    setSessionRestoreOpenProject(null);
  }, []);
  const ALL_TAGS = '__all__';
  const NO_TAGS = '__none__';
  const ALL_AREAS = AREA_FILTER_ALL;
  const NO_AREA = AREA_FILTER_NONE;
  const [selectedTagFilter, setSelectedTagFilter] = useState(ALL_TAGS);
  const [showTagPicker, setShowTagPicker] = useState(false);
  const [collapsedAreas, setCollapsedAreas] = useState<Record<string, boolean>>({});
  const [projectListViewStateHydrated, setProjectListViewStateHydrated] = useState(false);
  const [showDeferredProjects, setShowDeferredProjects] = useState(false);
  const [showArchivedProjects, setShowArchivedProjects] = useState(false);
  const projectListViewStateRef = useRef<ProjectListViewState>(DEFAULT_PROJECT_LIST_VIEW_STATE);
  const projectListViewStateTouchedRef = useRef(false);
  const {
    areaById,
    resolvedAreaFilter: selectedAreaFilter,
    setAreaFilter,
    sortedAreas,
  } = useMobileAreaFilter();

  const selectedAreaFilterValue = areaFilterSelectionToValue(selectedAreaFilter);

  useEffect(() => {
    screenMountedRef.current = true;
    return () => {
      screenMountedRef.current = false;
      if (restoreListFrameRef.current !== null) cancelAnimationFrame(restoreListFrameRef.current);
    };
  }, []);

  useEffect(() => {
    setNewProjectAreaId(
      selectedAreaFilterValue !== ALL_AREAS && selectedAreaFilterValue !== NO_AREA ? selectedAreaFilterValue : ''
    );
  }, [selectedAreaFilterValue, ALL_AREAS, NO_AREA]);

  const logProjectError = useCallback((message: string, error?: unknown) => {
    if (!error) return;
    void logError(error, { scope: 'project', extra: { message } });
  }, []);
  const applyProjectListViewState = useCallback((nextState: ProjectListViewState) => {
    const compactState = {
      ...nextState,
      collapsedAreas: compactCollapsedAreas(nextState.collapsedAreas),
    };
    projectListViewStateRef.current = compactState;
    setCollapsedAreas(compactState.collapsedAreas);
    setShowArchivedProjects(compactState.showArchivedProjects);
    setShowDeferredProjects(compactState.showDeferredProjects);
  }, []);
  const persistProjectListViewState = useCallback((nextState: ProjectListViewState) => {
    const compactState = {
      ...nextState,
      collapsedAreas: compactCollapsedAreas(nextState.collapsedAreas),
    };
    projectListViewStateRef.current = compactState;
    AsyncStorage.setItem(PROJECT_LIST_VIEW_STATE_STORAGE_KEY, serializeProjectListViewState(compactState))
      .catch(() => undefined);
  }, []);
  const resolveText = useCallback((key: string, fallback: string) => {
    const value = t(key);
    return value && value !== key ? value : fallback;
  }, [t]);
  const [showTagFilter, setShowTagFilter] = useState(false);
  const [tagDraft, setTagDraft] = useState('');
  const pickerCardMaxHeight = Math.min(windowHeight * 0.8, 560);
  const areaListMaxHeight = Math.min(windowHeight * 0.4, 280);
  const overlayModalPresentation = 'overFullScreen' as const;

  const colors = AREA_PRESET_COLORS;
  const {
    areaUsage,
    focusedCount,
    groupedActiveProjects,
    groupedDeferredProjects,
    groupedArchivedProjects,
    projectTagOptions,
    tagFilterOptions,
  } = useProjectFiltering({
    projects,
    tasks,
    sortedAreas,
    selectedTagFilter,
    selectedAreaFilter,
    allTagsValue: ALL_TAGS,
    noTagsValue: NO_TAGS,
    focusedProjectCount,
  });
  const notesEditor = useProjectNotesEditor({
    selectedProject,
    setSelectedProject,
    updateProject,
    language,
  });
  const { commitSelectedProjectNotes, resetProjectNotesUi } = notesEditor;

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(PROJECT_LIST_VIEW_STATE_STORAGE_KEY)
      .then((raw) => {
        if (!active) return;
        if (!projectListViewStateTouchedRef.current) {
          const persisted = readProjectListViewState(raw);
          if (persisted) {
            applyProjectListViewState(persisted);
          }
        }
        setProjectListViewStateHydrated(true);
      })
      .catch(() => {
        if (active) {
          setProjectListViewStateHydrated(true);
        }
      });
    return () => {
      active = false;
    };
  }, [applyProjectListViewState]);
  const attachments = useProjectAttachments({
    selectedProject,
    setSelectedProject,
    updateProject,
    t,
    logProjectError,
  });
  const {
    linkModalVisible,
    setLinkModalVisible,
    imagePreviewAttachment,
    setImagePreviewAttachment,
    linkInput,
    setLinkInput,
    confirmAddProjectLink,
    resetProjectAttachmentUi,
  } = attachments;

  const projectListRows = useMemo(() => {
    if (!projectListViewStateHydrated) return [];
    return buildProjectListRows({
      areaById,
      orderedAreas: sortedAreas,
      projects: allProjects ?? projects,
      areaFilter: selectedAreaFilter,
      hasTagFilter: selectedTagFilter !== ALL_TAGS,
      collapsedAreas,
      groupedActiveProjects,
      groupedArchivedProjects,
      groupedDeferredProjects,
      showArchivedProjects,
      showDeferredProjects,
      t,
    });
  }, [
    areaById,
    allProjects,
    projects,
    sortedAreas,
    selectedAreaFilter,
    selectedTagFilter,
    collapsedAreas,
    groupedActiveProjects,
    groupedArchivedProjects,
    groupedDeferredProjects,
    projectListViewStateHydrated,
    showArchivedProjects,
    showDeferredProjects,
    t,
  ]);
  const projectListEmptyLabel = projectListViewStateHydrated
    ? t('projects.empty')
    : resolveText('common.loading', 'Loading...');
  // A selected empty folder still has a header and a create row. A FlatList
  // empty component alone would never appear in that case.
  const noGroups = !groupedActiveProjects.length && !groupedDeferredProjects.length && !groupedArchivedProjects.length;
  const tagFiltered = selectedTagFilter !== ALL_TAGS;
  const showReset = projectListViewStateHydrated && noGroups && (tagFiltered || isAreaFilterSelectionActive(selectedAreaFilter))
    && projects.some(project => !project.deletedAt);
  const areaHidesAll = showReset && !projects.some(project => !project.deletedAt
    && projectMatchesAreaFilterSelection(project, selectedAreaFilter, areaById));

  // Memos key off the id so a project object refresh with the same id reuses results.
  const selectedProjectIdForLists = selectedProject?.id ?? null;
  const selectedProjectTasks = useMemo(() => {
    if (!selectedProjectIdForLists || !allTasks) return EMPTY_PROJECT_TASKS;
    return allTasks.filter(
      (task) => task.projectId === selectedProjectIdForLists && !task.deletedAt
    );
  }, [allTasks, selectedProjectIdForLists]);
  const selectedProjectSections = useMemo<Section[]>(
    () => getProjectSectionsForView(selectedProject, sections, allSections),
    [allSections, sections, selectedProject],
  );
  const liveSelectedProject = selectedProject
    ? allProjects?.find((project) => project.id === selectedProject.id)
    : null;
  const selectedProjectIsArchived = selectedProject?.status === 'archived'
    || liveSelectedProject?.status === 'archived';

  useEffect(() => {
    if (!selectedProjectIsArchived) return;
    setShowAreaPicker(false);
    setShowAreaManager(false);
    setShowTagPicker(false);
  }, [selectedProjectIsArchived]);

  const openProject = useCallback((project: Project) => {
    setStandaloneAreaManager(false);
    setSelectedProject(project);
    setProjectTaskSortBy(project.taskSortBy ?? 'default');
    resetProjectNotesUi();
    resetProjectAttachmentUi();
  }, [resetProjectAttachmentUi, resetProjectNotesUi, setSelectedProject]);

  // Keep the open project's sort in step with the store, so a sort chosen on
  // another device (arriving via sync) reorders the already-open detail view.
  // Local writes set the same value first, making this a no-op for them.
  const liveSelectedProjectTaskSortBy = selectedProject
    ? (projects.find((p) => p.id === selectedProject.id)?.taskSortBy ?? 'default')
    : null;
  useEffect(() => {
    if (liveSelectedProjectTaskSortBy === null) return;
    setProjectTaskSortBy(liveSelectedProjectTaskSortBy);
  }, [liveSelectedProjectTaskSortBy]);

  // Persist the chosen sort on the project so it survives reopening the project
  // and syncs across devices; core normalizes 'default' to an absent field.
  const handleProjectTaskSortByChange = useCallback((next: ProjectTaskSortBy) => {
    if (selectedProject?.status === 'archived') return;
    if (projects.find((project) => project.id === selectedProject?.id)?.status === 'archived') return;
    setProjectTaskSortBy(next);
    if (selectedProject) {
      updateProject(selectedProject.id, { taskSortBy: next });
    }
  }, [projects, selectedProject, updateProject]);

  const reopenProjectIdAfterCaptureRef = useRef<string | null>(null);
  const pendingGettingStartedAction = useRef<GettingStartedAction | null>(null);

  useEffect(() => {
    if (!projectId || typeof projectId !== 'string') return;
    // Handle each open request once per screen instance — re-running on
    // unrelated store updates would reset the open project's sort and pickers,
    // and would reopen a project the user just closed. A fresh openToken marks
    // a new explicit request, so tapping the same project again still opens it.
    const openKey = `${projectId}:${typeof openToken === 'string' ? openToken : ''}`;
    if (handledRouteProjectKeyRef.current === openKey) return;
    const project = projects.find((item) => item.id === projectId && !item.deletedAt);
    if (project) {
      handledRouteProjectKeyRef.current = openKey;
      // Tokenless re-visits (capture returnTo, session restore) must not reset
      // the detail state of a project that is already open.
      if (selectedProject?.id !== project.id) {
        openProject(project);
      }
    }
  }, [projectId, openToken, projects, openProject, selectedProject?.id]);

  useEffect(() => {
    if (!taskId || typeof taskId !== 'string') return;
    if (!selectedProject || selectedProject.id !== projectId) return;
    const nextTaskTab = resolveTaskRouteTab(taskTab);
    const openKey = `${taskId}:${typeof openToken === 'string' ? openToken : ''}:${nextTaskTab}`;
    if (lastOpenedTaskKeyRef.current === openKey) return;
    const task = tasksById.get(taskId);
    if (!task || task.deletedAt || task.projectId !== selectedProject.id) return;
    lastOpenedTaskKeyRef.current = openKey;
    setHighlightTask(task.id);
    openTaskEditor(task, undefined, nextTaskTab);
  }, [tasksById, openTaskEditor, openToken, taskId, projectId, selectedProject, taskTab, setHighlightTask]);

  const sortAreasByName = () => {
    const reordered = [...sortedAreas]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((area) => area.id);
    reorderAreas(reordered);
  };

  const sortAreasByColor = () => {
    const reordered = [...sortedAreas]
      .sort((a, b) => {
        const colorA = (a.color || '').toLowerCase();
        const colorB = (b.color || '').toLowerCase();
        if (colorA && colorB && colorA !== colorB) return colorA.localeCompare(colorB);
        if (colorA && !colorB) return -1;
        if (!colorA && colorB) return 1;
        return a.name.localeCompare(b.name);
      })
      .map((area) => area.id);
    reorderAreas(reordered);
  };

  const toggleProjectTag = (tag: string, isSelectionCurrent?: () => boolean) => {
    if (!selectedProject) return;
    const projectId = selectedProject.id;
    const sessionRevision = projectPickerSessionRef.current;
    const normalized = normalizeProjectTag(tag);
    if (!normalized) return;
    applyLiveProjectUpdate({
      projectId,
      updates: (project) => {
        const current = project.tagIds || [];
        const exists = current.includes(normalized);
        return { tagIds: exists ? current.filter((value) => value !== normalized) : [...current, normalized] };
      },
      updateProject,
      setSelectedProject,
      isSelectionCurrent: isSelectionCurrent ?? (() => (
        selectedProjectIdRef.current === projectId
        && projectPickerSessionRef.current === sessionRevision
      )),
      onBlocked: () => setShowTagPicker(false),
    });
  };

  const handleDeleteProject = useCallback((projectIdToDelete: string) => {
    void Promise.resolve(deleteProject(projectIdToDelete))
      .then(() => {
        if (selectedProjectIdRef.current === projectIdToDelete) {
          setSelectedProject(null);
        }
        showToast({
          title: resolveText('common.notice', 'Notice'),
          message: resolveText('projects.deleted', 'Project moved to Trash'),
          tone: 'info',
          actionLabel: resolveText('common.undo', 'Undo'),
          onAction: () => {
            void Promise.resolve(restoreProject(projectIdToDelete))
              .catch((error) => {
                logProjectError('Failed to restore project', error);
                showToast({
                  title: resolveText('common.notice', 'Notice'),
                  message: resolveText('projects.restoreFailed', 'Failed to restore project'),
                  tone: 'error',
                });
              });
          },
          durationMs: 5200,
        });
      })
      .catch((error) => {
        logProjectError('Failed to delete project', error);
        showToast({
          title: resolveText('common.notice', 'Notice'),
          message: resolveText('projects.deleteFailed', 'Failed to delete project'),
          tone: 'error',
        });
      });
  }, [
    deleteProject,
    logProjectError,
    resolveText,
    restoreProject,
    setSelectedProject,
    showToast,
  ]);

  const handleDuplicateProject = useCallback((projectIdToDuplicate: string) => {
    void Promise.resolve(duplicateProject(projectIdToDuplicate))
      .then((createdProject) => {
        if (!createdProject) {
          showToast({
            title: resolveText('common.notice', 'Notice'),
            message: resolveText('projects.duplicateFailed', 'Failed to duplicate project'),
            tone: 'error',
          });
          return;
        }
        setSelectedProject(createdProject);
        showToast({
          title: resolveText('common.done', 'Done'),
          message: resolveText('projects.duplicated', 'Project duplicated'),
          tone: 'success',
        });
      })
      .catch((error) => {
        logProjectError('Failed to duplicate project', error);
        showToast({
          title: resolveText('common.notice', 'Notice'),
          message: resolveText('projects.duplicateFailed', 'Failed to duplicate project'),
          tone: 'error',
        });
      });
  }, [duplicateProject, logProjectError, resolveText, setSelectedProject, showToast]);

  const renderProjectItem = (project: Project) => {
    return (
      <ProjectRow
        project={project}
        taskSummary={projectTaskSummaryById.get(project.id)}
        tc={tc}
        focusedCount={focusedCount}
        statusPalette={statusPalette}
        t={t}
        onDeleteProject={handleDeleteProject}
        onDuplicateProject={handleDuplicateProject}
        onOpenProject={openProject}
        onToggleProjectFocus={toggleProjectFocus}
      />
    );
  };

  const toggleAreaCollapse = useCallback((areaId: string) => {
    if (!reducedMotion) requestMotionFrames(320);
    projectListViewStateTouchedRef.current = true;
    const current = projectListViewStateRef.current;
    const collapsedAreas = { ...current.collapsedAreas };
    if (collapsedAreas[areaId]) {
      delete collapsedAreas[areaId];
    } else {
      collapsedAreas[areaId] = true;
    }
    const nextState = {
      ...current,
      collapsedAreas,
    };
    setCollapsedAreas(compactCollapsedAreas(collapsedAreas));
    persistProjectListViewState(nextState);
  }, [persistProjectListViewState, reducedMotion]);

  const toggleProjectSection = useCallback((sectionKind: Extract<ProjectListRow, { type: 'section-toggle' }>['sectionKind']) => {
    if (!reducedMotion) requestMotionFrames(320);
    projectListViewStateTouchedRef.current = true;
    const current = projectListViewStateRef.current;
    if (sectionKind === 'deferred') {
      const nextState = {
        ...current,
        showDeferredProjects: !current.showDeferredProjects,
      };
      setShowDeferredProjects(nextState.showDeferredProjects);
      persistProjectListViewState(nextState);
      return;
    }
    const nextState = {
      ...current,
      showArchivedProjects: !current.showArchivedProjects,
    };
    setShowArchivedProjects(nextState.showArchivedProjects);
    persistProjectListViewState(nextState);
  }, [persistProjectListViewState, reducedMotion]);

  const renderProjectListRow = ({ item, index }: { item: ProjectListRow; index: number }) => {
    if (item.type === 'section-label') {
      return <ListSectionHeader title={item.title} tc={tc} />;
    }

    if (item.type === 'section-toggle') {
      const showTopBorder = index > 0;
      return (
        <AppPressable
          accessibilityRole="button"
          accessibilityState={{ expanded: item.expanded }}
          onPress={() => {
            toggleProjectSection(item.sectionKind);
          }}
          style={[
            styles.collapsibleSectionToggle,
            showTopBorder && { borderTopWidth: 1, borderTopColor: tc.border },
          ]}
        >
          <Text style={[styles.collapsibleSectionToggleText, { color: tc.secondaryText }]}>
            {item.title}
          </Text>
          <MoeSectionChevron collapsed={!item.expanded} color={tc.secondaryText} reduced={reducedMotion} />
        </AppPressable>
      );
    }

    if (item.type === 'area-header') {
      return (
        <AppPressable
          onPress={() => toggleAreaCollapse(item.areaId)}
          accessibilityRole="button"
          accessibilityLabel={item.title}
          accessibilityState={{ expanded: !item.collapsed }}
          style={[styles.folderHeader, { backgroundColor: tc.filterBg }]}
        >
          <View style={styles.collapsibleAreaHeaderContent}>
            {item.color ? (
              <View
                style={[
                  styles.collapsibleAreaDot,
                  { backgroundColor: item.color, borderColor: tc.border },
                ]}
              />
            ) : null}
            <MoeFolderIcon icon={item.icon} color={item.color || tc.secondaryText} />
            <Text style={[styles.collapsibleAreaHeaderText, { color: tc.text }]} numberOfLines={2}>
              {item.title}
            </Text>
          </View>
          <MoeSectionChevron collapsed={!!item.collapsed} color={tc.secondaryText} reduced={reducedMotion} />
          {item.sectionKind === 'active' ? (
            <AppPressable
              onPress={(event) => {
                event.stopPropagation();
                beginProjectInArea(item.areaId);
              }}
              disabled={creatingProject}
              accessibilityRole="button"
              accessibilityLabel={`${t('projects.add')}: ${item.title}`}
              style={styles.folderAddButton}
            >
              <Plus size={20} color={tc.tint} />
            </AppPressable>
          ) : null}
        </AppPressable>
      );
    }

    if (item.type === 'empty-area') {
      return (
        <View style={[styles.emptyFolderCard, { borderColor: tc.border }]}>
          <Text style={[styles.helperText, { color: tc.secondaryText }]}>{t('projects.empty')}</Text>
          <AppPressable onPress={() => beginProjectInArea(item.areaId)} disabled={creatingProject}
            accessibilityRole="button" style={styles.emptyCreateButton}>
            <Plus size={18} color={tc.tint} />
            <Text style={{ color: tc.tint, fontWeight: '600' }}>{t('projects.add')} {t('taskEdit.projectLabel')}</Text>
          </AppPressable>
        </View>
      );
    }

    return renderProjectItem(item.project);
  };

  const selectedProjectAreaName = selectedProject?.areaId && areaById.has(selectedProject.areaId)
    ? areaById.get(selectedProject.areaId)?.name || t('projects.noArea')
    : t('projects.noArea');

  const beginProjectInArea = (areaId?: string) => {
    if (projectCreatePending.current) return;
    setNewProjectAreaId(areaId && areaById.has(areaId) ? areaId : '');
    newProjectInputRef.current?.focus();
  };

  const openFolderManager = () => {
    setStandaloneAreaManager(true);
    setNewAreaName('');
    setExpandedAreaColorId(null);
    setShowAreaManager(true);
  };

  const handleAddProject = async () => {
    const title = newProjectTitle.trim();
    if (!title || projectCreatePending.current) return;
    projectCreatePending.current = true;
    setCreatingProject(true);
    const reportFailure = () => showToast({
      title: resolveText('common.notice', 'Notice'),
      message: resolveText('projects.createFailed', 'Failed to create list'),
      tone: 'error',
    });
    try {
      const resolvedAreaId =
        newProjectAreaId && areaById.has(newProjectAreaId) ? newProjectAreaId : undefined;
      const areaColor = resolvedAreaId ? areaById.get(resolvedAreaId)?.color : undefined;
      const created = await addProject(title, areaColor || DEFAULT_PROJECT_COLOR, {
        areaId: resolvedAreaId,
      });
      if (!screenMountedRef.current) return;
      if (!created) { reportFailure(); return; }
      setNewProjectTitle(current => current === newProjectTitle ? '' : current);
      setNewProjectAreaId(current => current !== newProjectAreaId ? current : (
        selectedAreaFilterValue !== ALL_AREAS && selectedAreaFilterValue !== NO_AREA ? selectedAreaFilterValue : ''
      ));
    } catch (error) {
      logProjectError('Failed to create project', error);
      if (screenMountedRef.current) reportFailure();
    } finally {
      projectCreatePending.current = false;
      if (screenMountedRef.current) setCreatingProject(false);
    }
  };

  const persistSelectedProjectEdits = (project: Project | null) => {
    if (!project || project.status === 'archived') return;
    const original = projects.find((p) => p.id === project.id);
    if (!original || original.status === 'archived') return;

    const nextTitle = project.title.trim();
    const nextArea = project.areaId || undefined;
    const prevArea = original.areaId || undefined;

    const updates: Partial<Project> = {};
    if (nextTitle && nextTitle !== original.title) updates.title = nextTitle;
    if (nextArea !== prevArea) updates.areaId = nextArea;
    if ((project.tagIds || []).join('|') !== (original.tagIds || []).join('|')) {
      updates.tagIds = project.tagIds || [];
    }

    if (Object.keys(updates).length > 0) {
      updateProject(project.id, updates);
    }
  };

  // Quick add is a pushed route, but the project detail is a native modal
  // (pageSheet on iOS) whose visibility is derived from selectedProject.
  // Moving the route while that stays set desyncs the two: coming back, the
  // state still says "open" so the sheet never re-presents, and tapping the
  // same project sets identical state — no transition, so the row reads as
  // dead until the screen is remounted (#938). Dismiss on the way out and
  // restore on the way back, so re-opening is always a real false -> true
  // transition. Edits are committed first, exactly as closing by hand does.
  const openProjectQuickAdd = useCallback((projectToAddTo: Project) => {
    commitSelectedProjectNotes();
    persistSelectedProjectEdits(selectedProject);
    reopenProjectIdAfterCaptureRef.current = projectToAddTo.id;
    setSelectedProject(null);
    openQuickCapture({
      initialProps: {
        projectId: projectToAddTo.id,
        status: 'next',
      },
      returnTo: buildProjectQuickCaptureReturnTo(projectToAddTo.id),
    });
    // commitSelectedProjectNotes/persistSelectedProjectEdits are re-created every
    // render; listing them would rebuild this callback on every keystroke.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openQuickCapture, selectedProject, projects, updateProject]);

  // Read through refs so this callback's identity never changes: useFocusEffect
  // re-runs whenever the callback it is given changes, and openProject is
  // rebuilt every render, which would re-open the project on every render and
  // undo the dismissal above.
  const openProjectRef = useRef(openProject);
  openProjectRef.current = openProject;
  const projectsRef = useRef(projects);
  projectsRef.current = projects;
  const tasksByIdRef = useRef(tasksById);
  tasksByIdRef.current = tasksById;
  const routeProjectIdRef = useRef(typeof projectId === 'string' ? projectId : undefined);
  routeProjectIdRef.current = typeof projectId === 'string' ? projectId : undefined;

  useFocusEffect(
    useCallback(() => {
      const pendingId = reopenProjectIdAfterCaptureRef.current;
      if (pendingId) {
        reopenProjectIdAfterCaptureRef.current = null;
        const project = projectsRef.current.find((item) => item.id === pendingId && !item.deletedAt);
        if (project) openProjectRef.current(project);
      }
      // Save & edit from this project's capture: open the editor on THIS
      // screen instance. The capture route cannot navigate here — any
      // navigation to a screen that is already on top stacks a duplicate of
      // it, so leaving the project would take an extra back tap (#1029).
      const pendingTask = consumePendingCaptureTaskOpen(pendingId ?? routeProjectIdRef.current);
      if (!pendingTask) return;
      const task = tasksByIdRef.current.get(pendingTask.taskId);
      if (!task || task.deletedAt) return;
      setHighlightTask(task.id);
      openTaskEditor(task, undefined, pendingTask.taskTab);
    }, [openTaskEditor, setHighlightTask])
  );

  const closeProjectDetail = (navigateBack = true) => {
    commitSelectedProjectNotes();
    persistSelectedProjectEdits(selectedProject);
    setSelectedProject(null);
    resetProjectNotesUi();
    resetProjectAttachmentUi();
    setShowAreaPicker(false);
    setShowTagPicker(false);
    if (restoreListFrameRef.current !== null) cancelAnimationFrame(restoreListFrameRef.current);
    const offset = projectListOffsetRef.current;
    restoreListFrameRef.current = requestAnimationFrame(() => {
      restoreListFrameRef.current = null;
      projectListRef.current?.scrollToOffset({ offset, animated: false });
    });
    if (navigateBack && projectId && router.canGoBack()) {
      router.back();
    }
  };

  const finishGettingStartedAction = () => {
    const action = pendingGettingStartedAction.current;
    pendingGettingStartedAction.current = null;
    if (action === 'capture') {
      openQuickCapture({ initialProps: { status: 'inbox' } });
    } else if (action === 'inbox') {
      router.navigate('/(drawer)/(tabs)/inbox');
    } else if (action === 'focus') {
      router.navigate('/(drawer)/(tabs)/focus');
    }
  };

  const openGettingStartedAction = (action: GettingStartedAction) => {
    pendingGettingStartedAction.current = action;
    closeProjectDetail(false);
    // UIKit must finish dismissing the project sheet before presenting capture.
    // Android does not expose Modal.onDismiss, so it follows the normal route path.
    if (Platform.OS !== 'ios') finishGettingStartedAction();
  };

  const openAreaPicker = () => {
    if (!selectedProject || !getLiveMutableProject(selectedProject.id)) return;
    const projectId = selectedProject.id;
    const sessionRevision = projectPickerSessionRef.current + 1;
    projectPickerSessionRef.current = sessionRevision;
    const isSelectionCurrent = () => (
      selectedProjectIdRef.current === projectId
      && projectPickerSessionRef.current === sessionRevision
    );
    openProjectAreaPicker({
      addArea,
      areaUsage,
      colors,
      deleteArea,
      isSelectionCurrent,
      logProjectError,
      selectedProject,
      setSelectedProject,
      setShowAreaPicker,
      showToast,
      sortAreasByColor,
      sortAreasByName,
      sortedAreas,
      t,
      updateArea,
      updateProject,
    });
  };

  const openTagPicker = () => {
    if (!selectedProject || !getLiveMutableProject(selectedProject.id)) return;
    const projectId = selectedProject.id;
    const sessionRevision = projectPickerSessionRef.current + 1;
    projectPickerSessionRef.current = sessionRevision;
    const isSelectionCurrent = () => (
      selectedProjectIdRef.current === projectId
      && projectPickerSessionRef.current === sessionRevision
    );
    openProjectTagPicker({
      isSelectionCurrent,
      projectTagOptions,
      selectedProject,
      setSelectedProject,
      setShowTagPicker,
      setTagDraft,
      t,
      toggleProjectTag: (tag) => toggleProjectTag(tag, isSelectionCurrent),
      updateProject,
      showToast,
    });
  };

  const updateAttachmentStatus = (
    attachments: Attachment[],
    id: string,
    status: Attachment['localStatus']
  ): Attachment[] =>
    attachments.map((item): Attachment =>
      item.id === id ? { ...item, localStatus: status } : item
    );

  const isImageAttachment = useCallback((attachment: Attachment) => {
    const mime = attachment.mimeType?.toLowerCase();
    if (mime?.startsWith('image/')) return true;
    return /\.(png|jpg|jpeg|gif|webp|heic|heif)$/i.test(attachment.uri);
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <View onLayout={onStartupLayout} style={[styles.container, { backgroundColor: tc.bg }]}>
      <View style={[styles.inputContainer, { borderBottomColor: tc.border }]}>
        <View style={styles.organizationHeader}>
          <Text accessibilityRole="header" style={[styles.organizationTitle, { color: tc.text }]}>{t('projects.title')}</Text>
          <TouchableOpacity delayPressIn={0} onPress={openFolderManager} accessibilityRole="button"
            accessibilityLabel={t('projects.manageAreas')} style={[styles.folderManagerButton, { borderColor: tc.border }]}>
            <Text style={{ color: tc.tint, fontWeight: '600' }}>{t('projects.manageAreas')}</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.addProjectRow}>
          <CompactTextInput
            ref={newProjectInputRef}
            style={[styles.input, styles.addProjectInput, { borderColor: tc.border, backgroundColor: tc.inputBg, color: tc.text }]}
            placeholder={t('projects.addPlaceholder')}
            placeholderTextColor={tc.secondaryText}
            value={newProjectTitle}
            editable={!creatingProject}
            accessibilityState={{ busy: creatingProject, disabled: creatingProject }}
            onChangeText={setNewProjectTitle}
            onSubmitEditing={handleAddProject}
            returnKeyType="done"
            accessibilityLabel={t('projects.addPlaceholder')}
          />
          <AppPressable
            accessibilityRole="button"
            accessibilityLabel={t('projects.add')}
            accessibilityState={{ busy: creatingProject, disabled: creatingProject || !newProjectTitle.trim() }}
            onPress={handleAddProject}
            style={[
              styles.addIconButton,
              { backgroundColor: filledButton.backgroundColor },
              !newProjectTitle.trim() && styles.addButtonDisabled,
            ]}
            disabled={creatingProject || !newProjectTitle.trim()}
          >
            <Plus size={22} color={filledButton.textColor ?? tc.onTint} strokeWidth={2.4} />
          </AppPressable>
        </View>
        {newProjectTitle.trim().length > 0 && sortedAreas.length > 0 && (
          <View style={styles.tagFilterChips}>
            <TouchableOpacity delayPressIn={0}
              style={[
                styles.tagFilterChip,
                newProjectAreaId === ''
                  ? { borderColor: tc.tint, backgroundColor: tc.tint }
                  : { borderColor: tc.border, backgroundColor: tc.cardBg },
              ]}
              onPress={() => setNewProjectAreaId('')}
              disabled={creatingProject}
              accessibilityRole="button"
              accessibilityLabel={t('projects.noArea')}
              accessibilityState={{ selected: newProjectAreaId === '' }}
            >
              <Text
                style={[
                  styles.tagFilterText,
                  { color: newProjectAreaId === '' ? tc.onTint : tc.text },
                ]}
              >
                {t('projects.noArea')}
              </Text>
            </TouchableOpacity>
            {sortedAreas.map((area) => (
              <TouchableOpacity delayPressIn={0}
                key={area.id}
                style={[
                  styles.tagFilterChip,
                  newProjectAreaId === area.id
                    ? { borderColor: tc.tint, backgroundColor: tc.tint }
                    : { borderColor: tc.border, backgroundColor: tc.cardBg },
                ]}
                onPress={() => setNewProjectAreaId(area.id)}
                disabled={creatingProject}
                accessibilityRole="button"
                accessibilityLabel={area.name}
                accessibilityState={{ selected: newProjectAreaId === area.id }}
              >
                <Text
                  style={[
                    styles.tagFilterText,
                    { color: newProjectAreaId === area.id ? tc.onTint : tc.text },
                  ]}
                >
                  {area.name}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
        <View style={styles.filterSection}>
          <TouchableOpacity delayPressIn={0}
            style={styles.filterHeader}
            onPress={() => setShowTagFilter((prev) => !prev)}
            accessibilityRole="button"
            accessibilityLabel={`${t('projects.tagFilter')}: ${showTagFilter ? t('filters.hide') : t('filters.show')}`}
            accessibilityState={{ expanded: showTagFilter }}
          >
            <CompactText
              style={[styles.tagFilterLabel, { color: tc.text }]}
              numberOfLines={1}
            >
              {t('projects.tagFilter')}
            </CompactText>
            <CompactText
              style={[styles.filterToggleText, { color: tc.secondaryText }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.78}
            >
              {showTagFilter ? t('filters.hide') : t('filters.show')}
            </CompactText>
          </TouchableOpacity>
          {showTagFilter && (
            <View style={styles.tagFilterChips}>
              <TouchableOpacity delayPressIn={0}
                style={[
                  styles.tagFilterChip,
                  selectedTagFilter === ALL_TAGS
                    ? { borderColor: tc.tint, backgroundColor: tc.tint }
                    : { borderColor: tc.border, backgroundColor: tc.cardBg },
                ]}
                onPress={() => setSelectedTagFilter(ALL_TAGS)}
                accessibilityRole="button"
                accessibilityLabel={t('projects.allTags')}
                accessibilityState={{ selected: selectedTagFilter === ALL_TAGS }}
              >
                <Text
                  style={[
                    styles.tagFilterText,
                    { color: selectedTagFilter === ALL_TAGS ? tc.onTint : tc.text },
                  ]}
                >
                  {t('projects.allTags')}
                </Text>
              </TouchableOpacity>
              {tagFilterOptions.list.map((tag) => (
                <TouchableOpacity delayPressIn={0}
                  key={tag}
                  style={[
                    styles.tagFilterChip,
                    selectedTagFilter === tag
                      ? { borderColor: tc.tint, backgroundColor: tc.tint }
                      : { borderColor: tc.border, backgroundColor: tc.cardBg },
                  ]}
                  onPress={() => setSelectedTagFilter(tag)}
                  accessibilityRole="button"
                  accessibilityLabel={tag}
                  accessibilityState={{ selected: selectedTagFilter === tag }}
                >
                  <Text
                    style={[
                      styles.tagFilterText,
                      { color: selectedTagFilter === tag ? tc.onTint : tc.text },
                    ]}
                  >
                    {tag}
                  </Text>
                </TouchableOpacity>
              ))}
              {tagFilterOptions.hasNoTags && (
                <TouchableOpacity delayPressIn={0}
                  style={[
                    styles.tagFilterChip,
                    selectedTagFilter === NO_TAGS
                      ? { borderColor: tc.tint, backgroundColor: tc.tint }
                      : { borderColor: tc.border, backgroundColor: tc.cardBg },
                  ]}
                  onPress={() => setSelectedTagFilter(NO_TAGS)}
                  accessibilityRole="button"
                  accessibilityLabel={t('projects.noTags')}
                  accessibilityState={{ selected: selectedTagFilter === NO_TAGS }}
                >
                  <Text
                    style={[
                      styles.tagFilterText,
                      { color: selectedTagFilter === NO_TAGS ? tc.onTint : tc.text },
                    ]}
                  >
                    {t('projects.noTags')}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>
      </View>

      <Animated.FlatList
        keyboardShouldPersistTaps="handled"
        onScrollBeginDrag={closeOpenSwipe}
        itemLayoutAnimation={listLayout}
        ref={projectListRef}
        onScroll={event => { projectListOffsetRef.current = Math.max(0, event.nativeEvent.contentOffset.y); }}
        scrollEventThrottle={16}
        data={projectListRows}
        keyExtractor={(item) => item.key}
        contentContainerStyle={[defaultListContentStyle, { paddingHorizontal: MOE_VISUAL.pageGutter }, moeTabInset > 0 && { paddingBottom: moeTabInset }]}
        style={{ flex: 1 }}
        ListHeaderComponent={showReset ? (
          <FilteredEmptyState
            setAreaFilter={areaHidesAll ? setAreaFilter : undefined}
            clearFilters={tagFiltered ? () => setSelectedTagFilter(ALL_TAGS) : undefined}
            detail={tagFiltered ? (selectedTagFilter === NO_TAGS ? t('projects.noTags') : selectedTagFilter) : undefined}
          />
        ) : null}
        ListEmptyComponent={showReset ? null :
          <View style={styles.emptyContainer}>
            <Text style={[styles.emptyText, { color: tc.secondaryText }]}>{projectListEmptyLabel}</Text>
            {projectListViewStateHydrated ? (
              <TouchableOpacity delayPressIn={0} onPress={() => beginProjectInArea(newProjectAreaId)} disabled={creatingProject}
                accessibilityRole="button" style={styles.emptyCreateButton}>
                <Plus size={18} color={tc.tint} />
                <Text style={{ color: tc.tint }}>{t('projects.add')} {t('taskEdit.projectLabel')}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        }
        renderItem={renderProjectListRow}
        removeClippedSubviews={false}
      />

      <ProjectDetailModal
        areaIcon={selectedProject?.areaId ? areaById.get(selectedProject.areaId)?.icon : undefined}
        areaName={selectedProjectAreaName}
        attachments={attachments}
        notes={notesEditor}
        onClose={() => closeProjectDetail()}
        onGettingStartedAction={openGettingStartedAction}
        onDismiss={finishGettingStartedAction}
        onDeleteProject={handleDeleteProject}
        onDuplicateProject={handleDuplicateProject}
        onOpenAreaPicker={openAreaPicker}
        onOpenQuickAdd={openProjectQuickAdd}
        onOpenTagPicker={openTagPicker}
        onProjectChange={setSelectedProject}
        onTaskSortByChange={handleProjectTaskSortByChange}
        project={selectedProject}
        sections={selectedProjectSections}
        taskSortBy={projectTaskSortBy}
        tasks={selectedProjectTasks}
      />

      <TaskEditModalHost
        editorRef={editorRef}
        tasksById={tasksById}
        readOnly={(editingTask) => Boolean(
          editingTask.projectId
          && (
            allProjects?.find((project) => project.id === editingTask.projectId)?.status === 'archived'
            || (selectedProject?.id === editingTask.projectId && selectedProject.status === 'archived')
          )
        )}
        onSave={(taskId, updates) => {
          const state = useTaskStore.getState();
          const liveTask = state._allTasks?.find((task) => task.id === taskId);
          if (!liveTask) return { success: false };
          if (liveTask.projectId) {
            const liveProject = state._allProjects?.find((project) => project.id === liveTask.projectId);
            if (!liveProject || liveProject.deletedAt || liveProject.status === 'archived') return { success: false };
          }
          return state.updateTask(taskId, updates);
        }}
        defaultTab="view"
        onProjectNavigate={(projectId) => {
          if (!selectedProject || selectedProject.id !== projectId) {
            openProjectScreen(projectId);
          }
        }}
        onContextNavigate={openContextsScreen}
        onTagNavigate={openContextsScreen}
      />

      <ProjectLinkModal
        visible={linkModalVisible}
        presentationStyle={overlayModalPresentation}
        tc={tc}
        t={t}
        linkInput={linkInput}
        onChangeLinkInput={setLinkInput}
        onClose={() => {
          setLinkModalVisible(false);
          setLinkInput('');
        }}
        onSave={confirmAddProjectLink}
      />
      <ProjectImagePreviewModal
        visible={Boolean(imagePreviewAttachment)}
        attachment={imagePreviewAttachment}
        presentationStyle={overlayModalPresentation}
        tc={tc}
        t={t}
        onClose={() => setImagePreviewAttachment(null)}
      />
      <ProjectAreaModals
        standalone={standaloneAreaManager}
        addArea={addArea}
        areaListMaxHeight={areaListMaxHeight}
        areaUsage={areaUsage}
        colors={colors}
        expandedAreaColorId={expandedAreaColorId}
        newAreaColor={newAreaColor}
        newAreaName={newAreaName}
        onCloseAreaManager={() => {
          setShowAreaManager(false);
          setStandaloneAreaManager(false);
          setExpandedAreaColorId(null);
        }}
        onDeleteArea={deleteArea}
        onSetExpandedAreaColorId={setExpandedAreaColorId}
        onSetNewAreaColor={setNewAreaColor}
        onSetNewAreaName={setNewAreaName}
        onSetSelectedProject={setSelectedProject}
        onSetShowAreaManager={setShowAreaManager}
        onSetShowAreaPicker={setShowAreaPicker}
        onShowToast={showToast}
        overlayModalPresentation={overlayModalPresentation}
        pickerCardMaxHeight={pickerCardMaxHeight}
        selectedProject={selectedProject}
        showAreaManager={showAreaManager}
        showAreaPicker={showAreaPicker}
        sortedAreas={sortedAreas}
        sortAreasByColor={sortAreasByColor}
        sortAreasByName={sortAreasByName}
        t={t}
        tc={tc}
        updateArea={updateArea}
        updateProject={updateProject}
      />
      <ProjectTagPickerModal
        visible={showTagPicker}
        presentationStyle={overlayModalPresentation}
        tc={tc}
        t={t}
        tagDraft={tagDraft}
        projectTagOptions={projectTagOptions}
        selectedTags={selectedProject?.tagIds || []}
        onChangeTagDraft={setTagDraft}
        onAddTag={() => {
          const nextTag = normalizeProjectTag(tagDraft);
          if (!nextTag) return;
          toggleProjectTag(nextTag);
          setTagDraft('');
        }}
        onClose={() => setShowTagPicker(false)}
        onToggleTag={toggleProjectTag}
      />
      </View>
    </GestureHandlerRootView>
  );
}
