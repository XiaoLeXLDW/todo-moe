import React from 'react';
import { GestureDetector, Swipeable } from 'react-native-gesture-handler';
import { Pressable, ScrollView, TextInput } from 'react-native';
import { NavigationContext } from '@react-navigation/core';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPendingSave, setStorageAdapter, useTaskStore, type Task } from '@mindwtr/core';

import type { ToastOptions } from '@/contexts/toast-context';
import { BoardView } from './board-view';

const { closeSwipe, showToast, openTaskScreen } = vi.hoisted(() => ({
  closeSwipe: vi.fn(),
  showToast: vi.fn<(options: ToastOptions) => void>(),
  openTaskScreen: vi.fn(),
}));

vi.mock('@mindwtr/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@mindwtr/core')>();
  const store = actual.useTaskStore;
  // Let the mobile renderer subscribe with its own copy of React, keeping the real store actions.
  const useStore = (select: (state: ReturnType<typeof store.getState>) => unknown) =>
    select(React.useSyncExternalStore(store.subscribe, store.getState));
  return { ...actual, useTaskStore: Object.assign(useStore, store) };
});
vi.mock('@/contexts/language-context', () => ({ useLanguage: () => ({ t: (key: string) => key }) }));
const back = vi.hoisted(() => vi.fn((_handler: () => boolean) => ({ remove: vi.fn() })));
vi.mock('@/lib/hardware-back', () => ({ addHardwareBackPressListener: back }));
vi.mock('@/contexts/toast-context', () => ({ TASK_UNDO_TOAST_KEY: 'task-undo', useToast: () => ({ showToast }) }));
vi.mock('@/hooks/use-reduced-motion', () => ({ useReducedMotion: () => false }));
vi.mock('@/hooks/use-theme-colors', () => ({ useThemeColors: () => ({}) }));
vi.mock('@/lib/task-meta-navigation', () => ({ openTaskScreen, openContextsScreen: vi.fn(), openProjectScreen: vi.fn() }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));
vi.mock('../task-edit-modal', () => ({ TaskEditModal: () => null }));
vi.mock('../app-pressable', async () => ({ AppPressable: (await import('react-native')).Pressable }));
vi.mock('react-native-gesture-handler', () => {
  const gesture = () => ({
    activateAfterLongPress: vi.fn().mockReturnThis(), activeOffsetY: vi.fn().mockReturnThis(),
    failOffsetX: vi.fn().mockReturnThis(), onStart: vi.fn().mockReturnThis(),
    onUpdate: vi.fn().mockReturnThis(), onEnd: vi.fn().mockReturnThis(),
  });
  const animated = { addListener: vi.fn(), removeListener: vi.fn(), interpolate: () => 1 };
  type RenderSide = (progress: typeof animated, dragX: typeof animated) => React.ReactNode;
  return {
    Gesture: { Pan: gesture, Tap: gesture, Race: (...gestures: unknown[]) => gestures },
    GestureDetector: ({ children }: React.PropsWithChildren) => children,
    Swipeable: ({ children, ref, renderLeftActions, renderRightActions }: React.PropsWithChildren<{
      ref?: React.Ref<Pick<Swipeable, 'close'>>;
      renderLeftActions?: RenderSide;
      renderRightActions?: RenderSide;
    }>) => {
      React.useImperativeHandle(ref, () => ({ close: closeSwipe }));
      return <>{renderLeftActions?.(animated, animated)}{renderRightActions?.(animated, animated)}{children}</>;
    },
  };
});

const original: Task = {
  id: 'original', title: 'Water plants', status: 'waiting', recurrence: 'weekly', tags: [], contexts: [],
  createdAt: '2026-06-01T00:00:00Z', updatedAt: '2026-06-01T00:00:00Z',
};
let board: ReactTestRenderer;

// RNGH first emits the direction-specific callback, then the general open callback.
function swipeCard(direction: 'left' | 'right', finish = true) {
  const { props } = board.root.findByType(Swipeable);
  const side = direction === 'left' ? 'right' : 'left';
  props.onSwipeableOpenStartDrag?.(side);
  if (!finish || !(side === 'right' ? props.renderRightActions : props.renderLeftActions)) {
    props.onSwipeableWillClose?.(side);
    props.onSwipeableClose?.(side);
    return;
  }
  props.onSwipeableWillOpen?.(side);
  if (side === 'right') props.onSwipeableRightOpen?.();
  else props.onSwipeableLeftOpen?.();
  props.onSwipeableOpen?.(side);
}

function button(label: string) {
  const match = board.root.findAllByType(Pressable).find(row => row.props.accessibilityLabel === label);
  if (!match) throw new Error(`Missing board action: ${label}`);
  return match.props.onPress;
}

function dragCard(translationY: number, success: boolean) {
  const [pan] = board.root.findByType(GestureDetector).props.gesture;
  const event = { absoluteY: 300, translationY };
  pan.onStart.mock.lastCall[0]();
  pan.onUpdate.mock.lastCall[0](event);
  pan.onEnd.mock.lastCall[0](event, success);
}

