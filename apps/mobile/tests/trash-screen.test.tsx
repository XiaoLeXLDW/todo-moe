import React from 'react';
import { NavigationContext } from '@react-navigation/core';
import { Alert } from 'react-native';
import renderer from 'react-test-renderer';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, left: 0, right: 0, bottom: 22 }),
}));
import type { StoreActionResult } from '@mindwtr/core';

import TrashScreen from '../app/(drawer)/trash';
import { swipeButton } from './status-swipe-host';
import { customTheme } from '@/moe/themes';
import { expectSwipeButtonContrast } from './swipe-button-contrast';

const mocks = vi.hoisted(() => ({
  showToast: vi.fn(),
  subscribeBack: vi.fn(),
  areaFilter: {
    setAreaFilter: vi.fn(),
    areaById: new Map<string, any>(),
    resolvedAreaFilter: { included: [] as string[], excluded: [] as string[] },
  },
  storeState: {
    _allTasks: [] as any[],
    _allProjects: [] as any[],
    projects: [] as any[],
    restoreTask: vi.fn(),
    restoreTasks: vi.fn(async (): Promise<StoreActionResult> => ({ success: true })),
    restoreProject: vi.fn(async (): Promise<StoreActionResult> => ({ success: true })),
    purgeTask: vi.fn(),
    purgeTasks: vi.fn(async (): Promise<StoreActionResult> => ({ success: true })),
    purgeProject: vi.fn(async (): Promise<StoreActionResult> => ({ success: true })),
    purgeDeletedTasks: vi.fn(),
    purgeDeletedProjects: vi.fn(),
    highlightTaskId: null as string | null,
    setHighlightTask: vi.fn(),
  },
}));

vi.mock('react-native', async () => {
  const actual = await vi.importActual<any>('react-native');
  return {
    ...actual,
    BackHandler: { addEventListener: mocks.subscribeBack },
    FlatList: ({ data = [], renderItem, keyExtractor, ListEmptyComponent, ...props }: any) => {
      const children = data.length > 0
        ? data.map((item: any, index: number) => (
          <React.Fragment key={keyExtractor?.(item, index) ?? index}>
            {renderItem?.({ item, index })}
          </React.Fragment>
        ))
        : typeof ListEmptyComponent === 'function'
          ? <ListEmptyComponent />
          : ListEmptyComponent;

      return React.createElement('FlatList', { ...props, data }, children);
    },
  };
});

vi.mock('@mindwtr/core', async () => {
  const actual = await vi.importActual<any>('@mindwtr/core');
  return {
    ...actual,
    shallow: Object.is,
    // Run the real selector: the screen reads through
    // `useTaskStore((state) => ({…}), shallow)`, so a mock that ignores the
    // selector never executes the projection it is meant to cover.
    useTaskStore: (selector?: (state: unknown) => unknown) => (
      selector ? selector(mocks.storeState) : mocks.storeState
    ),
    getInlineMarkdownPreview: vi.fn((markdown: string) => markdown),
  };
});

vi.mock('@/components/markdown-text', () => ({
  MarkdownInlineText: ({ markdown, ...props }: any) => React.createElement('MarkdownInlineText', props, markdown),
}));

vi.mock('@/contexts/toast-context', () => ({
  useToast: () => ({ showToast: mocks.showToast, dismissToast: vi.fn() }),
}));

vi.mock('@/lib/app-log', () => ({
  logError: vi.fn(),
}));

vi.mock('../contexts/theme-context', () => ({
  useTheme: vi.fn(),
}));

vi.mock('../contexts/language-context', () => ({
  useLanguage: () => ({
    t: (key: string) => ({
      'common.tasks': 'tasks',
      'projects.title': 'Projects',
      'trash.deletedAt': 'Deleted',
      'trash.projectType': 'Project',
      'trash.taskType': 'Task',
    }[key] ?? key),
  }),
}));

vi.mock('@/hooks/use-mobile-area-filter', () => ({
  useMobileAreaFilter: () => mocks.areaFilter,
}));

vi.mock('@/hooks/use-theme-colors', () => ({
  useThemeColors: () => customTheme('#FFFFFF', true),
}));

