import React from 'react';
import { FlatList, Text } from 'react-native';
import { act, create } from 'react-test-renderer';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  archiveSectionForProjectArchive,
  type Area,
  type AppSettings,
  type Project,
  type Section,
  type Task,
} from '@mindwtr/core';

import ProjectsScreen from '../app/(drawer)/projects-screen';

const asyncStorageMock = vi.hoisted(() => ({
  getItem: vi.fn(),
  setItem: vi.fn(),
}));

const routeParams = vi.hoisted(() => ({ current: {} as Record<string, string> }));
const area = vi.hoisted(() => ({ restricted: false, setAreaFilter: vi.fn() }));
const detailModal = vi.hoisted(() => ({ props: null as Record<string, any> | null }));
const taskEditModal = vi.hoisted(() => ({ props: null as Record<string, any> | null }));
const focusEffect = vi.hoisted(() => ({ callback: null as null | (() => void | (() => void)) }));
const consumePendingCaptureTaskOpenMock = vi.hoisted(() => vi.fn());
const showToastMock = vi.hoisted(() => vi.fn());
const projectPickerMocks = vi.hoisted(() => ({
  openArea: vi.fn(),
  openTag: vi.fn(),
}));

const createDeferred = <T,>() => {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
};

const now = '2026-06-15T00:00:00.000Z';
const testArea: Area = {
  id: 'no-area',
  name: 'No Area',
  order: 0,
  createdAt: now,
  updatedAt: now,
};
const testProject: Project = {
  id: 'project-1',
  title: 'Visible Project',
  status: 'active',
  color: '#3b82f6',
  order: 0,
  tagIds: [],
  createdAt: now,
  updatedAt: now,
};
const testNextActionTask: Task = {
  id: 'task-next',
  title: 'Do the thing',
  status: 'next',
  projectId: testProject.id,
  tags: [],
  contexts: [],
  createdAt: now,
  updatedAt: now,
};

const storeState: {
  projects: Project[];
  tasks: Task[];
  sections: any[];
  settings: AppSettings;
  [key: string]: any;
} = {
  projects: [testProject],
  _allProjects: [testProject],
  tasks: [],
  _allTasks: [],
  get _tasksById() {
    return new Map((this._allTasks as Task[]).map(task => [task.id, task]));
  },
  sections: [],
  _allSections: [],
  settings: {},
  addProject: vi.fn(),
  updateProject: vi.fn(),
  deleteProject: vi.fn(),
  restoreProject: vi.fn(),
  duplicateProject: vi.fn(),
  addSection: vi.fn(),
  updateSection: vi.fn(),
  deleteSection: vi.fn(),
  reorderSections: vi.fn(),
  toggleProjectFocus: vi.fn(),
  addArea: vi.fn(),
  updateArea: vi.fn(),
  deleteArea: vi.fn(),
  reorderAreas: vi.fn(),
  updateTask: vi.fn(),
  setHighlightTask: vi.fn(),
  getDerivedState: () => ({
    focusedProjectCount: 0,
    // Mirrors core's real computeTaskDerivedState output shape (#927) so the
    // screen's live selector-driven wiring to ProjectRow is exercised.
    projectTaskSummaryById: new Map([
      [testProject.id, { activeTaskCount: 1, nextAction: testNextActionTask }],
    ]),
    tasksByProjectId: new Map(),
  }),
};

beforeEach(() => {
  area.restricted = false;
  storeState.addProject.mockReset().mockResolvedValue(testProject);
  showToastMock.mockClear();
  routeParams.current = {};
  detailModal.props = null;
  taskEditModal.props = null;
  focusEffect.callback = null;
  consumePendingCaptureTaskOpenMock.mockReset();
  consumePendingCaptureTaskOpenMock.mockReturnValue(null);
  projectPickerMocks.openArea.mockReset();
  projectPickerMocks.openTag.mockReset();
  storeState.projects = [testProject];
  storeState._allProjects = [testProject];
  storeState.tasks = [];
  storeState._allTasks = [];
  storeState.sections = [];
  storeState._allSections = [];
  storeState.updateTask.mockReset();
  asyncStorageMock.getItem.mockReset();
  asyncStorageMock.getItem.mockResolvedValue(null);
  asyncStorageMock.setItem.mockReset();
  asyncStorageMock.setItem.mockResolvedValue(undefined);
});

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: asyncStorageMock,
}));