describe('board card actions', () => {
  beforeEach(async () => {
    vi.stubGlobal('React', React);
    vi.clearAllMocks();
    closeSwipe.mockReset();
    useTaskStore.setState(useTaskStore.getInitialState(), true);
    setStorageAdapter({
      getData: async () => ({ tasks: [original], projects: [], sections: [], areas: [], settings: {} }),
      saveData: async () => {},
    });
    await useTaskStore.getState().fetchData();
    act(() => { board = create(<BoardView />); });
  });
  afterEach(async () => {
    act(() => board?.unmount());
    await flushPendingSave();
    vi.unstubAllGlobals();
  });

  it('offers exactly one recovery action when a search hides every card', () => {
    act(() => board.root.findByType(TextInput).props.onChangeText('no match'));
    expect(board.root.findAllByType(Swipeable)).toHaveLength(0);
    expect(board.root.findAllByType(Pressable).filter(node => node.props.accessibilityLabel === 'Clear filters')).toHaveLength(1);
    act(() => button('Clear filters')());
    expect(board.root.findAllByType(Swipeable)).toHaveLength(1);
    expect(board.root.findByType(TextInput).props.value).toBe('');
  });

  it('bounds the chip panel in a scroll view and closes it on focused Android Back', () => {
    const focused = vi.fn(() => false);
    act(() => board.update(<NavigationContext.Provider value={{ isFocused: focused } as never}><BoardView /></NavigationContext.Provider>));
    const toggle = () => board.root.findAllByType(Pressable).find(node => typeof node.props.accessibilityState?.expanded === 'boolean')!;
    act(() => toggle().props.onPress());
    expect(board.root.findAllByType(ScrollView).some(node => node.props.keyboardShouldPersistTaps === 'handled')).toBe(true);
    const handler = back.mock.lastCall![0];
    act(() => { expect(handler()).toBe(false); });
    expect(toggle().props.accessibilityState.expanded).toBe(true);
    focused.mockReturnValue(true);
    act(() => { expect(handler()).toBe(true); });
    expect(toggle().props.accessibilityState.expanded).toBe(false);
  });

  it.each(['right', 'left'] as const)('a finger swipe to the %s never changes tasks or opens a copy', async (direction) => {
    const tasks = useTaskStore.getState().tasks;
    await act(async () => swipeCard(direction));
    expect(useTaskStore.getState().tasks).toBe(tasks);
    expect(openTaskScreen).not.toHaveBeenCalled();
    expect(showToast).not.toHaveBeenCalled();
  });

  it('cancelling the reveal keeps the card intact and only a left swipe has action buttons', async () => {
    const tasks = useTaskStore.getState().tasks;
    await act(async () => swipeCard('left', false));
    expect(useTaskStore.getState().tasks).toBe(tasks);
    expect(board.root.findByType(Swipeable).props.renderLeftActions).toBeUndefined();
    expect(button('taskEdit.duplicateTask')).toBeTypeOf('function');
    expect(button('board.delete')).toBeTypeOf('function');
  });

  it('pressing duplicate twice while pending opens a single new copy and preserves the original', async () => {
    const source = useTaskStore.getState().tasks[0];
    await act(async () => swipeCard('left'));
    const duplicate = button('taskEdit.duplicateTask');
    const remove = button('board.delete');
    await act(async () => { duplicate(); duplicate(); remove(); });
    const { tasks } = useTaskStore.getState();
    expect(tasks).toHaveLength(2);
    expect(tasks).toContainEqual(source);
    const copy = tasks.find(task => task.id !== source.id)!;
    expect(copy.title).toBe(source.title);
    expect(openTaskScreen).toHaveBeenCalledExactlyOnceWith(copy.id, source.projectId, 'task');
    expect(showToast).not.toHaveBeenCalled();
  });

  it('starts the store operation before closing the action panel even if the animation fails', async () => {
    let copiesAtClose = 0;
    closeSwipe.mockImplementationOnce(() => {
      copiesAtClose = useTaskStore.getState().tasks.filter(task => task.id !== original.id).length;
      throw new Error('Native row detached');
    });
    await act(async () => button('taskEdit.duplicateTask')());
    expect(copiesAtClose).toBe(1);
    expect(openTaskScreen).toHaveBeenCalledTimes(1);
  });

  it('soft-delete has an undo that restores the same recurring task and status', async () => {
    const [source] = useTaskStore.getState().tasks;
    await act(async () => button('board.delete')());
    expect(useTaskStore.getState().tasks).toHaveLength(0);
    const toast = showToast.mock.lastCall?.[0];
    expect(toast).toMatchObject({ replaceKey: 'task-undo', actionLabel: 'Undo' });
    await act(async () => toast?.onAction?.());
    expect(useTaskStore.getState().tasks).toMatchObject([{
      id: source.id, status: source.status, recurrence: source.recurrence,
    }]);
    expect(openTaskScreen).not.toHaveBeenCalled();
  });

  it.each(['permanent deletion', 'a later soft deletion', 'another deletion in the same millisecond'])('an old undo preserves %s', async (change) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-06-01T12:00:00Z'));
      await act(async () => button('board.delete')());
      const undo = showToast.mock.lastCall![0].onAction!;
      if (change !== 'another deletion in the same millisecond') {
        vi.setSystemTime(new Date('2026-06-01T12:00:01Z'));
      }
      await act(async () => {
        const store = useTaskStore.getState();
        if (change === 'permanent deletion') {
          await store.purgeTask(original.id);
        } else {
          await store.restoreTasks([original.id]);
          await store.deleteTask(original.id);
        }
      });
      const latestDeletion = useTaskStore.getState()._tasksById.get(original.id);
      await act(async () => undo());
      expect(useTaskStore.getState().tasks).toHaveLength(0);
      expect(useTaskStore.getState()._tasksById.get(original.id)).toEqual(latestDeletion);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each(['same', 'different'])('a late result preserves the newer undo for the %s task', async (which) => {
    const { deleteTask, restoreTasks } = useTaskStore.getState();
    let release!: () => void;
    const receipt = new Promise<void>((resolve) => { release = resolve; });
    const delayedFirstDelete = vi.fn(deleteTask).mockImplementationOnce(async (id) => {
      const result = await deleteTask(id);
      await receipt;
      return result;
    });
    act(() => useTaskStore.setState({ deleteTask: delayedFirstDelete }));
    try {
      act(() => button('board.delete')());
      expect(useTaskStore.getState().tasks).toHaveLength(0);
      await act(async () => {
        if (which === 'same') await restoreTasks([original.id]);
        else await useTaskStore.getState().addTask('Read book');
      });
      const [newerTask] = useTaskStore.getState().tasks;
      await act(async () => button('board.delete')());
      const newerUndo = showToast.mock.lastCall![0].onAction!;
      await act(async () => release());
      expect(showToast).toHaveBeenCalledTimes(1);
      expect(useTaskStore.getState().tasks).toHaveLength(0);
      await act(async () => newerUndo());
      expect(useTaskStore.getState().tasks).toMatchObject([{ id: newerTask.id, title: newerTask.title }]);
    } finally {
      release();
      act(() => useTaskStore.setState({ deleteTask }));
    }
  });

  it('a stale card cannot take ownership of a task already in Trash', async () => {
    const staleRemove = button('board.delete');
    await act(async () => { await useTaskStore.getState().deleteTask(original.id); });
    const deletion = useTaskStore.getState()._tasksById.get(original.id);
    await act(async () => staleRemove());
    expect(showToast).not.toHaveBeenCalled();
    expect(useTaskStore.getState()._tasksById.get(original.id)).toEqual(deletion);
  });

  it('undo keeps unrelated changes to the same soft-deleted task', async () => {
    const { recurrence } = useTaskStore.getState().tasks[0];
    await act(async () => button('board.delete')());
    const undo = showToast.mock.lastCall![0].onAction!;
    await act(async () => { await useTaskStore.getState().updateTask(original.id, { title: 'Updated title' }); });
    await act(async () => undo());
    expect(useTaskStore.getState().tasks).toMatchObject([{
      id: original.id, title: 'Updated title', recurrence, status: 'waiting',
    }]);
  });

  it('a rejected delete offers no undo and leaves the action available for retry', async () => {
    const { deleteTask } = useTaskStore.getState();
    const failOnce = vi.fn(deleteTask).mockResolvedValueOnce({ success: false, error: 'Storage unavailable' });
    act(() => useTaskStore.setState({ deleteTask: failOnce }));
    try {
      await act(async () => button('board.delete')());
      expect(showToast.mock.lastCall?.[0]).toMatchObject({ message: 'Storage unavailable', tone: 'error' });
      expect(showToast.mock.lastCall?.[0].onAction).toBeUndefined();
      expect(useTaskStore.getState().tasks).toMatchObject([{ id: original.id }]);
      await act(async () => button('board.delete')());
      expect(useTaskStore.getState().tasks).toHaveLength(0);
      expect(showToast.mock.lastCall?.[0].actionLabel).toBe('Undo');
    } finally {
      act(() => useTaskStore.setState({ deleteTask }));
    }
  });

  it('surfaces a failed undo and keeps the deleted task out of the board', async () => {
    const { restoreTask } = useTaskStore.getState();
    act(() => useTaskStore.setState({ restoreTask: async () => { throw new Error('Restore unavailable'); } }));
    try {
      await act(async () => button('board.delete')());
      const toast = showToast.mock.lastCall?.[0];
      expect(toast?.onAction).toBeTypeOf('function');
      await act(async () => toast?.onAction?.());
      expect(showToast.mock.lastCall?.[0]).toMatchObject({ tone: 'error', message: 'Restore unavailable' });
      expect(useTaskStore.getState().tasks).toHaveLength(0);
    } finally {
      act(() => useTaskStore.setState({ restoreTask }));
    }
  });

  it.each([true, false])('a vertical drag changes status only when it ends successfully (%s)', async (success) => {
    await act(async () => dragCard(72, success));
    expect(useTaskStore.getState().tasks).toMatchObject([{
      id: original.id, status: success ? 'someday' : 'waiting',
    }]);
    expect(openTaskScreen).not.toHaveBeenCalled();
    expect(showToast).not.toHaveBeenCalled();
  });
});