vi.mock('@/components/app-pressable', () => ({ AppPressable: 'Pressable' }));
vi.mock('react-native-gesture-handler', async () => ({
  GestureHandlerRootView: ({ children, ...props }: any) => (
    React.createElement('GestureHandlerRootView', props, children)
  ),
  Swipeable: (await import('./status-swipe-host')).Swipeable,
}));

describe('TrashScreen', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.areaFilter.areaById = new Map();
    mocks.areaFilter.resolvedAreaFilter = { included: [], excluded: [] };
    mocks.storeState._allTasks = [{
      id: 'recent-task',
      title: 'Recently deleted task',
      status: 'inbox',
      tags: [],
      contexts: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-07-13T12:00:00.000Z',
      deletedAt: '2026-07-13T12:00:00.000Z',
    }];
    mocks.storeState._allProjects = [{
      id: 'older-project',
      title: 'Older deleted project',
      status: 'archived',
      color: '#64748b',
      order: 0,
      tagIds: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-07-01T12:00:00.000Z',
      deletedAt: '2026-07-01T12:00:00.000Z',
    }];
    mocks.storeState.projects = [];
  });

  it('passes one newest-deleted-first task and project timeline to FlatList', () => {
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(<TrashScreen />);
    });

    const flatList = tree.root.findByType('FlatList' as unknown as React.ElementType);
    const itemIds = flatList.props.data.map((item: any) => (
      item.type === 'task' ? item.task.id : item.project.id
    ));

    expect(itemIds).toEqual(['recent-task', 'older-project']);
  });

  it('keeps the restore and delete icons and labels legible with a white accent', () => {
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => { tree = renderer.create(<TrashScreen />); });
    const row = tree.root.findAllByType('Swipeable' as never)[0];
    renderer.act(() => { row.props.releaseLeftSwipe(); });
    expectSwipeButtonContrast(swipeButton(row, 'Restore'), 'Icon', customTheme('#FFFFFF', true).onTint);
    expectSwipeButtonContrast(swipeButton(row, 'Delete'), 'Icon');
  });

  it.each(['task', 'project'] as const)('only purges a %s after tapping Delete on the right rail and confirming', (kind) => {
    const alert = vi.spyOn(Alert, 'alert');
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => { tree = renderer.create(<TrashScreen />); });
    const rows = tree.root.findAllByType('Swipeable' as never);
    const row = rows[kind === 'task' ? 0 : 1];
    const purge = kind === 'task' ? mocks.storeState.purgeTask : mocks.storeState.purgeProject;
    const id = kind === 'task' ? 'recent-task' : 'older-project';

    expect(row.props.renderLeftActions).toBeUndefined();
    expect(swipeButton(row, 'Delete')).toBeUndefined();
    renderer.act(() => { row.props.releaseLeftSwipe(); });
    expect(swipeButton(row, 'Restore')).toBeDefined();
    expect(alert).not.toHaveBeenCalled();
    renderer.act(() => { swipeButton(row, 'Delete').props.onPress(); });
    expect(purge).not.toHaveBeenCalled();
    const cancel = alert.mock.calls[0][2]!.find((button) => button.style === 'cancel');
    expect(cancel).toBeDefined();
    renderer.act(() => { cancel!.onPress?.(); });
    expect(purge).not.toHaveBeenCalled();
    renderer.act(() => { row.props.releaseLeftSwipe(); });
    renderer.act(() => { swipeButton(row, 'Delete').props.onPress(); });
    const confirm = alert.mock.calls[1][2]!.find((button) => button.style === 'destructive');
    renderer.act(() => { confirm!.onPress!(); });
    expect(purge).toHaveBeenCalledExactlyOnceWith(id);
  });

  const timelineIds = (tree: renderer.ReactTestRenderer) => tree.root
    .findByType('FlatList' as unknown as React.ElementType).props.data
    .map((item: any) => (item.type === 'task' ? item.task.id : item.project.id));

  it('narrows the trash timeline to the areas the filter includes', () => {
    mocks.areaFilter.areaById = new Map([['a1', { id: 'a1', name: 'Work', order: 0 }]]);
    mocks.storeState._allTasks[0].areaId = 'a1';
    mocks.areaFilter.resolvedAreaFilter = { included: ['a1'], excluded: [] };

    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(<TrashScreen />);
    });

    // The project has no area, so including "Work" leaves only the task.
    expect(timelineIds(tree)).toEqual(['recent-task']);
    expect(tree.root.findAllByProps({ children: 'Clear Trash' })).toHaveLength(0);
    const button = tree.root.findByProps({ children: 'Show all areas' }).parent!;
    renderer.act(() => button.props.onPress());
    expect(mocks.areaFilter.setAreaFilter).toHaveBeenCalledExactlyOnceWith({ included: [], excluded: [] });
    expect(mocks.storeState.purgeDeletedTasks).not.toHaveBeenCalled();
    expect(mocks.storeState.purgeDeletedProjects).not.toHaveBeenCalled();
  });

  it('drops trashed items whose area the filter excludes', () => {
    mocks.areaFilter.areaById = new Map([['a1', { id: 'a1', name: 'Work', order: 0 }]]);
    mocks.storeState._allTasks[0].areaId = 'a1';
    mocks.storeState._allProjects[0].areaId = 'a1';
    mocks.areaFilter.resolvedAreaFilter = { included: [], excluded: ['a1'] };

    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(<TrashScreen />);
    });

    expect(timelineIds(tree)).toEqual([]);
    renderer.act(() => findPressableByLabel(tree, 'Show all areas').props.onPress());
    expect(mocks.areaFilter.setAreaFilter).toHaveBeenCalledExactlyOnceWith({ included: [], excluded: [] });
  });

  it('does not offer a folder reset for purged records or expose global purge during selection', () => {
    mocks.areaFilter.resolvedAreaFilter = { included: ['work'], excluded: [] };
    mocks.storeState._allTasks[0].purgedAt = mocks.storeState._allTasks[0].deletedAt;
    mocks.storeState._allProjects = [];
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => { tree = renderer.create(<TrashScreen />); });
    expect(findPressableByLabel(tree, 'Show all areas')).toBeUndefined();
    mocks.areaFilter.resolvedAreaFilter = { included: [], excluded: [] };
    mocks.storeState._allTasks = [{ ...mocks.storeState._allTasks[0], purgedAt: undefined }];
    renderer.act(() => tree.update(<TrashScreen />));
    expect(tree.root.findAllByProps({ children: 'Clear Trash' }).length).toBeGreaterThan(0);
    renderer.act(() => findPressableByLabel(tree, 'Select').props.onPress());
    expect(tree.root.findAllByProps({ children: 'Clear Trash' })).toHaveLength(0);
    renderer.act(() => tree.unmount());
  });

  const findPressableByLabel = (tree: renderer.ReactTestRenderer, label: string) => tree.root.findAll((node) => (
    node.props?.accessibilityLabel === label && typeof node.props?.onPress === 'function'
  ))[0];

  it('backs out of mixed project and task selection without restoring or purging', () => {
    const remove = vi.fn();
    mocks.subscribeBack.mockReturnValue({ remove });
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(<NavigationContext.Provider value={{ isFocused: () => true } as never}>
        <TrashScreen />
      </NavigationContext.Provider>);
    });
    renderer.act(() => { findPressableByLabel(tree, 'Select').props.onPress(); });
    renderer.act(() => { findPressableByLabel(tree, 'Select all').props.onPress(); });
    renderer.act(() => { expect(mocks.subscribeBack.mock.calls[0][1]()).toBe(true); });
    expect(findPressableByLabel(tree, 'Select')).toBeTruthy();
    expect(mocks.storeState.restoreTasks).not.toHaveBeenCalled();
    expect(mocks.storeState.purgeTasks).not.toHaveBeenCalled();
    expect(remove).toHaveBeenCalledOnce();
    renderer.act(() => tree.unmount());
  });

  it('opens restore controls on a single row tap without modifying any record', async () => {
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => { tree = renderer.create(<TrashScreen />); });
    expect(tree.root.findAllByProps({ children: 'Swipe left to restore' }).length).toBeGreaterThan(0);
    renderer.act(() => findPressableByLabel(tree, 'Select Recently deleted task').props.onPress());
    expect(mocks.storeState.restoreTasks).not.toHaveBeenCalled();
    expect(mocks.storeState.purgeTask).not.toHaveBeenCalled();
    await renderer.act(async () => { findPressableByLabel(tree, 'trash.restore').props.onPress(); });
    expect(mocks.storeState.restoreTasks).toHaveBeenCalledExactlyOnceWith(['recent-task']);
    expect(mocks.storeState.restoreProject).not.toHaveBeenCalled();
    renderer.act(() => tree.unmount());
  });

  it('bulk restores all selected tasks and projects', async () => {
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(<TrashScreen />);
    });

    renderer.act(() => { findPressableByLabel(tree, 'Select').props.onPress(); });
    renderer.act(() => { findPressableByLabel(tree, 'Select all').props.onPress(); });
    await renderer.act(async () => {
      findPressableByLabel(tree, 'trash.restore').props.onPress();
      await Promise.resolve();
    });

    expect(mocks.storeState.restoreTasks).toHaveBeenCalledWith(['recent-task']);
    expect(mocks.storeState.restoreProject).toHaveBeenCalledWith('older-project');
  });

  it('keeps selection and warns when one bulk restore result fails', async () => {
    mocks.storeState.restoreProject.mockResolvedValueOnce({ success: false, error: 'Project not found' });
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(<TrashScreen />);
    });

    renderer.act(() => { findPressableByLabel(tree, 'Select').props.onPress(); });
    renderer.act(() => { findPressableByLabel(tree, 'Select all').props.onPress(); });
    await renderer.act(async () => {
      await findPressableByLabel(tree, 'trash.restore').props.onPress();
    });

    expect(mocks.showToast).toHaveBeenCalledWith(expect.objectContaining({ tone: 'warning' }));
    expect(findPressableByLabel(tree, 'trash.deletePermanently')).toBeTruthy();
  });

  it('bulk purges selected items after confirming the alert', async () => {
    const alertSpy = vi.spyOn(Alert, 'alert');
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(<TrashScreen />);
    });

    renderer.act(() => { findPressableByLabel(tree, 'Select').props.onPress(); });
    renderer.act(() => { findPressableByLabel(tree, 'Select all').props.onPress(); });
    renderer.act(() => { findPressableByLabel(tree, 'trash.deletePermanently').props.onPress(); });

    const buttons = alertSpy.mock.calls[0]?.[2] ?? [];
    const confirmButton = buttons.find((button) => button.style === 'destructive');
    expect(confirmButton).toBeTruthy();
    await renderer.act(async () => {
      await confirmButton?.onPress?.();
    });

    expect(mocks.storeState.purgeTasks).toHaveBeenCalledWith(['recent-task']);
    expect(mocks.storeState.purgeProject).toHaveBeenCalledWith('older-project');
  });

  it('keeps selection and warns when one bulk purge result fails', async () => {
    mocks.storeState.purgeTasks.mockResolvedValueOnce({ success: false, error: 'Tasks not found' });
    const alertSpy = vi.spyOn(Alert, 'alert');
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(<TrashScreen />);
    });

    renderer.act(() => { findPressableByLabel(tree, 'Select').props.onPress(); });
    renderer.act(() => { findPressableByLabel(tree, 'Select all').props.onPress(); });
    renderer.act(() => { findPressableByLabel(tree, 'trash.deletePermanently').props.onPress(); });
    const buttons = alertSpy.mock.calls[0]?.[2] ?? [];
    const confirmButton = buttons.find((button) => button.style === 'destructive');
    await renderer.act(async () => {
      await confirmButton?.onPress?.();
    });

    expect(mocks.showToast).toHaveBeenCalledWith(expect.objectContaining({ tone: 'warning' }));
    expect(findPressableByLabel(tree, 'trash.deletePermanently')).toBeTruthy();
  });
});
