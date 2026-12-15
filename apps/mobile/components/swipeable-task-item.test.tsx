import React from 'react';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import renderer from 'react-test-renderer';
import { AccessibilityInfo, Alert, Platform, Pressable } from 'react-native';
import type { AppData, Project, Task, TaskStatus } from '@mindwtr/core';

import { SwipeableTaskItem, readTaskRowRenderCount, type TaskRowActions } from './swipeable-task-item';
import { MoeSwipeActionsTrack } from '@/moe/MoeSwipeActionsTrack';
import { customTheme } from '@/moe/themes';
import { expectSwipeButtonContrast } from '@/tests/swipe-button-contrast';
import { MoeCheckButton } from '../moe/MoeCheckButton';
import { MoeCompletionCheck } from '../moe/MoeCompletionCheck';
import { MoeChecklistProgress } from '../moe/MoeChecklistProgress';
import { subscribeListCompleted } from '../moe/completion';
import { ToastProvider } from '../contexts/toast-context';
import { AppPressable } from './app-pressable';
import { SwipeableTaskItemStatusMenu } from './swipeable-task-item/SwipeableTaskItemStatusMenu';

const promptPreference = vi.hoisted(() => ({ enabled: false }));
const toastMode = vi.hoisted(() => ({ realProvider: false, readStore: undefined as (() => unknown) | undefined }));
vi.mock('react-native', async (importOriginal) => {
  const actual = await importOriginal() as any;
  return {
    ...actual,
    AccessibilityInfo: { ...actual.AccessibilityInfo, announceForAccessibility: vi.fn(), getRecommendedTimeoutMillis: vi.fn(async (ms: number) => ms) },
    Easing: { ...actual.Easing, out: (value: unknown) => value, quad: 'quad', cubic: 'cubic' },
  };
});
vi.mock('../moe/preferences', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../moe/preferences')>();
  return { ...actual, getMoePreferences: () => ({ ...actual.getMoePreferences(), nextActionPrompt: promptPreference.enabled }) };
});

const { addTask, updateTask, restoreTask, undoTaskCompletion, showToast, getChecklistProgress, getTaskAgeLabel, getTaskStaleness, safeFormatDate, safeParseDate, storeState } = vi.hoisted(() => ({
  addTask: vi.fn(),
  updateTask: vi.fn(),
  restoreTask: vi.fn(),
  undoTaskCompletion: vi.fn(),
  showToast: vi.fn(),
  getChecklistProgress: vi.fn((_value: any): any => null),
  getTaskAgeLabel: vi.fn(() => '3 weeks old'),
  getTaskStaleness: vi.fn(() => 'stale'),
  safeFormatDate: vi.fn((_value: unknown, formatStr: string): string => (
    formatStr === 'Pp' ? 'May 12, 2026, 8:30 AM' : ''
  )),
  safeParseDate: vi.fn((value?: string | null) => (value ? new Date(value) : null)),
  storeState: {
    addTask: vi.fn(),
    updateTask: vi.fn(),
    updateProject: vi.fn(),
    restoreTask: vi.fn(),
    projects: [] as any[],
    _allProjects: [] as any[],
    _sectionsById: new Map<string, any>(),
    areas: [] as any[],
    settings: { features: {}, appearance: {} },
    getDerivedState: () => ({ focusedCount: 0 }),
    getFocusedCount: () => 0,
    getFocusStarAction: (task: any) => (
      task.isFocusedToday
        ? { isFocused: true, canToggle: true, blockedReason: null, labelKey: 'agenda.removeFromFocus', patch: { isFocusedToday: false } }
        : { isFocused: false, canToggle: true, blockedReason: null, labelKey: 'agenda.addToFocus', patch: { isFocusedToday: true } }
    ),
    tasks: [] as any[],
    _allTasks: [] as any[],
    _tasksById: new Map<string, any>(),
  },
}));
const hapticsMocks = vi.hoisted(() => ({
  impactAsync: vi.fn().mockResolvedValue(undefined),
  notificationAsync: vi.fn().mockResolvedValue(undefined),
  selectionAsync: vi.fn().mockResolvedValue(undefined),
}));
const translate = vi.hoisted(() => {
  const labels: Record<string, string> = {
    'common.cancel': 'Cancel',
    'common.delete': 'Delete',
    'common.done': 'Done',
    'common.edit': 'Edit',
    'common.notice': 'Notice',
    'common.skip': 'Skip',
    'common.undo': 'Undo',
    'task.undoExpired': 'This task changed after completion. Undo is no longer available.',
    'agenda.addToFocus': 'Add to focus',
    'agenda.removeFromFocus': 'Remove from focus',
    'list.taskDeleted': 'Task deleted',
    'list.done': 'Completed',
    'task.cancelled': 'Cancelled',
    'status.inbox': 'Inbox',
    'status.done': 'Done',
    'status.next': 'Next',
    'status.waiting': 'Waiting',
    'status.someday': 'Someday',
    'status.reference': 'Reference',
    'taskStatus.changeStatus': 'Change Status',
    'projects.nextActionPromptTitle': "What's the next action?",
    'projects.nextActionPromptDesc': 'Choose or add the next action for {{project}}.',
    'projects.nextActionPromptChooseExisting': 'Choose an existing task',
    'projects.nextActionPromptAddNew': 'Add a new next action',
    'projects.nextActionPromptPlaceholder': 'New next action...',
    'projects.nextActionPromptAddButton': 'Add next action',
    'projects.nextActionPromptComplete': 'Complete project',
    'task.aria.delete': 'Delete task',
    'task.aria.actionsHint': 'Double-tap to edit task details. More actions are available in the accessibility actions menu.',
    'task.aria.selectionHint': 'Double-tap to toggle task selection.',
    'task.aria.openProject': 'Open project {name}',
    'task.aria.openContext': 'Open context {name}',
    'task.aria.openTag': 'Open tag {name}',
    'task.aria.action': '{action} action',
    'task.aria.changeStatus': 'Change status. Current status: {status}',
    'task.aria.changeStatusHint': 'Double-tap to open status menu',
    'task.select': 'Select task',
    'task.deselect': 'Deselect task',
    'taskEdit.statusLabel': 'Status',
    'taskEdit.priorityLabel': 'Priority',
    'priority.low': 'Low',
    'priority.medium': 'Medium',
    'priority.high': 'High',
    'priority.urgent': 'Urgent',
    'taskEdit.dueDateLabel': 'Due',
    'task.deleteConfirmBody': 'Move this task to Trash?',
    'taskEdit.recurrenceLabel': 'Recurrence',
    'taskEdit.startDateLabel': 'Start',
    'taskEdit.checklist': 'Checklist',
    'recurrence.daily': 'Daily',
    'recurrence.repeatEvery': 'Repeat every',
    'recurrence.dayUnit': 'day(s)',
  };
  const translator = ((key: string) => translator.overrides[key] ?? labels[key] ?? key) as (
    ((key: string) => string) & { overrides: Record<string, string> }
  );
  translator.overrides = {};
  return translator;
});

vi.mock('@mindwtr/core', async (importOriginal) => {
  const { mockCore } = await import('../test-support/mock-core');
  storeState.addTask = addTask;
  storeState.updateTask = updateTask;
  storeState.restoreTask = restoreTask;
  // Only display formatters are doubled, so rendered text stays deterministic.
  // Everything else is real core on purpose: the stubs this replaced included a
  // `getTaskDateCoherenceIssues` hardcoded to one fixture's dates.
  return mockCore(importOriginal, () => toastMode.readStore?.() ?? storeState, {
    getChecklistProgress,
    getTaskAgeLabel,
    getTaskStaleness,
    safeFormatDate,
    safeParseDate,
    undoTaskCompletion,
  });
});

vi.mock('../contexts/language-context', () => ({
  useLanguage: () => ({
    language: 'en',
    t: translate,
  }),
}));

vi.mock('@/contexts/language-context', () => ({
  useLanguage: () => ({
    language: 'en',
    t: translate,
  }),
}));

vi.mock('react-native-gesture-handler', () => ({
  Swipeable: ({ renderLeftActions, renderRightActions, children, ...props }: any) => {
    const animated = { addListener: vi.fn(), removeListener: vi.fn(), interpolate: (config: unknown) => ({ config }) };
    return React.createElement(
      'Swipeable',
      props,
      renderLeftActions ? renderLeftActions(animated, animated) : null,
      renderRightActions ? renderRightActions(animated, animated) : null,
      children
    );
  },
}));

vi.mock('expo-haptics', () => ({
  ImpactFeedbackStyle: {
    Light: 'light',
    Medium: 'medium',
    Heavy: 'heavy',
    Rigid: 'rigid',
  },
  NotificationFeedbackType: {
    Success: 'success',
    Warning: 'warning',
  },
  impactAsync: hapticsMocks.impactAsync,
  notificationAsync: hapticsMocks.notificationAsync,
  selectionAsync: hapticsMocks.selectionAsync,
}));

vi.mock('@react-navigation/native', async () => {
  const ReactModule = await import('react');
  return { NavigationContext: ReactModule.createContext(undefined) };
});

vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

vi.mock('../hooks/use-theme-colors', () => ({
  useThemeColors: () => ({
    success: '#16a34a', warning: '#d97706', danger: '#dc2626', tint: '#2563eb',
    cardBg: '#ffffff', border: '#d1d5db', text: '#111827', secondaryText: '#6b7280', bg: '#f9fafb',
  }),
}));

vi.mock('@/lib/app-log', () => ({ logError: vi.fn() }));

vi.mock('./completed-at-picker', () => ({
  CompletedAtPicker: (props: any) => React.createElement('CompletedAtPicker', props),
}));

vi.mock('expo-linking', () => ({
  openURL: vi.fn(),
}));

vi.mock('@react-native-community/datetimepicker', () => ({
  __esModule: true,
  default: () => null,
}));

vi.mock('expo-clipboard', () => ({
  setStringAsync: vi.fn(async () => {}),
}));

vi.mock('@/lib/task-meta-navigation', () => ({
  openProjectScreen: vi.fn(),
  openTaskScreen: vi.fn(),
}));

vi.mock('../contexts/toast-context', async (importOriginal) => {
  const actual = await importOriginal() as any;
  return {
    ...actual,
    useToast: () => toastMode.realProvider
      ? actual.useToast()
      : { showToast, dismissToast: vi.fn() },
  };
});

vi.mock('../hooks/use-theme-tokens', () => ({
  useThemeTokens: () => ({
    isMaterial: false,
    shape: { large: 16 },
    state: { rippleColor: undefined, stateLayerColor: () => 'transparent' },
  }),
}));

vi.mock('lucide-react-native', () => ({
  ArrowLeft: (props: any) => React.createElement('ArrowLeft', props),
  BookOpen: (props: any) => React.createElement('BookOpen', props),
  CalendarDays: (props: any) => React.createElement('CalendarDays', props),
  Folder: (props: any) => React.createElement('Folder', props),
  Inbox: (props: any) => React.createElement('Inbox', props),
  X: (props: any) => React.createElement('X', props),
  Zap: (props: any) => React.createElement('Zap', props),
  ArrowRight: (props: any) => React.createElement('ArrowRight', props),
  Check: (props: any) => React.createElement('Check', props),
  ChevronDown: (props: any) => React.createElement('ChevronDown', props),
  CircleDot: (props: any) => React.createElement('CircleDot', props),
  History: (props: any) => React.createElement('History', props),
  Hourglass: (props: any) => React.createElement('Hourglass', props),
  ListChecks: (props: any) => React.createElement('ListChecks', props),
  MoreHorizontal: (props: any) => React.createElement('MoreHorizontal', props),
  Pencil: (props: any) => React.createElement('Pencil', props),
  Repeat: (props: any) => React.createElement('Repeat', props),
  RotateCcw: (props: any) => React.createElement('RotateCcw', props),
  Star: (props: any) => React.createElement('Star', props),
  Trash2: (props: any) => React.createElement('Trash2', props),
}));

