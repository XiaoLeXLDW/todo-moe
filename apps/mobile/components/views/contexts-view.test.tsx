import React from 'react';
import { ScrollView, TextInput } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { describe, expect, it, vi } from 'vitest';
import type { Task } from '@mindwtr/core';
import { ContextsView } from './contexts-view';
import ContextsScreen from '@/app/(drawer)/contexts';
import { openContextsScreen } from '@/lib/task-meta-navigation';

vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, left: 0, right: 0, bottom: 22 }),
}));

const now = '2026-06-11T00:00:00.000Z';

const makeTask = (id: string, title: string): Task => ({
  id,
  title,
  status: 'next',
  contexts: ['@work'],
  tags: [],
  createdAt: now,
  updatedAt: now,
} as Task);

const storeState = vi.hoisted(() => ({
  tasks: [] as Task[],
  projects: [],
  settings: { appearance: {}, taskSortBy: 'default' },
  updateTask: vi.fn(async () => undefined),
  deleteTask: vi.fn(async () => undefined),
  restoreTask: vi.fn(async () => undefined),
  batchMoveTasks: vi.fn(async () => undefined),
  batchDeleteTasks: vi.fn(async () => undefined),
  batchUpdateTasks: vi.fn(async () => undefined),
}));

vi.mock('@mindwtr/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@mindwtr/core')>();
  return {
    ...actual,
    shallow: Object.is,
    useTaskStore: (selector: (state: typeof storeState) => unknown) => selector(storeState),
  };
});

const route = vi.hoisted(() => ({ token: undefined as string | undefined }));
vi.mock('expo-router', () => ({
  useLocalSearchParams: () => route,
}));

vi.mock('../../contexts/language-context', () => ({
  useLanguage: () => ({ t: (key: string) => key }),
}));

vi.mock('../../contexts/theme-context', () => ({
  useTheme: () => ({ isDark: false }),
}));

vi.mock('@/contexts/toast-context', () => ({
  useToast: () => ({ showToast: vi.fn(), dismissToast: vi.fn() }),
}));

vi.mock('@/hooks/use-theme-colors', () => {
  // One object, like the real hook: rows compare `tc` by identity (#766).
  const themeColors = {
    bg: '#ffffff',
    border: '#d1d5db',
    cardBg: '#ffffff',
    filterBg: '#f8fafc',
    onTint: '#ffffff',
    secondaryText: '#64748b',
    taskItemBg: '#ffffff',
    text: '#0f172a',
    tint: '#2563eb',
  };
  return { useThemeColors: () => themeColors };
});

vi.mock('@/hooks/use-mobile-area-filter', () => ({
  useMobileAreaFilter: () => ({
    areaById: new Map(),
    resolvedAreaFilter: { included: [], excluded: [] },
    sortedAreas: [],
  }),
}));

vi.mock('@/lib/task-meta-navigation', () => ({
  openContextsScreen: vi.fn(),
  openProjectScreen: vi.fn(),
}));

vi.mock('../task-edit-modal', () => ({
  TaskEditModal: (props: any) => React.createElement('TaskEditModal', props),
}));

vi.mock('../token-picker-modal', () => ({
  TokenPickerModal: (props: any) => React.createElement('TokenPickerModal', props),
}));

const renderedTask = vi.hoisted(() => vi.fn());
vi.mock('../swipeable-task-item', () => ({
  SwipeableTaskItem: (props: any) => {
    renderedTask(props.task.id);
    return React.createElement('SwipeableTaskItem', props);
  },
}));

vi.mock('react-native-gesture-handler', () => ({
  GestureHandlerRootView: (props: any) => React.createElement('GestureHandlerRootView', props, props.children),
}));

vi.mock('lucide-react-native', () => ({
  X: () => null,
  CheckCircle2: (props: any) => React.createElement('CheckCircle2', props),
  Tag: (props: any) => React.createElement('Tag', props),
}));

vi.mock('react-native', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-native')>();
  return {
    ...actual,
    FlatList: ({ data = [], renderItem, keyExtractor, ListEmptyComponent, ...props }: any) => (
      React.createElement(
        'FlatList',
        props,
        data.length ? data.map((item: any, index: number) => (
          <React.Fragment key={keyExtractor?.(item, index) ?? item.id ?? index}>
            {renderItem?.({ item, index })}
          </React.Fragment>
        )) : ListEmptyComponent,
      )
    ),
  };
});

describe('ContextsView', () => {
  it('lets one tap clear an unmatched token and keeps chips and results tappable with the keyboard open', () => {
    route.token = '@missing';
    storeState.tasks = [makeTask('work', 'First')];
    let tree!: ReactTestRenderer;
    try {
      act(() => { tree = create(<ContextsView />); });
      const input = () => tree.root.findByType(TextInput);
      act(() => input().props.onChangeText('unknown'));
      act(() => tree.root.findByProps({ accessibilityLabel: 'common.clear' }).props.onPress());
      expect(input().props.value).toBe('');
      expect(tree.root.findAllByType(ScrollView).every(node => node.props.keyboardShouldPersistTaps === 'handled')).toBe(true);
      expect(tree.root.findByType('FlatList' as never).props.keyboardShouldPersistTaps).toBe('handled');
      act(() => tree.root.findByProps({ accessibilityLabel: 'Clear filters' }).props.onPress());
      expect(tree.root.findByType('SwipeableTaskItem' as never).props.task.id).toBe('work');
    } finally {
      route.token = undefined;
      act(() => tree?.unmount());
    }
  });

  it('filters the opening frame and routes repeated row chips through the current stack screen', () => {
    route.token = '@work';
    storeState.tasks = [makeTask('work', 'First'), { ...makeTask('home', 'Second'), contexts: ['@home'] }];
    renderedTask.mockClear();
    let tree!: ReactTestRenderer;
    try {
      act(() => { tree = create(<ContextsScreen />); });
      expect(renderedTask).toHaveBeenCalledWith('work');
      expect(renderedTask).not.toHaveBeenCalledWith('home');
      const row = () => tree.root.find(node => String(node.type) === 'SwipeableTaskItem');
      act(() => row().props.onContextPress('@home'));
      expect(openContextsScreen).toHaveBeenCalledWith('@home');
      expect(row().props.task.id).toBe('home');
      act(() => row().props.onTagPress('#focus'));
      expect(openContextsScreen).toHaveBeenCalledWith('#focus');
    } finally {
      route.token = undefined;
      act(() => tree?.unmount());
    }
  });

  // Rows carry the #766 memo boundary, which only holds while the screen hands
  // untouched rows the same references back.
  it('hands rows stable prop references across a re-render', async () => {
    storeState.tasks = [makeTask('task-1', 'First'), makeTask('task-2', 'Second')];

    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = create(<ContextsView />);
    });

    const rowProps = () => tree.root
      .findAll((node) => (node.type as unknown) === 'SwipeableTaskItem')
      .map((node) => node.props);
    const before = rowProps();
    expect(before).toHaveLength(2);
    expect(before[0].actions).toBe(before[1].actions);
    expect(before[0].onContextPress).toBe(before[1].onContextPress);

    await act(async () => {
      tree.update(<ContextsView />);
    });

    const after = rowProps();
    expect(after[1].task).toBe(before[1].task);
    expect(after[1].actions).toBe(before[1].actions);
    expect(after[1].tc).toBe(before[1].tc);
    expect(after[1].onContextPress).toBe(before[1].onContextPress);
    expect(after[1].onTagPress).toBe(before[1].onTagPress);
  });
});