const observedSelectors = vi.hoisted(() => new Set<(state: typeof storeState) => unknown>());
vi.mock('@mindwtr/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@mindwtr/core')>();
  const useTaskStore = Object.assign((selector?: (state: typeof storeState) => unknown) => {
    if (!selector) return storeState;
    observedSelectors.add(selector);
    return selector(storeState);
  }, {
    getState: () => storeState,
  });
  return {
    ...actual,
    useTaskStore,
    shallow: (value: unknown) => value,
  };
});

vi.mock('expo-router', async () => {
  const react = await import('react');
  return {
    useLocalSearchParams: () => routeParams.current,
    usePathname: () => '/projects-screen',
    useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
    // Captured so a test can fire it to stand in for the screen regaining
    // focus; also run on mount the way a focused screen would.
    useFocusEffect: (callback: () => void | (() => void)) => {
      focusEffect.callback = callback;
      react.useEffect(callback, [callback]);
    },
  };
});

vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

vi.mock('react-native-gesture-handler', () => ({
  GestureHandlerRootView: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock('../contexts/language-context', () => ({
  useLanguage: () => ({
    language: 'en',
    t: (key: string) => ({
      'projects.activeSection': 'Active Projects',
      'projects.deferredSection': 'Someday / Waiting',
      'projects.noArea': 'No Area',
      'projects.addPlaceholder': 'Add new project...',
      'projects.tagFilter': 'Tag filter',
      'projects.show': 'Show',
      'projects.empty': 'No projects yet',
      'status.archived': 'Archived',
      'common.loading': 'Loading...',
      'common.notice': 'Notice',
    }[key] ?? key),
  }),
}));

vi.mock('../contexts/toast-context', () => ({
  ToastViewport: () => null,
  useToast: () => ({ showToast: showToastMock }),
}));

vi.mock('../contexts/quick-capture-context', () => ({
  useQuickCapture: () => ({ openQuickCapture: vi.fn() }),
}));

vi.mock('@/hooks/use-theme-tokens', () => ({
  useThemeTokens: () => ({ isMaterial: false, roles: null, shape: { large: 16 } }),
}));

vi.mock('@/hooks/use-theme-colors', () => ({
  useThemeColors: () => ({
    bg: '#111827',
    text: '#f9fafb',
    secondaryText: '#9ca3af',
    tint: '#60a5fa',
    onTint: '#ffffff',
    border: '#374151',
    filterBg: '#1f2937',
    cardBg: '#111827',
    icon: '#9ca3af',
  }),
}));

vi.mock('@/hooks/use-mobile-area-filter', () => ({
  useMobileAreaFilter: () => ({
    areaById: area.restricted ? new Map([[testArea.id, testArea]]) : new Map<string, Area>(),
    resolvedAreaFilter: { included: area.restricted ? [testArea.id] : [], excluded: [] },
    sortedAreas: area.restricted ? [testArea] : [],
    setAreaFilter: area.setAreaFilter,
  }),
}));

vi.mock('@/hooks/use-project-filtering', () => ({
  useProjectFiltering: () => ({
    areaUsage: new Map(),
    focusedCount: 0,
    groupedActiveProjects: area.restricted ? [] : [
      {
        areaId: testArea.id,
        projects: [testProject],
      },
    ],
    groupedDeferredProjects: [],
    groupedArchivedProjects: [],
    projectTagOptions: [],
    tagFilterOptions: { list: [], hasNoTags: false },
  }),
}));

vi.mock('@/components/projects-screen/use-project-notes-editor', () => ({
  useProjectNotesEditor: () => ({
    notesExpanded: false,
    setNotesExpanded: vi.fn(),
    showNotesPreview: false,
    setShowNotesPreview: vi.fn(),
    notesFullscreen: false,
    setNotesFullscreen: vi.fn(),
    selectedProjectNotes: '',
    selectedProjectNotesDirection: 'ltr',
    selectedProjectNotesTextDirectionStyle: {},
    selectedProjectNotesInputRef: { current: null },
    selectedProjectNotesUndoDepth: 0,
    isSelectedProjectNotesFocused: false,
    setIsSelectedProjectNotesFocused: vi.fn(),
    selectedProjectNotesSelection: { start: 0, end: 0 },
    commitSelectedProjectNotes: vi.fn(),
    handleSelectedProjectNotesApplyAction: vi.fn(),
    handleSelectedProjectNotesApplyAutocomplete: vi.fn(),
    handleSelectedProjectNotesChange: vi.fn(),
    handleSelectedProjectNotesSelectionChange: vi.fn(),
    handleSelectedProjectNotesUndo: vi.fn(),
    resetProjectNotesUi: vi.fn(),
  }),
}));

vi.mock('@/components/projects-screen/use-project-attachments', () => ({
  useProjectAttachments: () => ({
    linkModalVisible: false,
    setLinkModalVisible: vi.fn(),
    imagePreviewAttachment: null,
    setImagePreviewAttachment: vi.fn(),
    linkInput: '',
    setLinkInput: vi.fn(),
    openAttachment: vi.fn(),
    downloadAttachment: vi.fn(),
    addProjectFileAttachment: vi.fn(),
    confirmAddProjectLink: vi.fn(),
    removeProjectAttachment: vi.fn(),
    resetProjectAttachmentUi: vi.fn(),
  }),
}));

vi.mock('@/components/projects-screen/ProjectAreaModals', () => ({ ProjectAreaModals: () => null }));
vi.mock('@/components/projects-screen/project-meta-pickers', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/components/projects-screen/project-meta-pickers')>();
  return {
    ...actual,
    openProjectAreaPicker: projectPickerMocks.openArea,
    openProjectTagPicker: projectPickerMocks.openTag,
  };
});
vi.mock('@/components/projects-screen/ProjectDetailModal', () => ({
  ProjectDetailModal: (props: Record<string, any>) => {
    detailModal.props = props;
    return null;
  },
}));
vi.mock('@/components/projects-screen/ProjectOverlayModals', () => ({
  ProjectImagePreviewModal: () => null,
  ProjectLinkModal: () => null,
  ProjectTagPickerModal: () => null,
}));
vi.mock('@/components/task-edit-modal', () => ({
  TaskEditModal: (props: Record<string, any>) => {
    taskEditModal.props = props;
    return null;
  },
}));
vi.mock('@/components/list-layout', () => ({
  ListSectionHeader: ({ title }: { title: string }) => <Text>{title}</Text>,
  defaultListContentStyle: {},
}));
vi.mock('@/components/projects-screen/ProjectRow', () => ({
  ProjectRow: ({ project, taskSummary }: { project: Project; taskSummary?: { activeTaskCount: number; nextAction?: Task } }) => (
    <Text testID="project-row">{project.title}:{taskSummary?.activeTaskCount ?? 0}:{taskSummary?.nextAction?.title ?? ''}</Text>
  ),
}));
vi.mock('@/lib/task-meta-navigation', () => ({
  openContextsScreen: vi.fn(),
  openProjectScreen: vi.fn(),
  consumePendingCaptureTaskOpen: consumePendingCaptureTaskOpenMock,
}));
vi.mock('../lib/app-log', () => ({
  logError: vi.fn(),
  logWarn: vi.fn(),
}));

describe('ProjectsScreen project quick add', () => {
  it('preserves the new list title until a successful write and prevents duplicate pending creates', async () => {
    const pending = createDeferred<Project | null>();
    storeState.addProject.mockReturnValueOnce(pending.promise);
    let tree!: ReturnType<typeof create>;
    await act(async () => { tree = create(<ProjectsScreen />); });
    const input = () => tree.root.find(node => node.props.placeholder === 'Add new project...');
    act(() => { input().props.onChangeText('旅行准备'); });
    let saving: Promise<void> | undefined;
    act(() => {
      saving = input().props.onSubmitEditing();
      input().props.onSubmitEditing();
    });
    expect(input().props.value).toBe('旅行准备');
    expect(storeState.addProject).toHaveBeenCalledTimes(1);
    await act(async () => { pending.resolve(null); await saving; });
    expect(input().props.value).toBe('旅行准备');
    expect(showToastMock).toHaveBeenCalledWith(expect.objectContaining({ tone: 'error' }));
    await act(async () => { await input().props.onSubmitEditing(); });
    expect(input().props.value).toBe('');
    expect(storeState.addProject).toHaveBeenCalledTimes(2);
    act(() => tree.unmount());
  });

  it('keeps a rejected list creation editable for retry', async () => {
    storeState.addProject.mockRejectedValueOnce(new Error('write failed'));
    let tree!: ReturnType<typeof create>;
    await act(async () => { tree = create(<ProjectsScreen />); });
    const input = () => tree.root.find(node => node.props.placeholder === 'Add new project...');
    act(() => { input().props.onChangeText('保留这张清单'); });
    await act(async () => { await input().props.onSubmitEditing(); });
    expect(input().props.value).toBe('保留这张清单');
    expect(input().props.editable).toBe(true);
    expect(showToastMock).toHaveBeenCalledWith(expect.objectContaining({ tone: 'error' }));
    act(() => tree.unmount());
  });

  // The detail sheet is a native modal driven by selectedProject. Leaving it set
  // while quick add pushes a route desyncs state from the native sheet, and
  // re-tapping the project then sets identical state — no transition, so the
  // sheet never comes back and the row reads as dead (#938).
  it('closes the open project on the way to quick add and restores it on focus', async () => {
    routeParams.current = { projectId: testProject.id, openToken: 'token-1' };

    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(<ProjectsScreen />);
      await Promise.resolve();
    });

    expect(detailModal.props?.project?.id).toBe(testProject.id);

    await act(async () => {
      detailModal.props?.onOpenQuickAdd?.(testProject);
      await Promise.resolve();
    });

    expect(detailModal.props?.project).toBeNull();

    // Returning to the screen re-runs the focus callback, which re-opens it and
    // gives the native modal a real false -> true transition.
    await act(async () => {
      focusEffect.callback?.();
      await Promise.resolve();
    });

    expect(detailModal.props?.project?.id).toBe(testProject.id);

    await act(async () => {
      tree.unmount();
    });
  });

  it('invalidates an iOS picker session when another project opens or the picker reopens', async () => {
    const projectB: Project = { ...testProject, id: 'project-2', title: 'Project B' };
    routeParams.current = { projectId: testProject.id };
    storeState.projects = [testProject, projectB];
    storeState._allProjects = [testProject, projectB];

    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(<ProjectsScreen />);
      await Promise.resolve();
    });

    act(() => { detailModal.props?.onOpenAreaPicker?.(); });
    const areaSession = projectPickerMocks.openArea.mock.calls[0]?.[0].isSelectionCurrent;
    expect(areaSession?.()).toBe(true);

    act(() => { detailModal.props?.onProjectChange?.(projectB); });
    expect(areaSession?.()).toBe(false);

    act(() => { detailModal.props?.onOpenTagPicker?.(); });
    const firstTagSession = projectPickerMocks.openTag.mock.calls[0]?.[0].isSelectionCurrent;
    expect(firstTagSession?.()).toBe(true);
    act(() => { detailModal.props?.onOpenTagPicker?.(); });
    const secondTagSession = projectPickerMocks.openTag.mock.calls[1]?.[0].isSelectionCurrent;
    expect(firstTagSession?.()).toBe(false);
    expect(secondTagSession?.()).toBe(true);

    act(() => tree.unmount());
  });
});