describe('SwipeableTaskItem', () => {
  const revealActions = (tree: renderer.ReactTestRenderer) => {
    renderer.act(() => tree.root.findByType('Swipeable' as never).props.onSwipeableOpenStartDrag('right'));
  };
  const flattenText = (value: unknown): string => {
    if (typeof value === 'string' || typeof value === 'number') return String(value);
    if (Array.isArray(value)) return value.map((item) => flattenText(item)).join('');
    if (value && typeof value === 'object') {
      const item = value as { children?: unknown; props?: { children?: unknown } };
      return flattenText(item.props?.children ?? item.children);
    }
    return '';
  };

  const hasText = (tree: renderer.ReactTestRenderer, text: string) =>
    tree.root.findAll((node) => flattenText(node.props?.children).includes(text)).length > 0;

  const flattenStyle = (style: unknown): Record<string, unknown> => {
    if (Array.isArray(style)) return Object.assign({}, ...style.map(flattenStyle));
    return style && typeof style === 'object' ? style as Record<string, unknown> : {};
  };

  const getTextColor = (tree: renderer.ReactTestRenderer, text: string) => {
    const matches = tree.root.findAll((node) => (
      flattenText(node.props?.children) === text && node.props?.style
    ));
    const node = matches[matches.length - 1];
    return flattenStyle(node?.props.style).color;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    toastMode.realProvider = false;
    promptPreference.enabled = false;
    translate.overrides = {};
    storeState.projects = [];
    storeState._allProjects = [];
    storeState._sectionsById = new Map();
    storeState.areas = [];
    storeState.settings = { features: {}, appearance: {} };
    storeState.tasks = [];
    storeState._allTasks = [];
    storeState._tasksById = new Map();
    addTask.mockResolvedValue({ success: true, id: 'created-task' });
    updateTask.mockResolvedValue({ success: true });
    restoreTask.mockResolvedValue({ success: true });
    undoTaskCompletion.mockResolvedValue(undefined);
    getTaskAgeLabel.mockReturnValue('3 weeks old');
    getTaskStaleness.mockReturnValue('stale');
    getChecklistProgress.mockReturnValue(null);
    safeFormatDate.mockImplementation((_value: unknown, formatStr: string) => (
      formatStr === 'Pp' ? 'May 12, 2026, 8:30 AM' : ''
    ));
    safeParseDate.mockImplementation((value?: string | null) => (value ? new Date(value) : null));
  });

  it('keeps inbox row titles width-constrained without the focus toggle', () => {
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <SwipeableTaskItem
          task={{
            id: 'task-1',
            title: 'Do laundry',
            status: 'inbox',
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          } as any}
          isDark={false}
          tc={{
            taskItemBg: '#111111',
            border: '#222222',
            text: '#ffffff',
            secondaryText: '#999999',
            tint: '#3b82f6',
            warning: '#f59e0b',
          } as any}
          onPress={vi.fn()}
          onStatusChange={vi.fn()}
          onDelete={vi.fn()}
          statusBadgeAsIcon
        />
      );
    });

    const title = tree.root.findAll((node) => (
      flattenText(node.props?.children) === 'Do laundry' && node.props?.style
    )).at(-1);

    expect(title).toBeTruthy();
    expect(flattenStyle(title?.props.style)).toEqual(expect.objectContaining({
      flex: 1,
      minWidth: 0,
    }));
  });

  it('submits completion immediately, rejects duplicate taps, and preserves retry after a failed write', async () => {
    let finish!: (result: unknown) => void;
    const onStatusChange = vi.fn(() => new Promise((resolve) => { finish = resolve; }));
    const task = { id: 'moe-rapid', title: '立即完成', projectId: 'moe-list', status: 'next', createdAt: '2026-01-01', updatedAt: '2026-01-01' };
    storeState._allTasks = [task];
    storeState._allProjects = [{ id: 'moe-list', title: '清单', status: 'active' }];
    const celebration = vi.fn();
    const unsubscribe = subscribeListCompleted(celebration);
    let tree!: renderer.ReactTestRenderer;
    await renderer.act(async () => {
      tree = renderer.create(<SwipeableTaskItem task={task as any} isDark={false}
        tc={{ taskItemBg: '#fff', border: '#aaa', text: '#111', secondaryText: '#555', tint: '#345', success: '#173', onTint: '#fff' } as any}
        onPress={vi.fn()} onStatusChange={onStatusChange} onDelete={vi.fn()} />);
    });
    const press = () => tree.root.findByType(MoeCheckButton).props.onPress();
    renderer.act(() => { press(); press(); });
    expect(onStatusChange).toHaveBeenCalledExactlyOnceWith('done');
    expect(hapticsMocks.impactAsync).toHaveBeenCalledExactlyOnceWith('rigid');
    expect(hapticsMocks.notificationAsync).not.toHaveBeenCalled();
    expect(tree.root.findByType(MoeCheckButton).props.disabled).toBe(true);
    expect(celebration).not.toHaveBeenCalled();
    await renderer.act(async () => { finish({ success: false, error: 'disk full' }); });
    expect(hapticsMocks.notificationAsync).not.toHaveBeenCalled();
    expect(tree.root.findByType(MoeCheckButton).props.checked).toBe(false);
    expect(tree.root.findByType(MoeCheckButton).props.disabled).toBe(false);
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ tone: 'error', message: 'disk full' }));
    renderer.act(() => { press(); });
    expect(onStatusChange).toHaveBeenCalledTimes(2);
    await renderer.act(async () => {
      storeState._allTasks = [{ ...task, status: 'done' }];
      finish({ success: true });
    });
    expect(celebration).toHaveBeenCalledTimes(1);
    expect(hapticsMocks.impactAsync).toHaveBeenCalledTimes(2);
    expect(hapticsMocks.notificationAsync).toHaveBeenCalledExactlyOnceWith('success');
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ actionLabel: 'Undo' }));
    unsubscribe();
    renderer.act(() => tree.unmount());
  });

  it.each([false, true])('hands a FLUID confirmation to the actual next UUID and guards rapid taps (final step %s)', async finalStep => {
    const core = await vi.importActual<typeof import('@mindwtr/core')>('@mindwtr/core');
    const store = core.useTaskStore;
    const original = store.getState();
    const adapter = core.getStorageAdapter();
    const started = '2026-12-15T10:00:00.000Z';
    const parent: Task = {
      id: 'backup', title: 'Check backups', status: 'next', createdAt: started, updatedAt: started,
      recurrence: { rule: 'daily', strategy: 'fluid', rrule: 'FREQ=DAILY;INTERVAL=3' }, dueDate: '2026-12-17',
      taskMode: 'list', tags: [], contexts: [],
      checklist: ['Copy', 'Inspect', 'Verify'].map((title, i) => ({ id: title, title, isCompleted: i !== 2 })),
    };
    vi.useFakeTimers();
    vi.setSystemTime(new Date(started));
    let tree: renderer.ReactTestRenderer | undefined;
    const status = vi.fn((id: string, status: TaskStatus) => store.getState().updateTask(id, { status }, { captureUpdatedTask: true }));
    function Upcoming() {
      const current = React.useSyncExternalStore(store.subscribe, store.getState);
      const active = current.tasks.find(task => task.status === 'next')!;
      return <SwipeableTaskItem key={active.id} task={active} isDark={false} tc={customTheme('#2563eb', false)}
        onStatusChange={next => status(active.id, next)} />;
    }
    try {
      core.setStorageAdapter({
        getData: async () => ({ tasks: [], projects: [], sections: [], areas: [], settings: {} }),
        saveData: async () => {},
      });
      store.setState({ _allTasks: [parent] });
      toastMode.readStore = store.getState;
      getChecklistProgress.mockImplementation(core.getChecklistProgress);
      renderer.act(() => { tree = renderer.create(<Upcoming />); });
      const button = () => tree!.root.findByType(MoeCheckButton);
      const progress = () => tree!.root.findByType(MoeChecklistProgress).props.progress;
      expect(button().props.checkExit().initialValues.opacity).toBe(0);
      if (finalStep) {
        renderer.act(() => tree!.root.findByType(MoeChecklistProgress).props.onPress());
        renderer.act(() => tree!.root.find(node => node.props.accessibilityLabel === 'Verify').props.onPress());
        await renderer.act(async () => { await vi.advanceTimersByTimeAsync(48); });
      } else {
        await renderer.act(async () => { button().props.onPress(); });
      }
      const next = store.getState().tasks.find(task => task.status === 'next')!;
      expect(next.id).not.toBe(parent.id);
      expect(next.dueDate).toBe('2026-12-18');
      expect(next.checklist!.every(item => !item.isCompleted)).toBe(true);
      expect(button().props.disabled).toBe(true);
      expect(button().findByType(MoeCompletionCheck).props.releasing).toBe(false);
      if (finalStep) expect(progress()).toMatchObject({ completed: 3, total: 3 });
      expect(showToast).toHaveBeenCalledWith(expect.objectContaining({
        message: expect.stringContaining('Next: Dec 18'), actionLabel: 'Undo',
      }));
      await renderer.act(async () => { await vi.advanceTimersByTimeAsync(140); });
      expect(button().findByType(MoeCompletionCheck).props.releasing).toBe(true);
      expect(progress()).toMatchObject({ completed: 0, total: 3 });
      await renderer.act(async () => {
        for (let tap = 0; tap < 6; tap++) button().props.onPress();
      });
      expect(status).toHaveBeenCalledTimes(finalStep ? 0 : 1);
      expect(store.getState().tasks).toHaveLength(2);
      await renderer.act(async () => { await vi.advanceTimersByTimeAsync(120); });
      expect(button().props.disabled).toBe(false);
      expect(button().findAllByType(MoeCompletionCheck)).toHaveLength(0);
      await renderer.act(async () => { button().props.onPress(); });
      expect(store.getState().tasks).toHaveLength(3);
      await renderer.act(async () => { await vi.advanceTimersByTimeAsync(260); });
    } finally {
      renderer.act(() => tree?.unmount());
      toastMode.readStore = undefined;
      await core.flushPendingSave();
      core.resetForTests();
      core.setStorageAdapter(adapter);
      store.setState(original, true);
      vi.useRealTimers();
    }
  });

  it('requires a deliberate horizontal drag before opening swipe actions', () => {
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <SwipeableTaskItem
          task={{
            id: 'task-1',
            title: 'Pay rent',
            status: 'inbox',
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          } as any}
          isDark={false}
          tc={{
            taskItemBg: '#111111',
            border: '#222222',
            text: '#ffffff',
            secondaryText: '#999999',
            tint: '#3b82f6',
            warning: '#f59e0b',
          } as any}
          onPress={vi.fn()}
          onStatusChange={vi.fn()}
          onDelete={vi.fn()}
        />
      );
    });

    const swipeable = tree.root.find((node) => (node.type as unknown) === 'Swipeable');
    expect(swipeable.props.friction).toBe(1);
    expect(swipeable.props.leftThreshold).toBeUndefined();
    expect(swipeable.props.rightThreshold).toBe(72);
    expect(swipeable.props.dragOffsetFromLeftEdge).toBeUndefined();
    expect(swipeable.props.dragOffsetFromRightEdge).toBe(12);
    expect(swipeable.props.overshootLeft).toBeUndefined();
    expect(swipeable.props.overshootRight).toBe(false);
    expect(tree.root.findAllByType(MoeSwipeActionsTrack)).toHaveLength(0);
    revealActions(tree);
    expect(tree.root.findAllByType(MoeSwipeActionsTrack)).toHaveLength(1);
    renderer.act(() => swipeable.props.onSwipeableClose('right'));
    expect(tree.root.findAllByType(MoeSwipeActionsTrack)).toHaveLength(0);
  });

  it('shares start and due formatting with accessibility and skips hidden ages across row updates', () => {
    const task = { id: 'clock', title: 'Clock', status: 'next', createdAt: '2026-01-01', updatedAt: '2026-01-01',
      dueDate: '2026-04-25T14:00:00Z', startTime: '2026-04-24T14:00:00Z' } as Task;
    const theme = customTheme('#6750a4', false);
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => { tree = renderer.create(<SwipeableTaskItem task={task} isDark={false} tc={theme} />); });
    expect(safeFormatDate).toHaveBeenCalledTimes(2);
    renderer.act(() => tree.update(<SwipeableTaskItem task={task} isDark={false} tc={theme} isHighlighted />));
    expect(safeFormatDate).toHaveBeenCalledTimes(2);
    expect(getTaskAgeLabel).not.toHaveBeenCalled();
    renderer.act(() => tree.unmount());
  });

  it('rechecks urgency when a timed deadline passes on the same local day', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-04-25T11:59:59Z'));
    safeFormatDate.mockReturnValue('Noon');
    const task = { id: 'timed', title: 'Report', status: 'next', createdAt: '2026-01-01', updatedAt: '2026-01-01',
      dueDate: '2026-04-25T12:00:00Z' } as Task;
    const theme = customTheme('#6750a4', false);
    let tree!: renderer.ReactTestRenderer;
    try {
      renderer.act(() => { tree = renderer.create(<SwipeableTaskItem task={task} isDark={false} tc={theme} />); });
      expect(getTextColor(tree, 'Noon')).toBe(theme.warning);
      vi.setSystemTime(new Date('2026-04-25T12:00:01Z'));
      renderer.act(() => tree.update(<SwipeableTaskItem task={task} isDark={false} tc={theme} isHighlighted />));
      expect(getTextColor(tree, 'Noon')).toBe(theme.danger);
    } finally {
      renderer.act(() => tree.unmount());
      vi.useRealTimers();
    }
  });

  it('lights the star and ticks before a slow write, then restores the controlled state on failure', async () => {
    let finish!: (result: unknown) => void;
    updateTask.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const task = { id: 'star-pending', title: 'Slow storage', status: 'next', createdAt: '2026-01-01', updatedAt: '2026-01-01' } as Task;
    storeState._allTasks = [task];
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(<SwipeableTaskItem task={task} isDark={false} tc={customTheme('#6750a4', false)} showFocusToggle />);
    });
    const star = () => tree.root.findByType('Star' as never);
    const button = tree.root.findByProps({ accessibilityLabel: 'Add to focus' });
    renderer.act(() => button.props.onPress({ stopPropagation: vi.fn() }));
    expect(star().props.fill).toBe('#F59E0B');
    expect(hapticsMocks.selectionAsync).toHaveBeenCalledOnce();
    expect(updateTask).toHaveBeenCalledExactlyOnceWith(task.id, { isFocusedToday: true });
    await renderer.act(async () => finish({ success: false, error: 'disk full' }));
    expect(star().props.fill).toBe('transparent');
    expect(hapticsMocks.selectionAsync).toHaveBeenCalledOnce();
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ message: 'disk full', tone: 'error' }));
    renderer.act(() => tree.unmount());
  });

it('uses the shared rounded star treatment for focused tasks', () => {
  let tree!: renderer.ReactTestRenderer;
  renderer.act(() => {
    tree = renderer.create(
      <SwipeableTaskItem
        task={{
          id: 'task-1',
          title: 'File taxes',
          status: 'next',
          isFocusedToday: true,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        } as any}
        isDark={true}
        tc={{
          taskItemBg: '#111111',
          border: '#222222',
          text: '#ffffff',
          secondaryText: '#999999',
          tint: '#3b82f6',
          warning: '#f59e0b',
        } as any}
        onPress={vi.fn()}
        onStatusChange={vi.fn()}
        onDelete={vi.fn()}
        showFocusToggle
      />
    );
  });

  const focusButton = tree.root.find((node) => node.props.accessibilityLabel === 'Remove from focus');
  const focusButtonStyle = Array.isArray(focusButton.props.style)
    ? Object.assign({}, ...focusButton.props.style.filter(Boolean))
    : focusButton.props.style;
  expect(focusButtonStyle).not.toHaveProperty('backgroundColor');
  expect(hasText(tree, '★')).toBe(false);

  const star = tree.root.find((node) => (node.type as unknown) === 'Star');
  expect(star.props.color).toBe('#F59E0B');
  expect(star.props.fill).toBe('#F59E0B');
  expect(star.props.strokeWidth).toBe(2);
});

it('renders the focus star disabled with its reason when the caller blocks it', () => {
  let tree!: renderer.ReactTestRenderer;
  renderer.act(() => {
    tree = renderer.create(
      <SwipeableTaskItem
        task={{
          id: 'task-1',
          title: 'File taxes',
          status: 'next',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        } as any}
        isDark={true}
        tc={{
          taskItemBg: '#111111',
          border: '#222222',
          text: '#ffffff',
          secondaryText: '#999999',
          tint: '#3b82f6',
          warning: '#f59e0b',
        } as any}
        onPress={vi.fn()}
        onStatusChange={vi.fn()}
        onDelete={vi.fn()}
        showFocusToggle
        focusToggleDisabledLabel="This task is deferred"
      />
    );
  });

  const focusButton = tree.root.find((node) => node.props.accessibilityLabel === 'This task is deferred');
  expect(focusButton.props.disabled).toBe(true);
  expect(focusButton.props.accessibilityState).toEqual({ disabled: true });
});

it('can keep the focus star without adding a redundant focus outline', () => {
  let tree!: renderer.ReactTestRenderer;
  renderer.act(() => {
    tree = renderer.create(
      <SwipeableTaskItem
        task={{
          id: 'task-1',
          title: 'File taxes',
          status: 'next',
          isFocusedToday: true,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        } as any}
        isDark={true}
        tc={{
          taskItemBg: '#111111',
          border: '#222222',
          text: '#ffffff',
          secondaryText: '#999999',
          tint: '#3b82f6',
          warning: '#f59e0b',
        } as any}
        onPress={vi.fn()}
        onStatusChange={vi.fn()}
        onDelete={vi.fn()}
        showFocusToggle
        showFocusHighlight={false}
      />
    );
  });

  const taskButton = tree.root.find((node) => (
    node.props.accessibilityRole === 'button'
    && typeof node.props.accessibilityLabel === 'string'
    && node.props.accessibilityLabel.includes('File taxes')
  ));
  const style = flattenStyle(taskButton.props.style);
  expect(style.borderColor).toBe('#FFFFFF22');
  expect(style.borderTopColor).toBe('#FFFFFF36');
  expect(style.borderWidth).not.toBe(2);
  expect(tree.root.find((node) => node.props.accessibilityLabel === 'Remove from focus')).toBeTruthy();
});

  it('deletes immediately and ignores the undo toast if the task has since been purged', async () => {
    const alertSpy = vi.spyOn(Alert, 'alert');
    const deletedTask = { id: 'task-1', deletedAt: '2026-06-01T12:00:00Z' };
    const onDelete = vi.fn(() => { storeState._tasksById.set(deletedTask.id, deletedTask); });

    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <SwipeableTaskItem
          task={{
            id: 'task-1',
            title: 'Pay rent',
            status: 'inbox',
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          } as any}
          isDark={false}
          tc={{
            taskItemBg: '#111111',
            border: '#222222',
            text: '#ffffff',
            secondaryText: '#999999',
            tint: '#3b82f6',
            warning: '#f59e0b',
          } as any}
          onPress={vi.fn()}
          onStatusChange={vi.fn()}
          onDelete={onDelete}
        />
      );
    });

    revealActions(tree);
    const deleteAction = tree.root.find(
      (node) => node.props.accessibilityLabel === 'Delete task' && typeof node.props.onPress === 'function'
    );

    renderer.act(() => {
      deleteAction.props.onPress();
    });

    // Deleting moves the task to Trash immediately; the undo toast replaces a
    // confirmation prompt.
    expect(alertSpy).not.toHaveBeenCalled();

    await renderer.act(async () => {
      await Promise.resolve();
    });

    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(hapticsMocks.impactAsync).toHaveBeenCalledWith('rigid');
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({
      message: 'Pay rent moved to Trash',
      actionLabel: 'Undo',
      onAction: expect.any(Function),
      replaceKey: 'task-undo',
    }));
    storeState._tasksById.set(deletedTask.id, { ...deletedTask, purgedAt: '2026-06-01T12:00:01Z' });
    const undo = showToast.mock.lastCall![0].onAction;
    await renderer.act(async () => undo());
    expect(restoreTask).not.toHaveBeenCalled();
  });

  it('does not report delete success when the action resolves to a failure', async () => {
    const onDelete = vi.fn(async () => ({ success: false, error: 'Storage is read-only' }));
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <SwipeableTaskItem
          task={{
            id: 'task-1',
            title: 'Pay rent',
            status: 'inbox',
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          } as any}
          isDark={false}
          tc={{
            taskItemBg: '#111111',
            border: '#222222',
            text: '#ffffff',
            secondaryText: '#999999',
            tint: '#3b82f6',
            warning: '#f59e0b',
          } as any}
          onPress={vi.fn()}
          onStatusChange={vi.fn()}
          onDelete={onDelete}
        />
      );
    });

    revealActions(tree);
    const deleteAction = tree.root.find(
      (node) => node.props.accessibilityLabel === 'Delete task' && typeof node.props.onPress === 'function'
    );
    await renderer.act(async () => {
      deleteAction.props.onPress();
      await Promise.resolve();
    });

    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({
      message: 'Storage is read-only',
      tone: 'error',
    }));
    expect(showToast).not.toHaveBeenCalledWith(expect.objectContaining({ message: 'Pay rent moved to Trash' }));
    expect(hapticsMocks.impactAsync).not.toHaveBeenCalled();
  });

  it('surfaces resolved failures from delete undo and focus-star actions', async () => {
    const onDelete = vi.fn(async () => {
      storeState._tasksById.set('task-1', { id: 'task-1', deletedAt: '2026-06-01T12:00:00Z' });
      return { success: true };
    });
    restoreTask.mockResolvedValueOnce({ success: false, error: 'Restore failed' });
    updateTask.mockResolvedValueOnce({ success: false, error: 'Focus update failed' });
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <SwipeableTaskItem
          task={{
            id: 'task-1',
            title: 'Pay rent',
            status: 'inbox',
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          } as any}
          isDark={false}
          tc={{
            taskItemBg: '#111111',
            border: '#222222',
            text: '#ffffff',
            secondaryText: '#999999',
            tint: '#3b82f6',
            warning: '#f59e0b',
          } as any}
          onPress={vi.fn()}
          onStatusChange={vi.fn()}
          onDelete={onDelete}
          showFocusToggle
        />
      );
    });

    revealActions(tree);
    const deleteAction = tree.root.find(
      (node) => node.props.accessibilityLabel === 'Delete task' && typeof node.props.onPress === 'function'
    );
    await renderer.act(async () => {
      deleteAction.props.onPress();
      await Promise.resolve();
    });
    const undo = showToast.mock.calls.find(([toast]) => toast.message === 'Pay rent moved to Trash')?.[0]?.onAction;
    await renderer.act(async () => {
      undo?.();
      await Promise.resolve();
    });

    const focus = tree.root.find((node) => node.props.accessibilityLabel === 'Add to focus');
    await renderer.act(async () => {
      focus.props.onPress({ stopPropagation: vi.fn() });
      await Promise.resolve();
    });

    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({
      message: 'Restore failed',
      tone: 'error',
    }));
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({
      message: 'Focus update failed',
      tone: 'error',
    }));
  });

  it('exposes the long-press row action through accessibility actions', () => {
    const onLongPressAction = vi.fn();

    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <SwipeableTaskItem
          task={{
            id: 'task-1',
            title: 'Plan release',
            status: 'next',
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          } as any}
          isDark={false}
          tc={{
            taskItemBg: '#111111',
            border: '#222222',
            text: '#ffffff',
            secondaryText: '#999999',
            tint: '#3b82f6',
            warning: '#f59e0b',
          } as any}
          onPress={vi.fn()}
          onStatusChange={vi.fn()}
          onDelete={vi.fn()}
          onLongPressAction={onLongPressAction}
          onLongPressActionLabel="Defer until"
        />
      );
    });

    const row = tree.root.find((node) => (
      node.props.accessibilityLabel === 'Plan release. Status: Next'
      && Array.isArray(node.props.accessibilityActions)
    ));

    expect(row.props.accessibilityActions).toEqual(expect.arrayContaining([
      { name: 'longPressAction', label: 'Defer until' },
    ]));

    renderer.act(() => {
      row.props.onAccessibilityAction({ nativeEvent: { actionName: 'longPressAction' } });
    });

    expect(onLongPressAction).toHaveBeenCalledTimes(1);
  });

  it('shows recurring task metadata in the mobile row', () => {
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <SwipeableTaskItem
          task={{
            id: 'task-1',
            title: 'Water plants',
            status: 'next',
            recurrence: { rule: 'daily', rrule: 'FREQ=DAILY;INTERVAL=3' },
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          } as any}
          isDark={false}
          tc={{
            taskItemBg: '#111111',
            border: '#222222',
            text: '#ffffff',
            secondaryText: '#999999',
            tint: '#3b82f6',
            warning: '#f59e0b',
          } as any}
          onPress={vi.fn()}
          onStatusChange={vi.fn()}
          onDelete={vi.fn()}
        />
      );
    });

    expect(hasText(tree, 'Daily · Repeat every 3 day(s)')).toBe(true);
    expect(tree.root.findAll((node) => (node.type as unknown) === 'Repeat')).toHaveLength(1);
    expect(tree.root.findAll((node) => (
      node.props.accessibilityLabel === 'Water plants. Status: Next. Recurrence: Daily · Repeat every 3 day(s)'
      && Array.isArray(node.props.accessibilityActions)
    )).length).toBeGreaterThan(0);
  });

  it('shows time spent in the mobile row when pomodoro task linking is enabled', () => {
    storeState.settings = {
      features: { pomodoro: true },
      gtd: { pomodoro: { linkTask: true } },
      appearance: {},
    } as any;
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <SwipeableTaskItem
          task={{
            id: 'task-1',
            title: 'Write report',
            status: 'next',
            timeSpentMinutes: 65,
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          } as any}
          isDark={false}
          tc={{
            taskItemBg: '#111111',
            border: '#222222',
            text: '#ffffff',
            secondaryText: '#999999',
            tint: '#3b82f6',
            warning: '#f59e0b',
          } as any}
          onPress={vi.fn()}
          onStatusChange={vi.fn()}
          onDelete={vi.fn()}
        />
      );
    });

    expect(hasText(tree, '1h 5m')).toBe(true);
    expect(tree.root.findAll((node) => (node.type as unknown) === 'History')).toHaveLength(1);
  });

  it('hides time spent in the mobile row when pomodoro task linking is disabled', () => {
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <SwipeableTaskItem
          task={{
            id: 'task-1',
            title: 'Write report',
            status: 'next',
            timeSpentMinutes: 65,
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          } as any}
          isDark={false}
          tc={{
            taskItemBg: '#111111',
            border: '#222222',
            text: '#ffffff',
            secondaryText: '#999999',
            tint: '#3b82f6',
            warning: '#f59e0b',
          } as any}
          onPress={vi.fn()}
          onStatusChange={vi.fn()}
          onDelete={vi.fn()}
        />
      );
    });

    expect(hasText(tree, '1h 5m')).toBe(false);
  });

  it('uses long press to toggle selection when no custom long-press action is present', () => {
    const onToggleSelect = vi.fn();
    const edit = vi.fn();

    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <SwipeableTaskItem
          task={{
            id: 'task-1',
            title: 'Plan release',
            status: 'next',
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          } as any}
          isDark={false}
          tc={{
            taskItemBg: '#111111',
            border: '#222222',
            text: '#ffffff',
            secondaryText: '#999999',
            tint: '#3b82f6',
            warning: '#f59e0b',
          } as any}
          onPress={edit}
          onStatusChange={vi.fn()}
          onDelete={vi.fn()}
          onToggleSelect={onToggleSelect}
        />
      );
    });

    const row = tree.root.find((node) => (
      node.props.accessibilityLabel === 'Plan release. Status: Next'
      && typeof node.props.onLongPress === 'function'
    ));

    const button = row.findByType(Pressable);
    const event = { nativeEvent: { pageX: 36, pageY: 128 } };
    renderer.act(() => {
      button.props.onPressIn(event);
      button.props.onLongPress(event);
      button.props.onPress(event);
    });

    expect(onToggleSelect).toHaveBeenCalledTimes(1);
    expect(hapticsMocks.impactAsync).toHaveBeenCalledTimes(1);
    expect(edit).not.toHaveBeenCalled();
    renderer.act(() => { button.props.onPressIn(event); button.props.onPress(event); });
    expect(edit).toHaveBeenCalledOnce();
    renderer.act(() => tree.unmount());
  });

  it('shows a date-coherence indicator when a task starts after its due date', () => {
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <SwipeableTaskItem
          task={{
            id: 'task-1',
            title: 'Plan release',
            status: 'next',
            dueDate: '2026-04-24',
            startTime: '2026-04-25',
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          } as any}
          isDark={false}
          tc={{
            taskItemBg: '#111111',
            border: '#222222',
            text: '#ffffff',
            secondaryText: '#999999',
            tint: '#3b82f6',
            warning: '#f59e0b',
          } as any}
          onPress={vi.fn()}
          onStatusChange={vi.fn()}
          onDelete={vi.fn()}
        />
      );
    });

    expect(hasText(tree, 'Starts after due date')).toBe(true);
  });

  it('shows scheduled date and time metadata for tasks with a start time', () => {
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <SwipeableTaskItem
          task={{
            id: 'task-1',
            title: 'Client call',
            status: 'next',
            startTime: '2026-05-12T08:30:00.000Z',
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          } as any}
          isDark={false}
          tc={{
            taskItemBg: '#111111',
            border: '#222222',
            text: '#ffffff',
            secondaryText: '#999999',
            tint: '#3b82f6',
            warning: '#f59e0b',
          } as any}
          onPress={vi.fn()}
          onStatusChange={vi.fn()}
          onDelete={vi.fn()}
        />
      );
    });

    expect(hasText(tree, 'Start: May 12, 2026, 8:30 AM')).toBe(true);

    const row = tree.root.find((node) => (
      node.props.accessibilityRole === 'button'
      && node.props.accessibilityLabel === 'Client call. Status: Next. Start: May 12, 2026, 8:30 AM'
    ));
    expect(row).toBeTruthy();
    expect(safeFormatDate).toHaveBeenCalledWith(expect.any(Date), 'Pp');
  });

  // Urgency is derived by core from the due date against the clock — there is no
  // `urgency` field on Task. This test used to set one and the core mock echoed
  // it back, so every case shared a single past due date and the assertion only
  // ever proved the stub returned what it was handed.
  it('colors due date metadata by urgency', () => {
    safeFormatDate.mockReturnValue('Due date');
    const hoursFromNow = (hours: number) => (
      new Date(Date.now() + hours * 60 * 60 * 1000).toISOString()
    );
    const renderDueTask = (label: string, dueDate: string) => {
      let tree!: renderer.ReactTestRenderer;
      renderer.act(() => {
        tree = renderer.create(
          <SwipeableTaskItem
            task={{
              id: `task-${label}`,
              title: 'Plan release',
              status: 'next',
              dueDate,
              createdAt: '2026-01-01T00:00:00.000Z',
              updatedAt: '2026-01-01T00:00:00.000Z',
            } as any}
            isDark={false}
            tc={{
              taskItemBg: '#111111',
              border: '#222222',
              text: '#ffffff',
              secondaryText: '#999999',
              tint: '#3b82f6',
              warning: '#f59e0b',
              danger: '#b91c1c',
            } as any}
            onPress={vi.fn()}
            onStatusChange={vi.fn()}
            onDelete={vi.fn()}
          />
        );
      });
      return tree;
    };

    expect(getTextColor(renderDueTask('normal', hoursFromNow(24 * 10)), 'Due date')).toBe('#999999');
    expect(getTextColor(renderDueTask('upcoming', hoursFromNow(48)), 'Due date')).toBe('#f59e0b');
    expect(getTextColor(renderDueTask('urgent', hoursFromNow(12)), 'Due date')).toBe('#f59e0b');
    expect(getTextColor(renderDueTask('overdue', hoursFromNow(-24)), 'Due date')).toBe('#b91c1c');
  });

  it('navigates from project, context, and tag meta labels', () => {
    const onProjectPress = vi.fn();
    const onContextPress = vi.fn();
    const onTagPress = vi.fn();
    storeState.projects = [
      { id: 'project-1', title: 'Mindwtr', areaId: undefined },
    ];
    storeState._sectionsById = new Map([
      ['section-1', { id: 'section-1', projectId: 'project-1', title: 'Release checklist' }],
    ]);

    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <SwipeableTaskItem
          task={{
            id: 'task-1',
            title: 'Plan release',
            status: 'inbox',
            projectId: 'project-1',
            sectionId: 'section-1',
            contexts: ['@work'],
            tags: ['#urgent'],
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          } as any}
          isDark={false}
          tc={{
            taskItemBg: '#111111',
            border: '#222222',
            text: '#ffffff',
            secondaryText: '#999999',
            tint: '#3b82f6',
            warning: '#f59e0b',
          } as any}
          onPress={vi.fn()}
          onStatusChange={vi.fn()}
          onDelete={vi.fn()}
          onProjectPress={onProjectPress}
          onContextPress={onContextPress}
          onTagPress={onTagPress}
        />
      );
    });

    const projectButton = tree.root.find((node) => (
      node.props.accessibilityLabel === 'Open project Mindwtr · Release checklist'
    ));
    const contextButton = tree.root.find((node) => node.props.accessibilityLabel === 'Open context @work');
    const tagButton = tree.root.find((node) => node.props.accessibilityLabel === 'Open tag #urgent');

    expect(hasText(tree, 'Mindwtr · Release checklist')).toBe(true);

    renderer.act(() => {
      projectButton.props.onPress({ stopPropagation: vi.fn() });
      contextButton.props.onPress({ stopPropagation: vi.fn() });
      tagButton.props.onPress({ stopPropagation: vi.fn() });
    });

    expect(onProjectPress).toHaveBeenCalledWith('project-1');
    expect(onContextPress).toHaveBeenCalledWith('@work');
    expect(onTagPress).toHaveBeenCalledWith('#urgent');
  });

  it('can hide project meta when the task is already shown inside that project', () => {
    storeState.projects = [
      { id: 'project-1', title: 'Mindwtr', areaId: undefined },
    ];

    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <SwipeableTaskItem
          task={{
            id: 'task-1',
            title: 'Plan release',
            status: 'next',
            projectId: 'project-1',
            contexts: ['@work'],
            tags: [],
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          } as any}
          isDark={false}
          tc={{
            taskItemBg: '#111111',
            border: '#222222',
            text: '#ffffff',
            secondaryText: '#999999',
            tint: '#3b82f6',
            warning: '#f59e0b',
          } as any}
          onPress={vi.fn()}
          onStatusChange={vi.fn()}
          onDelete={vi.fn()}
          hideProjectMeta
        />
      );
    });

    expect(() => tree.root.find((node) => node.props.accessibilityLabel === 'Open project Mindwtr')).toThrow();
    expect(hasText(tree, '@work')).toBe(true);
  });

  it('hides stale task age when the appearance setting is off by default', () => {
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <SwipeableTaskItem
          task={{
            id: 'task-1',
            title: 'Defer filing',
            status: 'inbox',
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          } as any}
          isDark={false}
          tc={{
            taskItemBg: '#111111',
            border: '#222222',
            text: '#ffffff',
            secondaryText: '#999999',
            tint: '#3b82f6',
            warning: '#f59e0b',
          } as any}
          onPress={vi.fn()}
          onStatusChange={vi.fn()}
          onDelete={vi.fn()}
        />
      );
    });

    expect(hasText(tree, '3 weeks old')).toBe(false);
  });

  it('shows task age when enabled in appearance settings', () => {
    storeState.settings = { features: {}, appearance: { showTaskAge: true } };
    getTaskAgeLabel.mockReturnValue('2 days old');
    getTaskStaleness.mockReturnValue('fresh');

    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <SwipeableTaskItem
          task={{
            id: 'task-1',
            title: 'Defer filing',
            status: 'inbox',
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          } as any}
          isDark={false}
          tc={{
            taskItemBg: '#111111',
            border: '#222222',
            text: '#ffffff',
            secondaryText: '#999999',
            tint: '#3b82f6',
            warning: '#f59e0b',
          } as any}
          onPress={vi.fn()}
          onStatusChange={vi.fn()}
          onDelete={vi.fn()}
        />
      );
    });

    expect(hasText(tree, '2 days old')).toBe(true);
  });

  it('renders compact description markdown without raw block or inline markers', () => {
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <SwipeableTaskItem
          task={{
            id: 'task-1',
            title: 'Prepare notes',
            description: '# Review **draft** [spec](https://example.com)',
            status: 'inbox',
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          } as any}
          isDark={false}
          tc={{
            taskItemBg: '#111111',
            border: '#222222',
            text: '#ffffff',
            secondaryText: '#999999',
            tint: '#3b82f6',
            cardBg: '#111111',
            filterBg: '#222222',
            warning: '#f59e0b',
          } as any}
          onPress={vi.fn()}
          onStatusChange={vi.fn()}
          onDelete={vi.fn()}
        />
      );
    });

    const renderedText = flattenText(tree.toJSON());
    expect(renderedText).toContain('Review draft spec');
    expect(renderedText).not.toContain('# Review');
    expect(renderedText).not.toContain('**draft**');
    expect(renderedText).not.toContain('](');
  });

  it('renders title-only with hideDetails, hiding the description preview, metadata parts and task age', () => {
    storeState.settings = { features: {}, appearance: { showTaskAge: true } };
    getTaskAgeLabel.mockReturnValue('2 days old');
    getTaskStaleness.mockReturnValue('fresh');
    const renderRow = (hideDetails: boolean) => {
      let tree!: renderer.ReactTestRenderer;
      renderer.act(() => {
        tree = renderer.create(
          <SwipeableTaskItem
            task={{
              id: 'task-1',
              title: 'Client call',
              description: 'Prep the deck',
              status: 'next',
              startTime: '2026-05-12T08:30:00.000Z',
              createdAt: '2026-01-01T00:00:00.000Z',
              updatedAt: '2026-01-01T00:00:00.000Z',
            } as any}
            isDark={false}
            tc={{
              taskItemBg: '#111111',
              border: '#222222',
              text: '#ffffff',
              secondaryText: '#999999',
              tint: '#3b82f6',
              warning: '#f59e0b',
            } as any}
            onPress={vi.fn()}
            onStatusChange={vi.fn()}
            onDelete={vi.fn()}
            hideDetails={hideDetails}
          />
        );
      });
      return tree;
    };

    const shown = renderRow(false);
    expect(hasText(shown, 'Client call')).toBe(true);
    expect(hasText(shown, 'Prep the deck')).toBe(true);
    expect(hasText(shown, 'Start: May 12, 2026, 8:30 AM')).toBe(true);
    expect(hasText(shown, '2 days old')).toBe(true);

    const hidden = renderRow(true);
    expect(hasText(hidden, 'Client call')).toBe(true);
    expect(hasText(hidden, 'Prep the deck')).toBe(false);
    expect(hasText(hidden, 'Start: May 12, 2026, 8:30 AM')).toBe(false);
    expect(hasText(hidden, '2 days old')).toBe(false);
  });

  it('shows the completion date and time for completed tasks', () => {
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <SwipeableTaskItem
          task={{
            id: 'task-1',
            title: 'File receipts',
            status: 'done',
            completedAt: '2026-05-12T08:30:00.000Z',
            createdAt: '2026-05-01T08:30:00.000Z',
            updatedAt: '2026-05-12T08:30:00.000Z',
          } as any}
          isDark={false}
          tc={{
            taskItemBg: '#111111',
            border: '#222222',
            text: '#ffffff',
            secondaryText: '#999999',
            tint: '#3b82f6',
            warning: '#f59e0b',
          } as any}
          onPress={vi.fn()}
          onStatusChange={vi.fn()}
          onDelete={vi.fn()}
        />
      );
    });

    expect(hasText(tree, 'Completed: May 12, 2026, 8:30 AM')).toBe(true);
  });

  it('shows cancellation time without exposing the completion-time editor', () => {
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <SwipeableTaskItem
          task={{
            id: 'task-1',
            title: 'Cancelled trip',
            status: 'archived',
            cancelledAt: '2026-05-12T08:30:00.000Z',
            createdAt: '2026-05-01T08:30:00.000Z',
            updatedAt: '2026-05-12T08:30:00.000Z',
          } as any}
          isDark={false}
          tc={{
            taskItemBg: '#111111',
            border: '#222222',
            text: '#ffffff',
            secondaryText: '#999999',
            tint: '#3b82f6',
            warning: '#f59e0b',
          } as any}
          onPress={vi.fn()}
          onStatusChange={vi.fn()}
          onDelete={vi.fn()}
        />
      );
    });

    expect(hasText(tree, 'Cancelled: May 12, 2026, 8:30 AM')).toBe(true);
    expect(hasText(tree, 'Completed:')).toBe(false);
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Edit completion time' })).toHaveLength(0);
  });

  // #1164: Waiting For completes from the quick action; Someday still promotes to Next.
  it.each([
    ['waiting', 'Done action', 'done'],
    ['someday', 'Next action', 'next'],
  ] as const)('quick status action on a %s task is %s', (status, actionLabel, expectedStatus) => {
    const onStatusChange = vi.fn();

    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <SwipeableTaskItem
          task={{
            id: 'task-1',
            title: 'Plan release',
            status,
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          } as any}
          isDark={false}
          tc={{
            taskItemBg: '#111111',
            border: '#222222',
            text: '#ffffff',
            secondaryText: '#999999',
            tint: '#3b82f6',
            warning: '#f59e0b',
          } as any}
          onPress={vi.fn()}
          onStatusChange={onStatusChange}
          onDelete={vi.fn()}
        />
      );
    });

    revealActions(tree);
    renderer.act(() => {
      tree.root.find((node) => node.props.accessibilityLabel === 'More' && typeof node.props.onPress === 'function').props.onPress();
    });
    const action = tree.root.findAll((node) => (
      node.props.accessibilityLabel === actionLabel.replace(' action', '')
      && typeof node.props.onPress === 'function'
    )).at(-1)!;
    renderer.act(() => {
      action.props.onPress();
    });

    expect(onStatusChange).toHaveBeenCalledWith(expectedStatus);
  });

  it('announces the localized accessibility action menu and triggers status actions', () => {
    const onStatusChange = vi.fn();

    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <SwipeableTaskItem
          task={{
            id: 'task-1',
            title: 'Plan release',
            status: 'inbox',
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          } as any}
          isDark={false}
          tc={{
            taskItemBg: '#111111',
            border: '#222222',
            text: '#ffffff',
            secondaryText: '#999999',
            tint: '#3b82f6',
            warning: '#f59e0b',
          } as any}
          onPress={vi.fn()}
          onStatusChange={onStatusChange}
          onDelete={vi.fn()}
        />
      );
    });

    const taskButton = tree.root.find((node) => node.props.accessibilityRole === 'button' && node.props.accessibilityLabel?.includes('Status: Inbox'));

    expect(taskButton.props.accessibilityHint).toBe(
      'Double-tap to edit task details. More actions are available in the accessibility actions menu.'
    );
    expect(taskButton.props.accessibilityHint).not.toContain('Swipe right');

    renderer.act(() => {
      taskButton.props.onAccessibilityAction({ nativeEvent: { actionName: 'changeStatus' } });
    });

    expect(onStatusChange).toHaveBeenCalledWith('next');
    expect(hapticsMocks.selectionAsync).toHaveBeenCalledTimes(1);
  });

  it('uses localized status, due-date, and action-menu accessibility copy', () => {
    translate.overrides = {
      'task.aria.actionsHint': 'Touchez deux fois pour modifier. Les autres actions sont dans le menu.',
      'taskEdit.statusLabel': 'Statut',
      'taskEdit.dueDateLabel': 'Échéance',
      'status.next': 'Suivante',
    };
    safeFormatDate.mockReturnValue('12 mai 2026');

    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <SwipeableTaskItem
          task={{
            id: 'task-localized-a11y',
            title: 'Préparer le lancement',
            status: 'next',
            dueDate: '2026-05-12',
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          } as any}
          isDark={false}
          tc={{
            taskItemBg: '#111111',
            border: '#222222',
            text: '#ffffff',
            secondaryText: '#999999',
            tint: '#3b82f6',
            warning: '#f59e0b',
          } as any}
          onPress={vi.fn()}
          onStatusChange={vi.fn()}
          onDelete={vi.fn()}
        />
      );
    });

    const taskButton = tree.root.find((node) => (
      node.props.accessibilityRole === 'button'
      && node.props.accessibilityLabel?.includes('Statut: Suivante')
    ));
    expect(taskButton.props.accessibilityLabel).toContain('Échéance: 12 mai 2026');
    expect(taskButton.props.accessibilityHint).toBe(
      'Touchez deux fois pour modifier. Les autres actions sont dans le menu.'
    );
  });

  it('localizes metadata links, the status control, and revealed swipe actions', () => {
    translate.overrides = {
      'task.aria.openProject': 'Ouvrir le projet {name}',
      'task.aria.openContext': 'Ouvrir le contexte {name}',
      'task.aria.openTag': 'Ouvrir le tag {name}',
      'task.aria.action': 'Action : {action}',
      'task.aria.changeStatus': 'Changer le statut. Statut actuel : {status}',
      'task.aria.changeStatusHint': 'Touchez deux fois pour ouvrir le menu des statuts',
      'common.more': 'Plus',
      'status.inbox': 'Boite de reception',
      'status.next': 'Suivante',
    };
    storeState.projects = [{ id: 'project-1', title: 'Mindwtr' }];

    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <SwipeableTaskItem
          task={{
            id: 'task-localized-controls',
            title: 'Preparer le lancement',
            status: 'inbox',
            projectId: 'project-1',
            contexts: ['@travail'],
            tags: ['#urgent'],
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          } as any}
          isDark={false}
          tc={{
            taskItemBg: '#111111',
            border: '#222222',
            text: '#ffffff',
            secondaryText: '#999999',
            tint: '#3b82f6',
            warning: '#f59e0b',
          } as any}
          onPress={vi.fn()}
          onStatusChange={vi.fn()}
          onDelete={vi.fn()}
          onProjectPress={vi.fn()}
          onContextPress={vi.fn()}
          onTagPress={vi.fn()}
        />
      );
    });

    expect(tree.root.findByProps({ accessibilityLabel: 'Ouvrir le projet Mindwtr' })).toBeDefined();
    expect(tree.root.findByProps({ accessibilityLabel: 'Ouvrir le contexte @travail' })).toBeDefined();
    expect(tree.root.findByProps({ accessibilityLabel: 'Ouvrir le tag #urgent' })).toBeDefined();
    revealActions(tree);
    expect(tree.root.findByProps({ accessibilityLabel: 'Plus' })).toBeDefined();
    const statusButton = tree.root.findByProps({
      accessibilityLabel: 'Changer le statut. Statut actuel : Boite de reception',
    });
    expect(statusButton.props.accessibilityHint).toBe(
      'Touchez deux fois pour ouvrir le menu des statuts'
    );
  });

  it('announces selection-mode activation as selecting or deselecting the task', () => {
    translate.overrides = {
      'task.select': 'Choisir la tache',
      'task.deselect': 'Retirer la selection',
      'task.aria.selectionHint': 'Touchez deux fois pour changer la selection.',
    };
    const onToggleSelect = vi.fn();
    const renderSelected = (isMultiSelected: boolean) => renderer.create(
      <SwipeableTaskItem
        task={{
          id: 'task-selection-a11y',
          title: 'Preparer le lancement',
          status: 'inbox',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        } as any}
        isDark={false}
        tc={{
          taskItemBg: '#111111',
          border: '#222222',
          text: '#ffffff',
          secondaryText: '#999999',
          tint: '#3b82f6',
          warning: '#f59e0b',
        } as any}
        onPress={vi.fn()}
        onStatusChange={vi.fn()}
        onDelete={vi.fn()}
        selectionMode
        isMultiSelected={isMultiSelected}
        onToggleSelect={onToggleSelect}
      />
    );

    let unselectedTree!: renderer.ReactTestRenderer;
    let selectedTree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      unselectedTree = renderSelected(false);
      selectedTree = renderSelected(true);
    });
    const findTaskButton = (tree: renderer.ReactTestRenderer) => tree.root.find((node) => (
      node.props.accessibilityRole === 'button'
      && node.props.accessibilityLabel?.includes('Preparer le lancement')
    ));
    const unselectedButton = findTaskButton(unselectedTree);
    const selectedButton = findTaskButton(selectedTree);

    expect(unselectedButton.props.accessibilityHint).toBe(
      'Touchez deux fois pour changer la selection.'
    );
    expect(unselectedButton.props.accessibilityActions).toEqual([
      { name: 'activate', label: 'Choisir la tache' },
    ]);
    expect(unselectedButton.props.accessibilityState).toEqual({ selected: false });
    expect(selectedButton.props.accessibilityActions).toEqual([
      { name: 'activate', label: 'Retirer la selection' },
    ]);
    expect(selectedButton.props.accessibilityState).toEqual({ selected: true });

    renderer.act(() => {
      unselectedButton.props.onAccessibilityAction({ nativeEvent: { actionName: 'activate' } });
    });
    expect(onToggleSelect).toHaveBeenCalledTimes(1);
  });

  it('saves completion time and time spent from the revealed Done action', async () => {
    const onStatusChange = vi.fn();
    const completedAt = '2026-07-14T18:30:00.000Z';
    storeState.settings = {
      features: { pomodoro: true },
      appearance: {},
      gtd: { pomodoro: { linkTask: true } },
    } as any;

    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <SwipeableTaskItem
          task={{
            id: 'task-1',
            title: 'Plan release',
            status: 'next',
            timeSpentMinutes: 15,
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          } as any}
          isDark={false}
          tc={{
            taskItemBg: '#111111',
            border: '#222222',
            text: '#ffffff',
            secondaryText: '#999999',
            tint: '#3b82f6',
            warning: '#f59e0b',
          } as any}
          onPress={vi.fn()}
          onStatusChange={onStatusChange}
          onDelete={vi.fn()}
        />
      );
    });

    revealActions(tree);
    renderer.act(() => {
      tree.root.find((node) => node.props.accessibilityLabel === 'More' && typeof node.props.onPress === 'function').props.onPress();
    });
    const doneAction = tree.root.find((node) => node.props.accessibilityLabel === 'Done' && typeof node.props.onLongPress === 'function');
    expect(doneAction.props.accessibilityHint).toBe('Long-press to complete with a different time');
    renderer.act(() => { doneAction.props.onLongPress(); });

    expect(hapticsMocks.selectionAsync).toHaveBeenCalledTimes(1);

    const picker = tree.root.findByType('CompletedAtPicker' as any);
    expect(picker.props.showTimeSpent).toBe(true);
    expect(picker.props.initialTimeSpentMinutes).toBe(15);
    await renderer.act(async () => {
      picker.props.onConfirm(completedAt, 45);
      await Promise.resolve();
    });

    expect(updateTask).toHaveBeenCalledWith('task-1', {
      status: 'done',
      completedAt,
      timeSpentMinutes: 45,
    }, { captureUpdatedTask: true });
    expect(onStatusChange).not.toHaveBeenCalled();
  });

  it('offers reference in the mobile status menu', () => {
    const onStatusChange = vi.fn();

    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <SwipeableTaskItem
          task={{
            id: 'task-1',
            title: 'Keep notes',
            status: 'inbox',
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          } as any}
          isDark={false}
          tc={{
            taskItemBg: '#111111',
            cardBg: '#111111',
            border: '#222222',
            text: '#ffffff',
            secondaryText: '#999999',
            tint: '#3b82f6',
            warning: '#f59e0b',
          } as any}
          onPress={vi.fn()}
          onStatusChange={onStatusChange}
          onDelete={vi.fn()}
        />
      );
    });

    const statusBadge = tree.root.find(
      (node) => node.props.accessibilityLabel === 'Change status. Current status: Inbox'
    );
    renderer.act(() => {
      statusBadge.props.onPress({ stopPropagation: vi.fn() });
    });

    expect(hasText(tree, 'Reference')).toBe(true);

    const referenceAction = tree.root.find(
      (node) => node.props.accessibilityLabel === 'Reference' && typeof node.props.onPress === 'function'
    );
    renderer.act(() => {
      referenceAction.props.onPress();
    });

    expect(onStatusChange).toHaveBeenCalledWith('reference');
  });

  describe('quick task transitions against the upstream store', () => {
    const sample: Task = {
      id: 'quick-task', title: 'Book the studio', status: 'inbox', tags: ['music'], contexts: ['@phone'],
      createdAt: '2026-06-01T00:00:00Z', updatedAt: '2026-06-01T00:00:00Z',
    };
    const list: Project = {
      id: 'studio', title: 'Studio', status: 'active', color: '#6750a4', order: 1, tagIds: [],
      createdAt: sample.createdAt, updatedAt: sample.updatedAt,
    };
    let core: typeof import('@mindwtr/core');
    let original: ReturnType<typeof core.useTaskStore.getState>;
    let tree: renderer.ReactTestRenderer;

    beforeEach(async () => {
      core = await vi.importActual<typeof core>('@mindwtr/core');
      original = core.useTaskStore.getState();
      core.setStorageAdapter({
        getData: async () => ({ tasks: [], projects: [], areas: [], sections: [], settings: {} }),
        saveData: async () => {},
      });
      toastMode.readStore = core.useTaskStore.getState;
      undoTaskCompletion.mockImplementation(core.undoTaskCompletion);
    });
    afterEach(async () => {
      renderer.act(() => tree?.unmount());
      toastMode.readStore = undefined;
      await core.flushPendingSave();
      core.resetForTests();
      core.useTaskStore.setState(original);
    });

    function mount(task: Task, otherTasks: Task[] = [], projects: Project[] = [], interactionDisabled = false) {
      core.useTaskStore.setState({
        _allTasks: [task, ...otherTasks], _allProjects: projects,
        settings: { deviceId: 'test', gtd: { focusTaskLimit: 3 } },
      });
      renderer.act(() => {
        tree = renderer.create(<SwipeableTaskItem task={task} isDark={false} tc={customTheme('#6750a4', false)}
          onStatusChange={status => core.useTaskStore.getState().updateTask(task.id, { status }, { captureUpdatedTask: true })}
          interactionDisabled={interactionDisabled} />);
      });
    }
    const latest = () => core.useTaskStore.getState()._tasksById.get(sample.id)!;
    const more = () => {
      revealActions(tree);
      renderer.act(() => tree.root.findByProps({ accessibilityLabel: 'More' }).props.onPress());
      return tree.root.findByType(SwipeableTaskItemStatusMenu);
    };
    const press = (node: renderer.ReactTestInstance) => renderer.act(async () => { await node.props.onPress(); });
    const undo = async () => {
      const receipt = showToast.mock.calls.findLast(([toast]) => toast.actionLabel === 'Undo')?.[0];
      expect(receipt).toBeDefined();
      await renderer.act(async () => { await receipt.onAction(); });
    };

    it.each(['inbox', 'waiting', 'someday'] as const)('moves %s from the first compact swipe button and undoes after the row unmounts', async status => {
      mount({ ...sample, status, boardOrder: 4 });
      revealActions(tree);
      const rail = tree.root.findByType(MoeSwipeActionsTrack);
      const actions = rail.findAllByType(AppPressable);
      expect(actions.map(node => node.props.accessibilityLabel)).toEqual(['Move to Next', 'More', 'Delete task']);
      expect(actions.map(node => flattenStyle(node.props.style).width)).toEqual([68, 68, 68]);
      await press(actions[0]);
      expect(latest()).toMatchObject({ status: 'next', tags: ['music'] });
      expect(latest().boardOrder).toBeUndefined();
      expect(hapticsMocks.impactAsync).toHaveBeenCalledTimes(1);
      renderer.act(() => tree.unmount());
      await undo();
      expect(latest()).toMatchObject({ status, boardOrder: 4 });
    });

    it('moves straight to Next from the sheet and protects a subsequent edit on undo', async () => {
      mount(sample);
      const sheet = more();
      expect(hasText(tree, sample.title)).toBe(true);
      await press(sheet.findByProps({ accessibilityLabel: 'Move to Next' }));
      expect(latest().status).toBe('next');
      await core.useTaskStore.getState().updateTask(sample.id, { title: 'Edited elsewhere' });
      await undo();
      expect(latest()).toMatchObject({ title: 'Edited elsewhere', status: 'next' });
      expect(showToast).toHaveBeenLastCalledWith(expect.objectContaining({ tone: 'error' }));
    });

    it.each([false, true])('toggles the Focus star through the store and restores its previous order (already focused: %s)', async starred => {
      const before = starred ? { ...sample, status: 'next' as const, isFocusedToday: true, focusOrder: 5 } : sample;
      mount(before);
      await press(more().findByProps({ accessibilityLabel: starred ? 'Remove from focus' : 'Add to focus' }));
      expect(latest()).toMatchObject({ status: 'next', isFocusedToday: !starred });
      await undo();
      expect(latest().status).toBe(before.status);
      expect(Boolean(latest().isFocusedToday)).toBe(starred);
      expect(latest().focusOrder).toBe(before.focusOrder);
    });

    it('honors the Focus cap without promoting the inbox task or offering misleading undo', async () => {
      const focused = [1, 2, 3].map(index => ({ ...sample, id: String(index), status: 'next' as const, isFocusedToday: true }));
      mount(sample, focused);
      await press(more().findByProps({ accessibilityLabel: 'Add to focus' }));
      expect(latest().status).toBe('inbox');
      expect(latest().isFocusedToday).toBeFalsy();
      expect(showToast).toHaveBeenLastCalledWith(expect.objectContaining({ tone: 'warning' }));
      expect(showToast.mock.calls.some(([toast]) => toast.onAction)).toBe(false);
    });

    it('files into an active list, appends at its end, promotes the inbox and undoes the full move', async () => {
      const previous = { ...list, id: 'previous', title: 'Previous' };
      const archived = { ...list, id: 'archive', title: 'Archive', status: 'archived' as const };
      const waiting = { ...list, id: 'waiting', title: 'Paused', status: 'waiting' as const };
      mount({ ...sample, projectId: previous.id, order: 2, orderNum: 2 },
        [{ ...sample, id: 'existing', projectId: list.id, order: 7 }], [previous, list, archived, waiting]);
      const sheet = more();
      await press(sheet.findByProps({ accessibilityLabel: 'File in a list…' }));
      expect(sheet.findAllByProps({ accessibilityLabel: archived.title })).toHaveLength(0);
      expect(sheet.findAllByProps({ accessibilityLabel: waiting.title })).toHaveLength(0);
      await press(sheet.findByProps({ accessibilityLabel: list.title }));
      expect(latest()).toMatchObject({ projectId: list.id, status: 'next', order: 8, orderNum: 8 });
      await undo();
      expect(latest()).toMatchObject({ projectId: previous.id, status: 'inbox', order: 2, orderNum: 2 });
    });

    it.each(['inbox', 'next', 'waiting', 'someday', 'done', 'reference'] as const)('commits the %s status tile and restores the source task', async target => {
      const source: TaskStatus = target === 'inbox' ? 'next' : 'inbox';
      mount({ ...sample, status: source, priority: 'high', dueDate: '2027-01-10', boardOrder: 2 });
      const sheet = more();
      const tiles = sheet.findAllByType(AppPressable).filter(node => node.props.accessibilityState?.selected !== undefined);
      expect(tiles).toHaveLength(6);
      expect(tiles.find(node => node.props.accessibilityState?.selected)?.props.accessibilityLabel).toBe(translate('status.' + source));
      const button = tiles.find(node => node.props.accessibilityLabel === translate('status.' + target))!;
      expect(button.props.accessibilityRole).toBe('button');
      await press(button);
      expect(latest().status).toBe(target);
      if (target === 'reference') expect(latest().dueDate).toBeUndefined();
      await undo();
      expect(latest()).toMatchObject({ status: source, priority: 'high', dueDate: '2027-01-10', tags: ['music'] });
      if (target !== 'done') expect(latest().boardOrder).toBe(2);
    });

    it('keeps a read-only row free of mutable swipe and menu controls', () => {
      mount(sample, [], [], true);
      expect(tree.root.findAllByType(MoeSwipeActionsTrack)).toHaveLength(0);
      expect(tree.root.findAllByType(SwipeableTaskItemStatusMenu)).toHaveLength(0);
    });

    it.each(['existing', 'edited', 'absent'] as const)('undoes reopening a completed recurring task while leaving its %s successor alone', async successorState => {
      const completedAt = '2026-06-02T14:00:00Z';
      const before: Task = { ...sample, status: 'done', recurrence: 'daily', dueDate: '2026-06-02', completedAt };
      const successor: Task = { ...sample, id: 'next-occurrence', status: 'next', dueDate: '2026-06-03',
        recurrence: { rule: 'daily', seriesId: before.id } };
      mount(before, successorState === 'absent' ? [] : [successor]);
      await press(more().findByProps({ accessibilityLabel: 'Next' }));
      expect(latest().status).toBe('next');
      if (successorState === 'edited') {
        await core.useTaskStore.getState().updateTask(successor.id, { title: 'Rebooked for Friday', dueDate: '2026-06-05' });
      }
      const others = () => core.useTaskStore.getState()._allTasks.filter(task => task.id !== sample.id);
      const expected = structuredClone(others());
      await undo();
      expect(latest()).toMatchObject({ status: 'done', completedAt, recurrence: before.recurrence, dueDate: before.dueDate });
      expect(others()).toEqual(expected);
    });

    it('refuses the reopen undo after an intervening edit to the recurring parent', async () => {
      mount({ ...sample, status: 'done', recurrence: 'daily', completedAt: '2026-06-02T14:00:00Z' });
      await press(more().findByProps({ accessibilityLabel: 'Next' }));
      await core.useTaskStore.getState().updateTask(sample.id, { title: 'Edited after reopening' });
      await undo();
      expect(latest()).toMatchObject({ title: 'Edited after reopening', status: 'next' });
      expect(core.useTaskStore.getState()._allTasks).toHaveLength(1);
      expect(showToast).toHaveBeenLastCalledWith(expect.objectContaining({ tone: 'error' }));
    });
  });

  it('renders the status control as an icon button on single-status lists and still opens the menu', () => {
    const onStatusChange = vi.fn();

    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <SwipeableTaskItem
          task={{
            id: 'task-1',
            title: 'Capture idea',
            status: 'inbox',
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          } as any}
          isDark={false}
          tc={{
            taskItemBg: '#111111',
            cardBg: '#111111',
            border: '#222222',
            text: '#ffffff',
            secondaryText: '#999999',
            tint: '#3b82f6',
            warning: '#f59e0b',
          } as any}
          onPress={vi.fn()}
          onStatusChange={onStatusChange}
          onDelete={vi.fn()}
          statusBadgeAsIcon
        />
      );
    });

    // Icon variant renders the status dot, not the redundant "Inbox" label.
    expect(tree.root.findAll((node) => (node.type as unknown) === 'CircleDot')).toHaveLength(1);
    const statusControl = tree.root.find(
      (node) => node.props.accessibilityLabel === 'Change status. Current status: Inbox'
    );
    expect(flattenText(statusControl.props.children)).not.toContain('Inbox');

    // Tapping the icon still opens the quick-status menu.
    renderer.act(() => {
      statusControl.props.onPress({ stopPropagation: vi.fn() });
    });
    expect(hasText(tree, 'Change Status')).toBe(true);

    const nextAction = tree.root.find(
      (node) => node.props.accessibilityLabel === 'Next' && typeof node.props.onPress === 'function'
    );
    renderer.act(() => {
      nextAction.props.onPress();
    });
    expect(onStatusChange).toHaveBeenCalledWith('next');
  });

  it('prompts for the project next action after completing the last next task', async () => {
    promptPreference.enabled = true;
    const project = { id: 'project-1', title: 'Launch plan', status: 'active' };
    const task = {
      id: 'task-1',
      title: 'Finish current step',
      status: 'next',
      projectId: 'project-1',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    } as any;
    const candidate = {
      id: 'task-2',
      title: 'Draft follow-up',
      status: 'someday',
      projectId: 'project-1',
      createdAt: '2026-01-02T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
    } as any;
    storeState.projects = [project];
    storeState._allProjects = [project];
    storeState._allTasks = [task, candidate];
    storeState._tasksById = new Map([[task.id, task], [candidate.id, candidate]]);
    const onStatusChange = vi.fn((status: string) => {
      const updatedTask = { ...task, status };
      storeState._allTasks = [updatedTask, candidate];
      storeState._tasksById = new Map([[updatedTask.id, updatedTask], [candidate.id, candidate]]);
    });

    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <SwipeableTaskItem
          task={task}
          isDark={false}
          tc={{
            taskItemBg: '#111111',
            border: '#222222',
            text: '#ffffff',
            secondaryText: '#999999',
            tint: '#3b82f6',
            onTint: '#ffffff',
            inputBg: '#222222',
            filterBg: '#333333',
            warning: '#f59e0b',
          } as any}
          onPress={vi.fn()}
          onStatusChange={onStatusChange}
          onDelete={vi.fn()}
        />
      );
    });

    const doneAction = tree.root.findByType(MoeCheckButton);
    await renderer.act(async () => {
      doneAction.props.onPress();
      await Promise.resolve();
    });

    expect(hasText(tree, "What's the next action?")).toBe(true);
    expect(hasText(tree, 'Draft follow-up')).toBe(true);

    const candidateAction = tree.root.find((node) => node.props.accessibilityLabel === 'Draft follow-up' && typeof node.props.onPress === 'function');
    await renderer.act(async () => {
      candidateAction.props.onPress();
      await Promise.resolve();
    });

    expect(updateTask).toHaveBeenCalledWith('task-2', { status: 'next' });
  });

  it('does not open the next-action prompt when the completion update fails', async () => {
    promptPreference.enabled = true;
    const project = { id: 'project-1', title: 'Launch plan', status: 'active' };
    const task = {
      id: 'task-1',
      title: 'Finish current step',
      status: 'next',
      projectId: 'project-1',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    } as any;
    const candidate = {
      id: 'task-2',
      title: 'Draft follow-up',
      status: 'someday',
      projectId: 'project-1',
      createdAt: '2026-01-02T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
    } as any;
    storeState.projects = [project];
    storeState._allProjects = [project];
    storeState._allTasks = [task, candidate];
    storeState._tasksById = new Map([[task.id, task], [candidate.id, candidate]]);
    const onStatusChange = vi.fn(async () => ({ success: false, error: 'Maximum focus limit reached' }));

    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <SwipeableTaskItem
          task={task}
          isDark={false}
          tc={{
            taskItemBg: '#111111',
            border: '#222222',
            text: '#ffffff',
            secondaryText: '#999999',
            tint: '#3b82f6',
            onTint: '#ffffff',
            inputBg: '#222222',
            filterBg: '#333333',
            warning: '#f59e0b',
          } as any}
          onPress={vi.fn()}
          onStatusChange={onStatusChange}
          onDelete={vi.fn()}
        />
      );
    });

    const doneAction = tree.root.findByType(MoeCheckButton);
    await renderer.act(async () => {
      doneAction.props.onPress();
      await Promise.resolve();
    });

    expect(hasText(tree, "What's the next action?")).toBe(false);
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({
      message: 'Maximum focus limit reached',
      tone: 'error',
    }));
  });

  it('reports a failed completion undo', async () => {
    let rejectUndo!: (error: Error) => void;
    undoTaskCompletion.mockImplementationOnce(() => new Promise<void>((_resolve, reject) => { rejectUndo = reject; }));
    const task = {
      id: 'task-undo',
      title: 'Finish current step',
      status: 'next',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    } as any;

    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <SwipeableTaskItem
          task={task}
          isDark={false}
          tc={{
            taskItemBg: '#111111',
            border: '#222222',
            text: '#ffffff',
            secondaryText: '#999999',
            tint: '#3b82f6',
            warning: '#f59e0b',
          } as any}
          onPress={vi.fn()}
          onStatusChange={vi.fn().mockResolvedValue({ success: true })}
          onDelete={vi.fn()}
        />
      );
    });

    const doneAction = tree.root.findByType(MoeCheckButton);
    await renderer.act(async () => {
      doneAction.props.onPress();
      await Promise.resolve();
    });

    const undoToast = showToast.mock.calls
      .map(([options]) => options)
      .find((options) => options?.actionLabel === 'Undo');
    expect(undoToast).toBeDefined();

    let pendingUndo!: Promise<void>;
    hapticsMocks.impactAsync.mockClear();
    renderer.act(() => { pendingUndo = undoToast.onAction(); });
    expect(hapticsMocks.impactAsync).toHaveBeenCalledOnce();
    expect(pendingUndo).toBeInstanceOf(Promise);
    expect(showToast).not.toHaveBeenCalledWith(expect.objectContaining({ message: 'Could not restore status' }));
    await renderer.act(async () => { rejectUndo(new Error('Could not restore status')); await pendingUndo; });

    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({
      message: 'Could not restore status',
      tone: 'error',
    }));
  });

  it.each(['#FFFFFF', '#6750A4'])('reveals legible task actions for dark accent %s without a right-swipe mutation', (accent) => {
    let tree!: renderer.ReactTestRenderer;
    const theme = customTheme(accent, true);
    renderer.act(() => {
      tree = renderer.create(
        <SwipeableTaskItem
          task={{ id: 'task-1', title: 'Plan release', status: 'next', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' } as any}
          isDark
          tc={theme}
          onPress={vi.fn()}
          onStatusChange={vi.fn()}
          onDelete={vi.fn()}
        />,
      );
    });

    expect(tree.root.findAll((node) => node.props.accessibilityLabel === 'Done action')).toHaveLength(0);
    revealActions(tree);
    expect(tree.root.findAllByType(MoeSwipeActionsTrack)).toHaveLength(1);
    const moreAction = tree.root.find((node) => node.props.accessibilityLabel === 'More' && typeof node.props.onPress === 'function');
    const deleteAction = tree.root.find((node) => node.props.accessibilityLabel === 'Delete task' && typeof node.props.onPress === 'function');
    expectSwipeButtonContrast(moreAction, 'MoreHorizontal', theme.onTint);
    expectSwipeButtonContrast(deleteAction, 'Trash2');
    expect(flattenStyle(moreAction.props.style)).toEqual(expect.objectContaining({
      alignSelf: 'stretch',
      width: 78,
    }));
    expect(tree.root.find((node) => flattenStyle(node.props.style).flexDirection === 'row'
      && flattenStyle(node.props.style).alignSelf === 'stretch')).toBeTruthy();
  });

  it('prevents a revealed delete callback from running after selection mode starts', async () => {
    const onDelete = vi.fn().mockResolvedValue({ success: true });
    const task = { id: 'task-stale-swipe', title: 'Do not delete', status: 'next', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' } as any;
    const renderRow = (selectionMode: boolean) => (
      <SwipeableTaskItem
        task={task}
        isDark={false}
        tc={{ taskItemBg: '#fff', border: '#ddd', text: '#111', secondaryText: '#666', tint: '#2563eb', warning: '#f59e0b' } as any}
        onPress={vi.fn()}
        onStatusChange={vi.fn()}
        onDelete={onDelete}
        selectionMode={selectionMode}
        onToggleSelect={vi.fn()}
      />
    );
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => { tree = renderer.create(renderRow(false)); });
    revealActions(tree);
    const staleDelete = tree.root.find((node) => node.props.accessibilityLabel === 'Delete task' && typeof node.props.onPress === 'function').props.onPress;
    renderer.act(() => { tree.update(renderRow(true)); });
    await renderer.act(async () => { staleDelete(); await Promise.resolve(); });
    expect(onDelete).not.toHaveBeenCalled();
  });

  it('identifies the deleted task and replaces older task undo messages', async () => {
    const task = { id: 'task-delete-toast', title: 'Buy eggs', status: 'next', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' } as any;
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <SwipeableTaskItem
          task={task}
          isDark={false}
          tc={{ taskItemBg: '#fff', border: '#ddd', text: '#111', secondaryText: '#666', tint: '#2563eb', warning: '#f59e0b' } as any}
          onPress={vi.fn()}
          onStatusChange={vi.fn()}
          onDelete={() => { storeState._tasksById.set(task.id, { ...task, deletedAt: '2026-06-01T12:00:00Z' }); }}
        />,
      );
    });
    revealActions(tree);
    const deleteAction = tree.root.find((node) => node.props.accessibilityLabel === 'Delete task' && typeof node.props.onPress === 'function');
    await renderer.act(async () => { deleteAction.props.onPress(); await Promise.resolve(); await Promise.resolve(); });

    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({
      message: 'Buy eggs moved to Trash',
      replaceKey: 'task-undo',
    }));
  });

  it.each([
    { lastStep: false, edited: true, reload: false }, { lastStep: true, edited: true, reload: false },
    { lastStep: false, edited: false, reload: false }, { lastStep: true, edited: false, reload: false },
    { lastStep: false, edited: true, reload: true }, { lastStep: false, edited: false, reload: true },
  ])('undoes a recurring completion at 10s of an Android 15s action window (last step $lastStep, edited $edited, reload $reload)', async ({ lastStep, edited, reload }) => {
    const core = await vi.importActual<typeof import('@mindwtr/core')>('@mindwtr/core');
    const { useTaskStore: store } = core;
    const originalState = store.getState();
    const os = Platform.OS;
    const started = '2026-10-01T10:00:00.000Z';
    const parent: import('@mindwtr/core').Task = {
      id: 'daily-packing', title: 'Pack samples', status: 'next', recurrence: 'daily',
      checklist: lastStep ? [{ id: 'seal', title: 'Seal box', isCompleted: false }] : [],
      taskMode: lastStep ? 'list' : 'task', tags: [], contexts: [], createdAt: started, updatedAt: started,
    };
    let tree: renderer.ReactTestRenderer | undefined;
    vi.useFakeTimers();
    vi.setSystemTime(new Date(started));
    try {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
      vi.mocked(AccessibilityInfo.getRecommendedTimeoutMillis).mockResolvedValue(15_000);
      core.setStorageAdapter({
        getData: async () => ({ tasks: [], projects: [], sections: [], areas: [], settings: {} }),
        saveData: async () => {},
      });
      store.setState({ _allTasks: [parent] });
      toastMode.realProvider = true;
      toastMode.readStore = store.getState;
      undoTaskCompletion.mockImplementation(core.undoTaskCompletion);
      getChecklistProgress.mockImplementation(core.getChecklistProgress);
      renderer.act(() => {
        tree = renderer.create(<ToastProvider><SwipeableTaskItem
          task={parent} isDark={false} tc={customTheme('#2563eb', false)} onPress={vi.fn()}
          onStatusChange={async status => {
            const result = await store.getState().moveTask(parent.id, status);
            if (reload) store.setState({ _allTasks: structuredClone(store.getState()._allTasks) });
            return result;
          }} onDelete={vi.fn()}
        /></ToastProvider>);
      });
      const root = tree!.root;
      if (lastStep) {
        renderer.act(() => root.find(node => node.props.accessibilityLabel === 'checklist.progress').props.onPress());
        const step = root.find(node => node.props.accessibilityLabel === 'Seal box');
        renderer.act(() => step.props.onPress());
        expect(step.props.accessibilityState.checked).toBe(true);
        expect(store.getState()._tasksById.get(parent.id)?.status).toBe('next');
        // Cover the bounded fallback too when the fake display emits no frame.
        await renderer.act(async () => { await vi.advanceTimersByTimeAsync(48); });
      } else {
        await renderer.act(async () => { root.findByType(MoeCheckButton).props.onPress(); });
      }
      const successor = store.getState().tasks.find(task => task.id !== parent.id)!;
      expect(successor).toBeDefined();
      expect(store.getState()._tasksById.get(parent.id)?.status).toBe('done');
      await renderer.act(async () => { await vi.advanceTimersByTimeAsync(8000); });
      if (edited) {
        await store.getState().updateTask(successor.id, { title: 'Edited on another device' });
      }
      await renderer.act(async () => { await vi.advanceTimersByTimeAsync(2000); });
      const undoButton = root.find(node => node.props.accessibilityRole === 'button' && flattenText(node.props.children) === 'Undo');
      await renderer.act(async () => { await undoButton.props.onPress(); });
      expect(undoTaskCompletion).toHaveBeenCalledTimes(1);
      expect(store.getState()._tasksById.get(parent.id)?.status).toBe('next');
      if (lastStep) expect(store.getState()._tasksById.get(parent.id)?.checklist).toEqual(parent.checklist);
      const next = store.getState()._tasksById.get(successor.id)!;
      if (edited) {
        expect(next.deletedAt).toBeFalsy();
        expect(next.title).toBe('Edited on another device');
        await renderer.act(async () => { await vi.advanceTimersByTimeAsync(200); });
        expect(JSON.stringify(tree!.toJSON())).toContain('The changed next occurrence was kept.');
      } else {
        expect(next.deletedAt).toBeTruthy();
      }
    } finally {
      renderer.act(() => tree?.unmount());
      toastMode.realProvider = false;
      toastMode.readStore = undefined;
      await core.flushPendingSave();
      core.resetForTests();
      store.setState(originalState);
      vi.mocked(AccessibilityInfo.getRecommendedTimeoutMillis).mockImplementation(async ms => ms);
      Object.defineProperty(Platform, 'OS', { configurable: true, value: os });
      vi.useRealTimers();
    }
  });

  it('keeps the real completion toast claimed until the real row Undo promise settles', async () => {
    vi.useFakeTimers();
    toastMode.realProvider = true;
    let rejectUndo!: (error: Error) => void;
    undoTaskCompletion.mockImplementationOnce((taskId: string) => {
      expect(taskId).toBe('task-provider-undo');
      return new Promise<void>((_resolve, reject) => { rejectUndo = reject; });
    });
    const task = {
      id: 'task-provider-undo', title: 'Provider integration', status: 'next', isFocusedToday: true,
      createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    } as any;
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(<ToastProvider><SwipeableTaskItem
        task={task} isDark={false} tc={{
          taskItemBg: '#111111', cardBg: '#111111', bg: '#000000', border: '#222222', text: '#ffffff',
          secondaryText: '#999999', tint: '#3b82f6', onTint: '#ffffff', success: '#16a34a',
          warning: '#f59e0b', danger: '#dc2626', inputBg: '#222222', filterBg: '#333333',
        } as any}
        onPress={vi.fn()} onStatusChange={vi.fn().mockResolvedValue({ success: true })} onDelete={vi.fn()}
      /></ToastProvider>);
    });
    const doneAction = tree.root.findByType(MoeCheckButton);
    await renderer.act(async () => { doneAction.props.onPress(); await Promise.resolve(); });
    const undoButton = tree.root.find(
      (node) => node.props.accessibilityRole === 'button' && flattenText(node.props.children) === 'Undo'
    );
    let pending!: Promise<void>;
    renderer.act(() => { pending = undoButton.props.onPress(); });
    expect(pending).toBeInstanceOf(Promise);
    expect(undoButton.props.disabled).toBe(true);
    await renderer.act(async () => { rejectUndo(new Error('Could not restore status')); await pending; });
    renderer.act(() => { vi.advanceTimersByTime(120); });
    expect(tree.root.findAllByType('Text' as any)
      .filter((node) => node.props.children === 'Could not restore status')).toHaveLength(1);
    expect(tree.root.findByType(MoeCheckButton).props.disabled).toBe(false);
    renderer.act(() => tree.unmount());
    toastMode.realProvider = false;
    vi.useRealTimers();
  });

  it('keeps the next-action prompt open when promoting a candidate fails', async () => {
    promptPreference.enabled = true;
    const project = { id: 'project-1', title: 'Launch plan', status: 'active' };
    const task = {
      id: 'task-1',
      title: 'Finish current step',
      status: 'next',
      projectId: 'project-1',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    } as any;
    const candidate = {
      id: 'task-2',
      title: 'Draft follow-up',
      status: 'someday',
      projectId: 'project-1',
      createdAt: '2026-01-02T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
    } as any;
    storeState.projects = [project];
    storeState._allProjects = [project];
    storeState._allTasks = [task, candidate];
    storeState._tasksById = new Map([[task.id, task], [candidate.id, candidate]]);
    updateTask.mockResolvedValueOnce({ success: false, error: 'Project is locked' });
    const onStatusChange = vi.fn((status: string) => {
      const updatedTask = { ...task, status };
      storeState._allTasks = [updatedTask, candidate];
      storeState._tasksById = new Map([[updatedTask.id, updatedTask], [candidate.id, candidate]]);
      return Promise.resolve({ success: true });
    });

    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <SwipeableTaskItem
          task={task}
          isDark={false}
          tc={{
            taskItemBg: '#111111',
            border: '#222222',
            text: '#ffffff',
            secondaryText: '#999999',
            tint: '#3b82f6',
            onTint: '#ffffff',
            inputBg: '#222222',
            filterBg: '#333333',
            warning: '#f59e0b',
          } as any}
          onPress={vi.fn()}
          onStatusChange={onStatusChange}
          onDelete={vi.fn()}
        />
      );
    });

    const doneAction = tree.root.findByType(MoeCheckButton);
    await renderer.act(async () => {
      doneAction.props.onPress();
      await Promise.resolve();
    });

    const candidateAction = tree.root.find((node) => node.props.accessibilityLabel === 'Draft follow-up' && typeof node.props.onPress === 'function');
    await renderer.act(async () => {
      candidateAction.props.onPress();
      await Promise.resolve();
    });

    expect(hasText(tree, "What's the next action?")).toBe(true);
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({
      message: 'Project is locked',
      tone: 'error',
    }));
  });

  it('can add a new project next action from the completion prompt', async () => {
    promptPreference.enabled = true;
    const project = { id: 'project-1', title: 'Launch plan', status: 'active' };
    const task = {
      id: 'task-1',
      title: 'Finish current step',
      status: 'next',
      projectId: 'project-1',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    } as any;
    storeState.projects = [project];
    storeState._allProjects = [project];
    storeState._allTasks = [task];
    storeState._tasksById = new Map([[task.id, task]]);
    const onStatusChange = vi.fn((status: string) => {
      const updatedTask = { ...task, status };
      storeState._allTasks = [updatedTask];
      storeState._tasksById = new Map([[updatedTask.id, updatedTask]]);
    });

    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <SwipeableTaskItem
          task={task}
          isDark={false}
          tc={{
            taskItemBg: '#111111',
            border: '#222222',
            text: '#ffffff',
            secondaryText: '#999999',
            tint: '#3b82f6',
            onTint: '#ffffff',
            inputBg: '#222222',
            filterBg: '#333333',
            warning: '#f59e0b',
          } as any}
          onPress={vi.fn()}
          onStatusChange={onStatusChange}
          onDelete={vi.fn()}
        />
      );
    });

    const doneAction = tree.root.findByType(MoeCheckButton);
    await renderer.act(async () => {
      doneAction.props.onPress();
      await Promise.resolve();
    });

    const input = tree.root.find((node) => node.props.accessibilityLabel === 'Add a new next action');
    renderer.act(() => {
      input.props.onChangeText('Call Alex');
    });

    const addButton = tree.root.find((node) => node.props.accessibilityLabel === 'Add next action' && typeof node.props.onPress === 'function');
    await renderer.act(async () => {
      addButton.props.onPress();
      await Promise.resolve();
    });

    expect(addTask).toHaveBeenCalledWith('Call Alex', {
      status: 'next',
      projectId: 'project-1',
      sectionId: undefined,
    });
  });

  it('cancels pending checklist flushes when deleting a task', () => {
    vi.useFakeTimers();
    const onDelete = vi.fn();
    const task = {
      id: 'task-1',
      title: 'Pay rent',
      status: 'inbox',
      checklist: [{ id: 'item-1', title: 'Confirm amount', isCompleted: false }],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    } as any;
    storeState.tasks = [task];
    getChecklistProgress.mockImplementation((value: any) => {
      const checklist = value?.checklist ?? [];
      if (!checklist.length) return null;
      const completed = checklist.filter((entry: any) => entry.isCompleted).length;
      return {
        completed,
        total: checklist.length,
        percent: completed / checklist.length,
      };
    });

    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <SwipeableTaskItem
          task={task}
          isDark={false}
          tc={{
            taskItemBg: '#111111',
            border: '#222222',
            text: '#ffffff',
            secondaryText: '#999999',
            tint: '#3b82f6',
            warning: '#f59e0b',
          } as any}
          onPress={vi.fn()}
          onStatusChange={vi.fn()}
          onDelete={onDelete}
        />
      );
    });

    const checklistProgressButton = tree.root.find((node) => node.props.accessibilityLabel === 'checklist.progress');
    renderer.act(() => {
      checklistProgressButton.props.onPress();
    });

    const checklistItemButton = tree.root.find(
      (node) => node.props.accessibilityLabel === 'Confirm amount' && typeof node.props.onPress === 'function'
    );
    renderer.act(() => {
      checklistItemButton.props.onPress();
    });

    expect(updateTask).not.toHaveBeenCalled();

    revealActions(tree);
    const deleteAction = tree.root.find(
      (node) => node.props.accessibilityLabel === 'Delete task' && typeof node.props.onPress === 'function'
    );
    renderer.act(() => {
      deleteAction.props.onPress();
    });

    renderer.act(() => {
      tree.unmount();
      vi.runAllTimers();
    });

    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(updateTask).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('uses the body of a list-mode task to expand checklist execution and keeps editing explicit', () => {
    translate.overrides = { 'taskEdit.addItem': 'Add Item' };
    const expandedRows = new Set(['tag-B/list-task']);
    const onPress = vi.fn();
    const task = {
      id: 'list-task',
      title: 'Pack samples',
      status: 'next',
      taskMode: 'list',
      checklist: ['Label envelope', 'Count samples', 'Seal box', 'Post', 'File receipt']
        .map((title, i) => ({ id: String(i), title, isCompleted: i < 2 })),
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    } as any;
    storeState._allTasks = [task];
    getChecklistProgress.mockReturnValue({ completed: 2, total: 5, percent: 0.4 });

    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(<SwipeableTaskItem
        task={task}
        checklistRowKey="tag-A/list-task"
        expandedChecklistRows={expandedRows}
        isDark={false}
        tc={{ taskItemBg: '#111', border: '#222', text: '#fff', secondaryText: '#999', tint: '#3b82f6', success: '#16a34a', onTint: '#fff', warning: '#f59e0b' } as any}
        onPress={onPress}
        onStatusChange={vi.fn()}
        onDelete={vi.fn()}
      />);
    });

    const row = tree.root.find(node => (
      typeof node.props.accessibilityLabel === 'string'
      && node.props.accessibilityLabel.startsWith('Pack samples')
      && typeof node.props.onPress === 'function'
    ));
    expect(row.props.accessibilityState?.expanded).toBe(false);
    expect(row.props.accessibilityHint).toBe('Double-tap to expand checklist steps.');
    const actionNames = () => row.props.accessibilityActions.map((action: { name: string }) => action.name);
    const perform = (name: string) => row.props.onAccessibilityAction({ nativeEvent: { actionName: name } });
    expect(actionNames()).toContain('expand');
    expect(actionNames()).not.toContain('collapse');
    renderer.act(() => { perform('expand'); perform('expand'); });
    expect([...expandedRows]).toEqual(['tag-B/list-task', 'tag-A/list-task']);
    expect(row.props.accessibilityState.expanded).toBe(true);
    expect(tree.root.find(node => node.props.accessibilityLabel === 'Seal box')).toBeTruthy();
    expect(actionNames()).toContain('collapse');
    expect(actionNames()).not.toContain('expand');
    renderer.act(() => { perform('collapse'); perform('collapse'); });
    expect([...expandedRows]).toEqual(['tag-B/list-task']);
    expect(row.props.accessibilityState.expanded).toBe(false);
    expect(tree.root.findAll(node => node.props.accessibilityLabel === 'Seal box')).toHaveLength(0);
    const progress = tree.root.find(node => node.props.accessibilityLabel === 'checklist.progress');
    expect(progress.props.accessibilityValue?.text).toBe('2/5');
    expect(progress.props.unstable_pressDelay).toBe(0);
    renderer.act(() => progress.props.onPress());
    expect(progress.props.accessibilityState.expanded).toBe(true);
    expect(row.props.accessibilityState.expanded).toBe(true);
    expect(row.props.accessibilityHint).toBe('Double-tap to collapse checklist steps.');

    expect(onPress).not.toHaveBeenCalled();
    expect(tree.root.find(node => node.props.accessibilityLabel === 'Seal box')).toBeTruthy();
    const edit = tree.root.find(node => node.props.accessibilityLabel === 'Edit: Checklist');
    expect(edit.props.unstable_pressDelay).toBe(0);
    renderer.act(() => edit.props.onPress());
    expect(onPress).toHaveBeenCalledExactlyOnceWith('checklist');
    expect(tree.root.findAll(node => node.props.accessibilityLabel === 'Add Item')).toHaveLength(0);
    renderer.act(() => tree.unmount());
  });

  it.each(['checklist item', 'task completion'] as const)('replays a preview %s tap against the authoritative task', async (operation) => {
    const core = await vi.importActual<typeof import('@mindwtr/core')>('@mindwtr/core');
    const originalState = core.useTaskStore.getState();
    const originalAdapter = core.getStorageAdapter();
    const preview: Task = {
      id: 'startup-checklist', title: 'Restock', status: 'inbox', taskMode: 'task', recurrence: 'daily',
      contexts: [], tags: [], createdAt: '2026-09-01T09:00:00.000Z', updatedAt: '2026-09-01T09:00:00.000Z',
      checklist: [{ id: 'x', title: 'First item', isCompleted: false }],
    };
    const canonical: Task = { ...preview, status: 'next', isFocusedToday: true, checklist: [
      { id: 'x', title: 'Renamed on disk', isCompleted: false },
      { id: 'y', title: 'Disk-only item', isCompleted: false },
    ] };
    let release!: () => void;
    const readGate = new Promise<void>((resolve) => { release = resolve; });
    const saveData = vi.fn<(data: AppData) => Promise<void>>().mockResolvedValue(undefined);
    core.setStorageAdapter({
      getData: async () => {
        await readGate;
        return { tasks: [canonical], projects: [], areas: [], sections: [], settings: { deviceId: 'local' } };
      },
      saveData,
    }, { waitForInitialLoad: true });
    core.useTaskStore.setState({ _allTasks: [preview] });
    storeState._allTasks = [preview];
    const unsubscribe = core.useTaskStore.subscribe((state) => { storeState._allTasks = state._allTasks; });
    updateTask.mockImplementation(core.useTaskStore.getState().updateTask);
    undoTaskCompletion.mockImplementation(core.undoTaskCompletion);
    getChecklistProgress.mockReturnValue({ completed: 0, total: 1, percent: 0 });
    const loaded = core.useTaskStore.getState().fetchData();
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      await renderer.act(async () => {
        tree = renderer.create(<SwipeableTaskItem task={preview} isDark={false} hideDetails
          onStatusChange={(status) => core.useTaskStore.getState().moveTask(preview.id, status)}
          tc={{ taskItemBg: '#fff', border: '#aaa', text: '#111', secondaryText: '#555', tint: '#345', success: '#173', onTint: '#fff' } as any} />);
      });
      if (operation === 'checklist item') {
        const row = tree!.root.find((node) => node.props.accessibilityLabel?.startsWith?.('Restock')
          && typeof node.props.onPress === 'function');
        renderer.act(() => row.props.onPress());
        await renderer.act(async () => {
          tree!.root.find((node) => node.props.accessibilityLabel === 'First item').props.onPress();
        });
      } else {
        await renderer.act(async () => { tree!.root.findByType(MoeCheckButton).props.onPress(); });
      }
      expect(saveData).not.toHaveBeenCalled();
      await renderer.act(async () => { release(); await loaded; });
      await core.flushPendingSave();
      const undo = showToast.mock.calls.find(([toast]) => toast.actionLabel === 'Undo')?.[0];
      if (operation === 'checklist item') {
        const tasks = saveData.mock.lastCall![0].tasks;
        expect(tasks).toHaveLength(1);
        expect(tasks[0]).toMatchObject({
          id: preview.id, status: 'next', checklist: [
            { id: 'x', title: 'Renamed on disk', isCompleted: true },
            { id: 'y', title: 'Disk-only item', isCompleted: false },
          ],
        });
        expect(undo).toBeUndefined();
      } else {
        expect(core.useTaskStore.getState().tasks.map((task) => task.status)).toEqual(['done', 'next']);
        expect(undo).toBeDefined();
        await renderer.act(async () => { await undo.onAction(); });
        await core.flushPendingSave();
        const active = saveData.mock.lastCall![0].tasks.filter((task) => !task.deletedAt);
        expect(active).toHaveLength(1);
        expect(active[0]).toMatchObject({ id: preview.id, status: 'next', isFocusedToday: true, checklist: canonical.checklist });
      }
    } finally {
      release();
      await loaded;
      if (tree) await renderer.act(async () => { tree!.unmount(); });
      unsubscribe();
      await core.flushPendingSave();
      core.resetForTests();
      core.setStorageAdapter(originalAdapter);
      core.useTaskStore.setState(originalState, true);
    }
  });

  it.each([false, true])('completes and offers undo for a historical task-mode final item (recurring: %s)', async (recurring) => {
    const onPress = vi.fn();
    const task = {
      id: 'historical-checklist-task',
      title: 'Restock bathroom',
      status: 'next',
      taskMode: 'task',
      recurrence: recurring ? 'weekly' : undefined,
      checklist: [
        { id: 'item-1', title: 'Buy face wash', isCompleted: true },
        { id: 'item-2', title: 'Buy toothpaste', isCompleted: true },
        { id: 'item-3', title: 'Buy soap', isCompleted: false },
      ],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    } as any;
    const receipt = {
      taskId: task.id, completedAt: '2026-09-17T12:00:00Z',
      successor: { id: 'restock-next', status: 'next', rev: 1, revBy: 'local', updatedAt: '2026-09-17T12:00:00Z' },
    };
    storeState._allTasks = [task];
    getChecklistProgress.mockReturnValue({ completed: 2, total: 3, percent: 2 / 3 });
    updateTask.mockImplementation(async (_taskId: string, updates: any) => {
      storeState._allTasks = [{ ...task, ...updates }];
      return { success: true, recurringCompletion: recurring ? receipt : undefined };
    });

    let tree!: renderer.ReactTestRenderer;
    await renderer.act(async () => {
      tree = renderer.create(<SwipeableTaskItem
        task={task}
        isDark={false}
        tc={{ taskItemBg: '#111', border: '#222', text: '#fff', secondaryText: '#999', tint: '#3b82f6', success: '#16a34a', onTint: '#fff', warning: '#f59e0b' } as any}
        onPress={onPress}
        onStatusChange={vi.fn()}
        onDelete={vi.fn()}
        hideDetails
      />);
    });

    expect(tree.root.find(node => node.props.accessibilityLabel === 'checklist.progress')).toBeTruthy();
    const row = tree.root.find(node => (
      typeof node.props.accessibilityLabel === 'string'
      && node.props.accessibilityLabel.startsWith('Restock bathroom')
      && typeof node.props.onPress === 'function'
    ));
    renderer.act(() => row.props.onPress());

    expect(onPress).not.toHaveBeenCalled();
    expect(tree.root.find(node => node.props.accessibilityLabel === 'Buy soap')).toBeTruthy();
    expect(tree.root.find(node => node.props.accessibilityLabel === 'Edit: Checklist')).toBeTruthy();

    await renderer.act(async () => {
      tree.root.find(node => node.props.accessibilityLabel === 'Buy soap').props.onPress();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(updateTask).toHaveBeenCalledWith('historical-checklist-task', {
      checklist: [
        { id: 'item-1', title: 'Buy face wash', isCompleted: true },
        { id: 'item-2', title: 'Buy toothpaste', isCompleted: true },
        { id: 'item-3', title: 'Buy soap', isCompleted: true },
      ],
      status: 'done',
    });
    const completionToast = showToast.mock.calls.find(([options]) => options?.actionLabel === 'Undo')?.[0];
    expect(completionToast).toBeTruthy();
    await completionToast.onAction();
    expect(undoTaskCompletion).toHaveBeenCalledWith('historical-checklist-task', 'next', false, {
      ...(recurring ? { recurringCompletion: receipt, onSuccessorPreserved: expect.any(Function) } : {}),
      restoreUpdates: {
        checklist: [
          { id: 'item-1', title: 'Buy face wash', isCompleted: true },
          { id: 'item-2', title: 'Buy toothpaste', isCompleted: true },
          { id: 'item-3', title: 'Buy soap', isCompleted: false },
        ],
      },
      expectedCurrent: {
        status: 'done',
        checklist: [
          { id: 'item-1', title: 'Buy face wash', isCompleted: true },
          { id: 'item-2', title: 'Buy toothpaste', isCompleted: true },
          { id: 'item-3', title: 'Buy soap', isCompleted: true },
        ],
      },
    });
    if (recurring) {
      undoTaskCompletion.mock.lastCall![3].onSuccessorPreserved();
      expect(showToast).toHaveBeenLastCalledWith({ tone: 'info', message: 'Completion undone. The changed next occurrence was kept.' });
    }
    renderer.act(() => tree.unmount());
  });

  it('keeps list progress visible in compact rows while multi-select owns the body press', () => {
    const onToggleSelect = vi.fn();
    const task = {
      id: 'list-task-select', title: 'Select release', status: 'next', taskMode: 'list',
      checklist: [{ id: 'item-1', title: 'Build', isCompleted: false }],
      createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    } as any;
    storeState._allTasks = [task];
    getChecklistProgress.mockReturnValue({ completed: 0, total: 1, percent: 0 });

    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => { tree = renderer.create(<SwipeableTaskItem
      task={task}
      isDark={false}
      tc={{ taskItemBg: '#111', border: '#222', text: '#fff', secondaryText: '#999', tint: '#3b82f6', success: '#16a34a', onTint: '#fff', warning: '#f59e0b' } as any}
      onPress={vi.fn()}
      onStatusChange={vi.fn()}
      onDelete={vi.fn()}
      onToggleSelect={onToggleSelect}
      selectionMode
      hideDetails
    />); });

    const progress = tree.root.find(node => node.props.accessibilityLabel === 'checklist.progress');
    expect(progress.props.accessibilityState).toEqual({ disabled: true, expanded: false });
    const row = tree.root.find(node => (
      typeof node.props.accessibilityLabel === 'string'
      && node.props.accessibilityLabel.startsWith('Select release')
      && typeof node.props.onPress === 'function'
    ));
    renderer.act(() => row.props.onPress());
    expect(onToggleSelect).toHaveBeenCalledOnce();
    expect(tree.root.findAll(node => node.props.accessibilityLabel === 'Build')).toHaveLength(0);
  });

  it('lets a read-only list expand for inspection but keeps every checklist mutation disabled', () => {
    const task = {
      id: 'list-task-readonly', title: 'Archived release', status: 'archived', taskMode: 'list',
      checklist: [{ id: 'item-1', title: 'Build', isCompleted: true }],
      createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    } as any;
    storeState._allTasks = [task];
    getChecklistProgress.mockReturnValue({ completed: 1, total: 1, percent: 1 });

    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => { tree = renderer.create(<SwipeableTaskItem
      task={task}
      isDark={false}
      tc={{ taskItemBg: '#111', border: '#222', text: '#fff', secondaryText: '#999', tint: '#3b82f6', success: '#16a34a', onTint: '#fff', warning: '#f59e0b' } as any}
      onPress={vi.fn()}
      onStatusChange={vi.fn()}
      onDelete={vi.fn()}
      interactionDisabled
    />); });

    const row = tree.root.find(node => (
      typeof node.props.accessibilityLabel === 'string'
      && node.props.accessibilityLabel.startsWith('Archived release')
      && typeof node.props.onPress === 'function'
    ));
    expect(row.props.accessibilityActions.map((action: { name: string }) => action.name)).toEqual(['activate', 'expand']);
    renderer.act(() => row.props.onAccessibilityAction({ nativeEvent: { actionName: 'expand' } }));
    const item = tree.root.find(node => node.props.accessibilityLabel === 'Build');
    expect(item.props.accessibilityState).toEqual({ checked: true, disabled: true });
    expect(item.props.onPress).toBeUndefined();
    expect(tree.root.findAll(node => node.props.accessibilityLabel === 'Edit: Checklist')).toHaveLength(0);
    renderer.act(() => tree.unmount());
  });

  it('persists the final checklist tick atomically, celebrates the parent, and undoes to the exact prior snapshot', async () => {
    const task = {
      id: 'list-task-final',
      title: 'Ship release',
      projectId: 'project-1',
      status: 'next',
      taskMode: 'list',
      checklist: [
        { id: 'item-1', title: 'Build', isCompleted: true },
        { id: 'item-2', title: 'Upload', isCompleted: false },
      ],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    } as any;
    storeState._allTasks = [task];
    storeState._allProjects = [{ id: 'project-1', title: 'Release', status: 'active' }];
    getChecklistProgress.mockImplementation((value: any) => {
      const checklist = value?.checklist ?? [];
      return checklist.length ? {
        completed: checklist.filter((item: any) => item.isCompleted).length,
        total: checklist.length,
        percent: checklist.filter((item: any) => item.isCompleted).length / checklist.length,
      } : null;
    });
    updateTask.mockImplementation(async (_taskId: string, updates: any) => {
      storeState._allTasks = [{ ...task, ...updates }];
      return { success: true };
    });
    const celebration = vi.fn();
    const unsubscribe = subscribeListCompleted(celebration);

    let tree!: renderer.ReactTestRenderer;
    try {
      await renderer.act(async () => {
        tree = renderer.create(<SwipeableTaskItem
          task={task}
          isDark={false}
          tc={{ taskItemBg: '#111', border: '#222', text: '#fff', secondaryText: '#999', tint: '#3b82f6', success: '#16a34a', onTint: '#fff', warning: '#f59e0b' } as any}
          onPress={vi.fn()}
          onStatusChange={vi.fn()}
          onDelete={vi.fn()}
        />);
      });
      renderer.act(() => tree.root.find(node => node.props.accessibilityLabel === 'checklist.progress').props.onPress());
      expect(tree.root.findByProps({ testID: 'list-parent-completion-control' }).props.style).toEqual(
        expect.objectContaining({ alignSelf: 'flex-start' }),
      );
      await renderer.act(async () => {
        tree.root.find(node => node.props.accessibilityLabel === 'Upload').props.onPress();
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(updateTask).toHaveBeenCalledWith('list-task-final', {
        checklist: [
          { id: 'item-1', title: 'Build', isCompleted: true },
          { id: 'item-2', title: 'Upload', isCompleted: true },
        ],
        status: 'done',
      });
      expect(celebration).toHaveBeenCalledWith(expect.objectContaining({ projectId: 'project-1', title: 'Release' }));
      const completionToast = showToast.mock.calls.find(([options]) => options?.actionLabel === 'Undo')?.[0];
      expect(completionToast).toBeTruthy();
      await completionToast.onAction();
      expect(undoTaskCompletion).toHaveBeenCalledWith('list-task-final', 'next', false, {
        restoreUpdates: {
          checklist: [
            { id: 'item-1', title: 'Build', isCompleted: true },
            { id: 'item-2', title: 'Upload', isCompleted: false },
          ],
        },
        expectedCurrent: {
          status: 'done',
          checklist: [
            { id: 'item-1', title: 'Build', isCompleted: true },
            { id: 'item-2', title: 'Upload', isCompleted: true },
          ],
        },
      });
    } finally {
      renderer.act(() => tree.unmount());
      unsubscribe();
    }
  });

  it('expires the final-step undo after a newer checklist edit', async () => {
    const task = {
      id: 'list-task-stale-undo',
      title: 'Ship release',
      projectId: 'project-1',
      status: 'next',
      taskMode: 'list',
      checklist: [
        { id: 'item-1', title: 'Build', isCompleted: true },
        { id: 'item-2', title: 'Upload', isCompleted: false },
      ],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    } as any;
    storeState._allTasks = [task];
    storeState._allProjects = [{ id: 'project-1', title: 'Release', status: 'active' }];
    getChecklistProgress.mockImplementation((value: any) => {
      const checklist = value?.checklist ?? [];
      return checklist.length ? {
        completed: checklist.filter((item: any) => item.isCompleted).length,
        total: checklist.length,
        percent: checklist.filter((item: any) => item.isCompleted).length / checklist.length,
      } : null;
    });
    updateTask.mockImplementation(async (_taskId: string, updates: any) => {
      const latest = storeState._allTasks[0];
      storeState._allTasks = [{ ...latest, ...updates, updatedAt: '2026-01-01T00:01:00.000Z' }];
      return { success: true };
    });

    let tree!: renderer.ReactTestRenderer;
    await renderer.act(async () => {
      tree = renderer.create(<SwipeableTaskItem
        task={task}
        isDark={false}
        tc={{ taskItemBg: '#111', border: '#222', text: '#fff', secondaryText: '#999', tint: '#3b82f6', success: '#16a34a', onTint: '#fff', warning: '#f59e0b' } as any}
        onPress={vi.fn()}
        onStatusChange={vi.fn()}
        onDelete={vi.fn()}
      />);
    });
    renderer.act(() => tree.root.find(node => node.props.accessibilityLabel === 'checklist.progress').props.onPress());
    await renderer.act(async () => {
      tree.root.find(node => node.props.accessibilityLabel === 'Upload').props.onPress();
      await Promise.resolve();
      await Promise.resolve();
    });

    const completionToast = showToast.mock.calls.find(([options]) => options?.actionLabel === 'Undo')?.[0];
    expect(completionToast).toBeTruthy();
    storeState._allTasks = [{
      ...storeState._allTasks[0],
      checklist: [
        { id: 'item-1', title: 'Build v2', isCompleted: true },
        { id: 'item-2', title: 'Upload', isCompleted: true },
        { id: 'item-3', title: 'Notify Tibo', isCompleted: false },
      ],
      updatedAt: '2026-01-01T00:02:00.000Z',
    }];
    undoTaskCompletion.mockClear();

    await completionToast.onAction();

    expect(undoTaskCompletion).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({
      message: 'This task changed after completion. Undo is no longer available.',
      tone: 'error',
    }));
    renderer.act(() => tree.unmount());
  });

  it('rebases queued checklist item intent onto a newer checklist snapshot', async () => {
    const task = {
      id: 'list-task-rebase',
      title: 'Ship release',
      status: 'next',
      taskMode: 'list',
      checklist: [
        { id: 'item-1', title: 'Build', isCompleted: false },
        { id: 'item-2', title: 'Upload', isCompleted: false },
        { id: 'item-3', title: 'Announce', isCompleted: false },
      ],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    } as any;
    storeState._allTasks = [task];
    getChecklistProgress.mockImplementation((value: any) => {
      const checklist = value?.checklist ?? [];
      return checklist.length ? {
        completed: checklist.filter((item: any) => item.isCompleted).length,
        total: checklist.length,
        percent: checklist.filter((item: any) => item.isCompleted).length / checklist.length,
      } : null;
    });
    let finishFirst!: (value: { success: boolean }) => void;
    updateTask
      .mockImplementationOnce(() => new Promise((resolve) => { finishFirst = resolve; }))
      .mockImplementationOnce(async (_taskId: string, updates: any) => {
        storeState._allTasks = [{ ...storeState._allTasks[0], ...updates }];
        return { success: true };
      });

    let tree!: renderer.ReactTestRenderer;
    await renderer.act(async () => {
      tree = renderer.create(<SwipeableTaskItem
        task={task}
        isDark={false}
        tc={{ taskItemBg: '#111', border: '#222', text: '#fff', secondaryText: '#999', tint: '#3b82f6', success: '#16a34a', onTint: '#fff', warning: '#f59e0b' } as any}
        onPress={vi.fn()}
        onStatusChange={vi.fn()}
        onDelete={vi.fn()}
      />);
    });
    renderer.act(() => tree.root.find(node => node.props.accessibilityLabel === 'checklist.progress').props.onPress());
    renderer.act(() => {
      tree.root.find(node => node.props.accessibilityLabel === 'Build').props.onPress();
      tree.root.find(node => node.props.accessibilityLabel === 'Upload').props.onPress();
    });
    expect(updateTask).toHaveBeenCalledTimes(1);

    storeState._allTasks = [{
      ...task,
      checklist: [
        { id: 'item-1', title: 'Build v2', isCompleted: true },
        { id: 'item-2', title: 'Upload', isCompleted: false },
        { id: 'item-3', title: 'Announce', isCompleted: false },
        { id: 'item-4', title: 'Notify Tibo', isCompleted: false },
      ],
      updatedAt: '2026-01-01T00:01:00.000Z',
    }];
    await renderer.act(async () => {
      finishFirst({ success: true });
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(updateTask).toHaveBeenCalledTimes(2);
    expect(updateTask.mock.calls[1]).toEqual(['list-task-rebase', {
      checklist: [
        { id: 'item-1', title: 'Build v2', isCompleted: true },
        { id: 'item-2', title: 'Upload', isCompleted: true },
        { id: 'item-3', title: 'Announce', isCompleted: false },
        { id: 'item-4', title: 'Notify Tibo', isCompleted: false },
      ],
    }]);
    expect(tree.root.find(node => node.props.accessibilityLabel === 'Build v2')).toBeTruthy();
    expect(tree.root.find(node => node.props.accessibilityLabel === 'Notify Tibo')).toBeTruthy();
    renderer.act(() => tree.unmount());
  });

  it('does not persist an earlier optimistic tick through a later queued success', async () => {
    const task = {
      id: 'list-task-failed-earlier-write',
      title: 'Ship release',
      status: 'next',
      taskMode: 'list',
      checklist: [
        { id: 'item-1', title: 'Build', isCompleted: false },
        { id: 'item-2', title: 'Upload', isCompleted: false },
        { id: 'item-3', title: 'Announce', isCompleted: false },
      ],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    } as any;
    storeState._allTasks = [task];
    getChecklistProgress.mockReturnValue({ completed: 0, total: 3, percent: 0 });
    updateTask
      .mockResolvedValueOnce({ success: false, error: 'Injected write failure' })
      .mockImplementationOnce(async (_taskId: string, updates: any) => {
        storeState._allTasks = [{ ...storeState._allTasks[0], ...updates }];
        return { success: true };
      });

    let tree!: renderer.ReactTestRenderer;
    await renderer.act(async () => {
      tree = renderer.create(<SwipeableTaskItem
        task={task}
        isDark={false}
        tc={{ taskItemBg: '#111', border: '#222', text: '#fff', secondaryText: '#999', tint: '#3b82f6', success: '#16a34a', onTint: '#fff', warning: '#f59e0b' } as any}
        onPress={vi.fn()}
        onStatusChange={vi.fn()}
        onDelete={vi.fn()}
      />);
    });
    renderer.act(() => tree.root.find(node => node.props.accessibilityLabel === 'checklist.progress').props.onPress());
    await renderer.act(async () => {
      tree.root.find(node => node.props.accessibilityLabel === 'Build').props.onPress();
      tree.root.find(node => node.props.accessibilityLabel === 'Upload').props.onPress();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(updateTask).toHaveBeenCalledTimes(2);
    expect(updateTask.mock.calls[1]).toEqual(['list-task-failed-earlier-write', {
      checklist: [
        { id: 'item-1', title: 'Build', isCompleted: false },
        { id: 'item-2', title: 'Upload', isCompleted: true },
        { id: 'item-3', title: 'Announce', isCompleted: false },
      ],
    }]);
    expect(tree.root.find(node => node.props.accessibilityLabel === 'Build').props.accessibilityState.checked).toBe(false);
    expect(tree.root.find(node => node.props.accessibilityLabel === 'Upload').props.accessibilityState.checked).toBe(true);
    renderer.act(() => tree.unmount());
  });

  it('rejects a queued checklist write after its project becomes archived', async () => {
    const task = {
      id: 'list-task-project-archive',
      title: 'Ship release',
      projectId: 'project-archive',
      status: 'next',
      taskMode: 'list',
      checklist: [
        { id: 'item-1', title: 'Build', isCompleted: false },
        { id: 'item-2', title: 'Upload', isCompleted: false },
        { id: 'item-3', title: 'Announce', isCompleted: false },
      ],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    } as any;
    storeState._allTasks = [task];
    storeState._allProjects = [{ id: 'project-archive', title: 'Release', status: 'active' }];
    getChecklistProgress.mockReturnValue({ completed: 0, total: 3, percent: 0 });
    let finishFirst!: (value: { success: boolean }) => void;
    updateTask.mockImplementationOnce(() => new Promise((resolve) => {
      finishFirst = resolve;
    }));

    let tree!: renderer.ReactTestRenderer;
    await renderer.act(async () => {
      tree = renderer.create(<SwipeableTaskItem
        task={task}
        isDark={false}
        tc={{ taskItemBg: '#111', border: '#222', text: '#fff', secondaryText: '#999', tint: '#3b82f6', success: '#16a34a', onTint: '#fff', warning: '#f59e0b' } as any}
        onPress={vi.fn()}
        onStatusChange={vi.fn()}
        onDelete={vi.fn()}
      />);
    });
    renderer.act(() => tree.root.find(node => node.props.accessibilityLabel === 'checklist.progress').props.onPress());
    renderer.act(() => {
      tree.root.find(node => node.props.accessibilityLabel === 'Build').props.onPress();
      tree.root.find(node => node.props.accessibilityLabel === 'Upload').props.onPress();
    });
    expect(updateTask).toHaveBeenCalledTimes(1);

    storeState._allProjects = [{ id: 'project-archive', title: 'Release', status: 'archived' }];
    await renderer.act(async () => {
      finishFirst({ success: true });
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(updateTask).toHaveBeenCalledTimes(1);
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ tone: 'error' }));
    renderer.act(() => tree.unmount());
  });

  it('disables nested mutation controls when the task row is read-only', () => {
    const task = {
      id: 'task-1',
      title: 'Archived release notes',
      status: 'done',
      isFocusedToday: true,
      completedAt: '2026-05-12T08:30:00.000Z',
      checklist: [{ id: 'item-1', title: 'Confirm archive', isCompleted: false }],
      createdAt: '2026-05-01T08:30:00.000Z',
      updatedAt: '2026-05-12T08:30:00.000Z',
    } as any;
    storeState._allTasks = [task];
    getChecklistProgress.mockReturnValue({ completed: 0, total: 1, percent: 0 });
    const onPress = vi.fn();

    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <SwipeableTaskItem
          task={task}
          isDark={false}
          tc={{
            taskItemBg: '#111111',
            border: '#222222',
            text: '#ffffff',
            secondaryText: '#999999',
            tint: '#3b82f6',
            warning: '#f59e0b',
          } as any}
          onPress={onPress}
          onStatusChange={vi.fn()}
          onDelete={vi.fn()}
          interactionDisabled
          allowInspectionWhenDisabled
          showFocusToggle
        />
      );
    });

    const checklistProgressButton = tree.root.find(
      (node) => node.props.accessibilityLabel === 'checklist.progress'
    );
    renderer.act(() => {
      checklistProgressButton.props.onPress();
    });

    const checklistItemButton = tree.root.find(
      (node) => node.props.accessibilityLabel === 'Confirm archive'
    );
    const statusButton = tree.root.find(
      (node) => node.props.accessibilityLabel === 'Change status. Current status: Done'
    );

    expect(checklistItemButton.props.disabled).toBe(true);
    expect(checklistItemButton.props.onPress).toBeUndefined();
    expect(checklistItemButton.props.accessibilityState).toEqual({ checked: false, disabled: true });
    expect(statusButton.props.disabled).toBe(true);
    expect(statusButton.props.onPress).toBeUndefined();
    expect(statusButton.props.accessibilityState).toEqual({ disabled: true });
    expect(() => tree.root.find((node) => node.props.accessibilityLabel === 'Edit completion time')).toThrow();
    expect(() => tree.root.find((node) => node.props.accessibilityLabel === 'Remove from focus')).toThrow();
    expect(() => tree.root.findByType('CompletedAtPicker' as any)).toThrow();
    expect(updateTask).not.toHaveBeenCalled();

    const inspectionButton = tree.root.find((node) => (
      typeof node.props.accessibilityLabel === 'string'
      && node.props.accessibilityLabel.startsWith('Archived release notes')
      && Array.isArray(node.props.accessibilityActions)
    ));
    expect(inspectionButton.props.disabled).not.toBe(true);
    expect(inspectionButton.props.accessibilityActions).toEqual([{ name: 'activate', label: 'View' }]);
    renderer.act(() => inspectionButton.props.onPress());
    expect(onPress).toHaveBeenCalledTimes(1);
    renderer.act(() => tree.unmount());
  });

  it('starts checklist persistence immediately and blocks later writes after a row becomes read-only', () => {
    const task = {
      id: 'task-1',
      title: 'Archive in progress',
      status: 'next',
      checklist: [{ id: 'item-1', title: 'Stop pending write', isCompleted: false }],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    } as any;
    storeState._allTasks = [task];
    getChecklistProgress.mockReturnValue({ completed: 0, total: 1, percent: 0 });
    const onPress = vi.fn();
    const onStatusChange = vi.fn();
    const onDelete = vi.fn();
    const renderRow = (interactionDisabled: boolean) => (
      <SwipeableTaskItem
        task={task}
        isDark={false}
        tc={{
          taskItemBg: '#111111',
          border: '#222222',
          text: '#ffffff',
          secondaryText: '#999999',
          tint: '#3b82f6',
          warning: '#f59e0b',
        } as any}
        onPress={onPress}
        onStatusChange={onStatusChange}
        onDelete={onDelete}
        interactionDisabled={interactionDisabled}
      />
    );

    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(renderRow(false));
    });
    renderer.act(() => {
      tree.root.find((node) => node.props.accessibilityLabel === 'checklist.progress').props.onPress();
    });
    renderer.act(() => {
      tree.root.find((node) => (
        node.props.accessibilityLabel === 'Stop pending write'
        && typeof node.props.onPress === 'function'
      )).props.onPress();
    });

    expect(updateTask).toHaveBeenCalledTimes(1);
    expect(updateTask).toHaveBeenCalledWith('task-1', {
      checklist: [{ id: 'item-1', title: 'Stop pending write', isCompleted: true }],
      status: 'done',
    });
    renderer.act(() => {
      tree.update(renderRow(true));
    });
    renderer.act(() => {
      tree.unmount();
    });

    expect(updateTask).toHaveBeenCalledTimes(1);
  });

  it('hides checklist progress when requested by the list view', () => {
    const task = {
      id: 'task-1',
      title: 'Plan move',
      status: 'inbox',
      checklist: [{ id: 'item-1', title: 'Book van', isCompleted: false }],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    } as any;
    getChecklistProgress.mockReturnValue({
      completed: 0,
      total: 1,
      percent: 0,
    });

    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <SwipeableTaskItem
          task={task}
          isDark={false}
          tc={{
            taskItemBg: '#111111',
            border: '#222222',
            text: '#ffffff',
            secondaryText: '#999999',
            tint: '#3b82f6',
            warning: '#f59e0b',
          } as any}
          onPress={vi.fn()}
          onStatusChange={vi.fn()}
          onDelete={vi.fn()}
          hideChecklistProgress
        />
      );
    });

    expect(() => tree.root.find((node) => node.props.accessibilityLabel === 'checklist.progress')).toThrow();
  });

  it('keeps reference checklists non-actionable in task rows', () => {
    const task = {
      id: 'task-1',
      title: 'Reference checklist',
      status: 'reference',
      checklist: [{ id: 'item-1', title: 'Book van', isCompleted: false }],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    } as any;
    getChecklistProgress.mockReturnValue({
      completed: 0,
      total: 1,
      percent: 0,
    });

    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <SwipeableTaskItem
          task={task}
          isDark={false}
          tc={{
            taskItemBg: '#111111',
            border: '#222222',
            text: '#ffffff',
            secondaryText: '#999999',
            tint: '#3b82f6',
            warning: '#f59e0b',
          } as any}
          onPress={vi.fn()}
          onStatusChange={vi.fn()}
          onDelete={vi.fn()}
        />
      );
    });

    expect(() => tree.root.find((node) => node.props.accessibilityLabel === 'checklist.progress')).toThrow();
    expect(() => tree.root.find((node) => node.props.accessibilityLabel === 'Book van')).toThrow();
  });

  it('flushes checklist updates using the full task set, not only visible tasks', () => {
    vi.useFakeTimers();
    const task = {
      id: 'task-1',
      title: 'Pack samples',
      status: 'next',
      taskMode: 'list',
      checklist: [{ id: 'item-1', title: 'Seal box', isCompleted: false }],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    } as any;
    storeState.tasks = [];
    storeState._allTasks = [task];
    getChecklistProgress.mockImplementation((value: any) => {
      const checklist = value?.checklist ?? [];
      if (!checklist.length) return null;
      const completed = checklist.filter((entry: any) => entry.isCompleted).length;
      return {
        completed,
        total: checklist.length,
        percent: completed / checklist.length,
      };
    });

    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <SwipeableTaskItem
          task={task}
          isDark={false}
          tc={{
            taskItemBg: '#111111',
            border: '#222222',
            text: '#ffffff',
            secondaryText: '#999999',
            tint: '#3b82f6',
            warning: '#f59e0b',
          } as any}
          onPress={vi.fn()}
          onStatusChange={vi.fn()}
          onDelete={vi.fn()}
        />
      );
    });

    const checklistProgressButton = tree.root.find((node) => node.props.accessibilityLabel === 'checklist.progress');
    renderer.act(() => {
      checklistProgressButton.props.onPress();
    });

    const checklistItemButton = tree.root.find(
      (node) => node.props.accessibilityLabel === 'Seal box' && typeof node.props.onPress === 'function'
    );
    renderer.act(() => {
      checklistItemButton.props.onPress();
    });
    renderer.act(() => {
      tree.unmount();
    });

    expect(updateTask).toHaveBeenCalledWith('task-1', {
      checklist: [{ id: 'item-1', title: 'Seal box', isCompleted: true }],
      status: 'done',
    });
    vi.useRealTimers();
  });
  // The #766 boundary: lists share theme/actions, so only changed tasks re-render.
  it('re-renders only the row whose task changed', () => {
    const actions: TaskRowActions = {
      edit: vi.fn(),
      changeStatus: vi.fn(),
      remove: vi.fn(),
    };
    const themeColors = {
      taskItemBg: '#111111',
      border: '#222222',
      text: '#ffffff',
      secondaryText: '#999999',
      tint: '#3b82f6',
      warning: '#f59e0b',
    } as any;
    const taskA = {
      id: 'task-a',
      title: 'Task A',
      status: 'next',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    } as any;
    const taskB = { ...taskA, id: 'task-b', title: 'Task B' };

    const List = ({ tasks }: { tasks: any[] }) => (
      <>
        {tasks.map((task) => (
          <SwipeableTaskItem
            key={task.id}
            task={task}
            isDark={false}
            tc={themeColors}
            actions={actions}
            statusBadgeAsIcon
          />
        ))}
      </>
    );

    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(<List tasks={[taskA, taskB]} />);
    });
    const afterMount = readTaskRowRenderCount();
    expect(afterMount).toBeGreaterThanOrEqual(2);

    const renamedA = { ...taskA, title: 'Task A renamed' };
    renderer.act(() => {
      tree.update(<List tasks={[renamedA, taskB]} />);
    });

    // Exactly one: the renamed row re-rendered, the untouched one did not.
    expect(readTaskRowRenderCount() - afterMount).toBe(1);
    expect(hasText(tree, 'Task A renamed')).toBe(true);
  });

  describe('priority strip', () => {
    const renderRow = (task: Record<string, unknown>) => {
      let tree!: renderer.ReactTestRenderer;
      renderer.act(() => {
        tree = renderer.create(
          <SwipeableTaskItem
            task={{
              id: 'task-1',
              title: 'Do laundry',
              status: 'inbox',
              createdAt: '2026-01-01T00:00:00.000Z',
              updatedAt: '2026-01-01T00:00:00.000Z',
              ...task,
            } as any}
            isDark={false}
            tc={{
              taskItemBg: '#111111',
              border: '#222222',
              text: '#ffffff',
              secondaryText: '#999999',
              tint: '#3b82f6',
              warning: '#f59e0b',
            } as any}
            onPress={vi.fn()}
            onStatusChange={vi.fn()}
            onDelete={vi.fn()}
          />
        );
      });
      const strips = tree.root.findAll((node) => node.props?.testID === 'task-priority-strip');
      return strips.length === 0 ? null : flattenStyle(strips[0].props.style);
    };

    const rowAccessibilityLabel = (task: Record<string, unknown>) => {
      let tree!: renderer.ReactTestRenderer;
      renderer.act(() => {
        tree = renderer.create(
          <SwipeableTaskItem
            task={{
              id: 'task-1',
              title: 'Do laundry',
              status: 'inbox',
              createdAt: '2026-01-01T00:00:00.000Z',
              updatedAt: '2026-01-01T00:00:00.000Z',
              ...task,
            } as any}
            isDark={false}
            tc={{ taskItemBg: '#111111', border: '#222222', text: '#ffffff', secondaryText: '#999999', tint: '#3b82f6', warning: '#f59e0b' } as any}
            onPress={vi.fn()}
            onStatusChange={vi.fn()}
            onDelete={vi.fn()}
          />
        );
      });
      const rows = tree.root.findAll((node) => (
        typeof node.props?.accessibilityLabel === 'string'
        && node.props.accessibilityLabel.includes('Do laundry')
      ));
      return rows[0]?.props.accessibilityLabel as string;
    };

    it('paints one strip per priority', () => {
      expect(renderRow({ priority: 'urgent' })).toEqual(expect.objectContaining({
        backgroundColor: '#dc2626',
        position: 'absolute',
        width: 3,
      }));
      expect(renderRow({ priority: 'high' })?.backgroundColor).toBe('#f97316');
      expect(renderRow({ priority: 'medium' })?.backgroundColor).toBe('#ca8a04');
      expect(renderRow({ priority: 'low' })?.backgroundColor).toBe('#3b82f6');
    });

    it('sits on the leading edge so it follows RTL', () => {
      expect(renderRow({ priority: 'low' })?.insetInlineStart).toBe(6);
    });

    it('renders no strip when the priorities feature is off or the task has none', () => {
      expect(renderRow({})).toBeNull();
      storeState.settings = { features: { priorities: false }, appearance: {} } as any;
      expect(renderRow({ priority: 'urgent' })).toBeNull();
    });

    // No green, no special case: a done row keeps its priority color and only
    // the row's own completed styling changes.
    it('keeps the priority color on a completed task', () => {
      expect(renderRow({ status: 'done', priority: 'low' })?.backgroundColor).toBe('#3b82f6');
    });

    // The strip is the row's only priority signal here, so the level must not
    // be color-only: it rides the row's accessibility label.
    it('names the priority in the row accessibility label, and only when the strip shows', () => {
      expect(rowAccessibilityLabel({ priority: 'high' })).toContain('Priority: High');
      expect(rowAccessibilityLabel({})).not.toContain('Priority');
      storeState.settings = { features: { priorities: false }, appearance: {} } as any;
      expect(rowAccessibilityLabel({ priority: 'high' })).not.toContain('Priority');
    });
  });
});