describe('ProjectsScreen archived task inspection', () => {
  const archivedTask: Task = {
    id: 'task-archived-project',
    title: 'Historical task',
    description: 'Long notes remain inspectable',
    status: 'done',
    projectId: testProject.id,
    checklist: [{ id: 'check-1', title: 'Completed detail', isCompleted: true }],
    tags: [],
    contexts: [],
    createdAt: now,
    updatedAt: now,
  };

  it('passes project-archive section tombstones to the archived detail view', async () => {
    const archivedProject = { ...testProject, status: 'archived' as const };
    const section: Section = {
      id: 'section-history',
      projectId: archivedProject.id,
      title: 'Historical planning',
      description: 'Recorded decisions',
      order: 0,
      createdAt: now,
      updatedAt: now,
    };
    const archivedSection = archiveSectionForProjectArchive(
      section,
      '2026-06-16T00:00:00.000Z',
      'mobile-device',
    );
    routeParams.current = { projectId: archivedProject.id };
    storeState.projects = [archivedProject];
    storeState._allProjects = [archivedProject];
    storeState.sections = [];
    storeState._allSections = [archivedSection];
    storeState._allTasks = [{ ...archivedTask, sectionId: archivedSection.id }];

    await act(async () => {
      create(<ProjectsScreen />);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(detailModal.props?.sections).toEqual([archivedSection]);
    expect(detailModal.props?.tasks).toEqual([
      expect.objectContaining({ id: archivedTask.id, sectionId: archivedSection.id }),
    ]);
    expect(archivedSection.deletedAt).toBe('2026-06-16T00:00:00.000Z');
  });

  it('opens a direct archived task route read-only and rejects every save at the live boundary', async () => {
    const archivedProject = { ...testProject, status: 'archived' as const };
    routeParams.current = {
      projectId: archivedProject.id,
      taskId: archivedTask.id,
      openToken: 'archived-route',
      taskTab: 'task',
    };
    storeState.projects = [archivedProject];
    storeState._allProjects = [archivedProject];
    storeState.tasks = [];
    storeState._allTasks = [archivedTask];

    await act(async () => {
      create(<ProjectsScreen />);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(taskEditModal.props).toEqual(expect.objectContaining({
      visible: true,
      task: archivedTask,
      readOnly: true,
    }));
    act(() => {
      taskEditModal.props?.onSave(archivedTask.id, {
        title: 'No title write',
        dueDate: '2026-07-01',
        status: 'next',
        description: 'No notes write',
        attachments: [],
      });
    });
    expect(storeState.updateTask).not.toHaveBeenCalled();
  });

  it('changes sessions for a new route token even if the same task is still visible', async () => {
    routeParams.current = { projectId: testProject.id, taskId: archivedTask.id, openToken: 'first', taskTab: 'task' };
    storeState.tasks = storeState._allTasks = [archivedTask];
    let tree!: ReturnType<typeof create>;
    await act(async () => { tree = create(<ProjectsScreen />); });
    const first = taskEditModal.props!;
    expect(first).toMatchObject({ visible: true, defaultTab: 'task', task: archivedTask });
    await act(async () => { tree.update(<ProjectsScreen />); });
    expect(taskEditModal.props?.sessionId).toBe(first.sessionId);

    routeParams.current = { ...routeParams.current, openToken: 'second', taskTab: 'view' };
    await act(async () => { tree.update(<ProjectsScreen />); });
    expect(taskEditModal.props?.sessionId).not.toBe(first.sessionId);
    act(() => first.onClose());
    expect(taskEditModal.props).toMatchObject({ visible: true, defaultTab: 'view', task: archivedTask });
    act(() => tree.unmount());
  });

  it('keeps an open task inspector visible and flips it read-only when sync archives the project', async () => {
    routeParams.current = {
      projectId: testProject.id,
      taskId: archivedTask.id,
      openToken: 'live-transition',
      taskTab: 'task',
    };
    storeState.tasks = [archivedTask];
    storeState._allTasks = [archivedTask];
    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(<ProjectsScreen />);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(taskEditModal.props).toEqual(expect.objectContaining({ visible: true, readOnly: false }));

    const archivedProject = { ...testProject, status: 'archived' as const };
    storeState.projects = [archivedProject];
    storeState._allProjects = [archivedProject];
    await act(async () => {
      tree.update(<ProjectsScreen />);
      await Promise.resolve();
    });

    expect(taskEditModal.props).toEqual(expect.objectContaining({ visible: true, readOnly: true }));
    act(() => taskEditModal.props?.onSave(archivedTask.id, { title: 'No stale save' }));
    expect(storeState.updateTask).not.toHaveBeenCalled();
  });

  it('opens a capture-return task from an archived project for read-only inspection', async () => {
    const archivedProject = { ...testProject, status: 'archived' as const };
    routeParams.current = { projectId: archivedProject.id };
    storeState.projects = [archivedProject];
    storeState._allProjects = [archivedProject];
    storeState.tasks = [];
    storeState._allTasks = [archivedTask];
    consumePendingCaptureTaskOpenMock.mockReturnValueOnce({
      taskId: archivedTask.id,
      taskTab: 'view',
    });

    await act(async () => {
      create(<ProjectsScreen />);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(taskEditModal.props).toEqual(expect.objectContaining({
      visible: true,
      task: archivedTask,
      readOnly: true,
    }));
  });
});

describe('ProjectsScreen view state hydration', () => {
  it('renders a folder icon identifier as artwork while preserving the folder title', async () => {
    let tree!: ReturnType<typeof create>;
    let header!: ReturnType<typeof create>;
    await act(async () => { tree = create(<ProjectsScreen />); });
    const list = tree.root.findByType(FlatList);
    act(() => { header = create(list.props.renderItem({ item: {
      type: 'area-header', key: 'travel', areaId: 'travel', title: '旅行 folder', icon: 'folder',
      collapsed: false, sectionKind: 'active',
    }, index: 0 })); });
    const text = header.root.findAllByType(Text).map(node => node.props.children);
    expect(text).toContain('旅行 folder');
    expect(text).not.toContain('folder');
    act(() => { header.unmount(); tree.unmount(); });
  });

  it('does not render project rows before persisted collapsed areas are loaded', async () => {
    const deferred = createDeferred<string | null>();
    asyncStorageMock.getItem.mockReturnValue(deferred.promise);

    let tree!: ReturnType<typeof create>;

    act(() => {
      tree = create(<ProjectsScreen />);
    });

    const firstList = tree.root.findByType(FlatList);
    expect(firstList.props.data.some((row: { type: string }) => row.type === 'project')).toBe(false);
    expect(React.Children.toArray(firstList.props.ListEmptyComponent.props.children).some(child => (
      React.isValidElement<{ children: unknown }>(child) && child.props.children === 'Loading...'
    ))).toBe(true);

    await act(async () => {
      deferred.resolve(JSON.stringify({
        collapsedAreas: { 'no-area': true },
        showArchivedProjects: false,
        showDeferredProjects: false,
      }));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(asyncStorageMock.getItem).toHaveBeenCalledWith('mindwtr:view:projects:v1');
    const hydratedList = tree.root.findByType(FlatList);
    expect(hydratedList.props.data.some((row: { type: string }) => row.type === 'project')).toBe(false);
  });

  it('still offers a reset above a real, empty folder with a create row', async () => {
    area.restricted = true;
    let tree!: ReturnType<typeof create>;
    await act(async () => { tree = create(<ProjectsScreen />); });
    const list = tree.root.findByType(FlatList);
    expect(list.props.data.some((row: { type: string }) => row.type === 'empty-area')).toBe(true);
    expect(list.props.keyboardShouldPersistTaps).toBe('handled');
    let header!: ReturnType<typeof create>;
    act(() => { header = create(list.props.ListHeaderComponent); });
    act(() => header.root.findByProps({ accessibilityLabel: 'Show all areas' }).props.onPress());
    expect(area.setAreaFilter).toHaveBeenCalledExactlyOnceWith({ included: [], excluded: [] });
    act(() => header.unmount());
    act(() => tree.unmount());
  });

  it('does not rebuild task summaries when a frozen tab receives a store notification', async () => {
    observedSelectors.clear();
    const derive = vi.spyOn(storeState, 'getDerivedState');
    let tree!: ReturnType<typeof create>;
    try {
      await act(async () => { tree = create(<ProjectsScreen />); });
      expect(derive).toHaveBeenCalled();
      expect(observedSelectors.size).toBeGreaterThan(0);
      derive.mockClear();
      const next = { ...storeState, tasks: [...storeState.tasks] };
      for (const select of observedSelectors) select(next);
      expect(derive).not.toHaveBeenCalled();
      act(() => tree.update(<ProjectsScreen />));
      expect(derive).toHaveBeenCalled();
    } finally {
      derive.mockRestore();
      act(() => tree.unmount());
    }
  });

  it('passes the store\'s live projectTaskSummaryById through to each project row', async () => {
    let tree!: ReturnType<typeof create>;

    await act(async () => {
      tree = create(<ProjectsScreen />);
      await Promise.resolve();
      await Promise.resolve();
    });

    const list = tree.root.findByType(FlatList);
    const projectRow = list.props.data.find((row: { type: string }) => row.type === 'project');
    expect(projectRow).toBeTruthy();

    // renderItem returns the <ProjectRow /> element without needing FlatList's
    // native windowing/layout, which react-test-renderer can't provide here.
    const rendered = list.props.renderItem({ item: projectRow, index: 0 });
    expect(rendered.props.taskSummary).toEqual({ activeTaskCount: 1, nextAction: testNextActionTask });
  });
});
