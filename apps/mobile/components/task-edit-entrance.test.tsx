import React, { Profiler } from 'react';
import { Modal, Pressable, Text, TextInput } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useTaskStore, type Task } from '@mindwtr/core';
import { NavigationContext } from '@react-navigation/core';
import { ToastProvider } from '@/contexts/toast-context';
import * as motion from '@/hooks/use-reduced-motion';
import { MoeChecklistItem } from '@/moe/MoeChecklistItem';
import { MoePageSheetHost } from '@/moe/MoePageSheetHost';
import { AppPressable } from './app-pressable';
import { TaskEditModalHost, type OpenTaskEditor } from './task-edit-modal-host';
import { TaskEditModal } from './task-edit-modal';
import { TaskEditOpeningCheck } from './task-edit/TaskEditOpeningCheck';
import { TaskEditFieldRenderer } from './task-edit/TaskEditFieldRenderer';
import { TaskEditTabs } from './task-edit/TaskEditTabs';
import { TaskEditHeader } from './task-edit/TaskEditHeader';
import { TaskEditOverlayStack } from './task-edit/TaskEditOverlayStack';
import { TaskEditProjectPicker } from './task-edit/TaskEditProjectPicker';
import * as metadata from './task-metadata-suggestions';
import * as pager from './task-edit/use-task-edit-pager';

const animation = vi.hoisted(() => ({
  finish: undefined as undefined | ((finished: boolean) => void),
  timing: undefined as undefined | { duration: number; easing: (t: number) => number },
}));
vi.mock('react-native', async (original) => ({
  ...await original<typeof import('react-native')>(),
  Platform: { OS: 'android', Version: 36, select: (options: any) => options.android ?? options.default },
  BackHandler: { addEventListener: () => ({ remove() {} }) },
}));
vi.mock('react-native-reanimated', async (original) => ({
  ...await original() as object,
  withTiming: (value: number, timing: typeof animation.timing, finish?: (finished: boolean) => void) => {
    if (value === 1 && finish) {
      animation.finish = finish;
      animation.timing = timing;
    }
    return value;
  },
}));
vi.mock('@/contexts/language-context', () => ({ useLanguage: () => ({ language: 'en', t: (key: string) => key }) }));
vi.mock('@/hooks/use-theme-tokens', async (original) => {
  const { resolveThemeTokens } = await original<typeof import('@/hooks/use-theme-tokens')>();
  return { resolveThemeTokens, useThemeTokens: () => resolveThemeTokens(null) };
});
vi.mock('@react-navigation/native', () => ({ NavigationContext: React.createContext(null) }));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView', useSafeAreaInsets: () => ({ top: 0, left: 0, right: 0, bottom: 0 }),
}));
vi.mock('react-native-draggable-flatlist', () => ({
  NestableDraggableFlatList: 'NestableDraggableFlatList', NestableScrollContainer: 'NestableScrollContainer',
  ScaleDecorator: React.Fragment,
}));
vi.mock('@react-native-community/datetimepicker', () => ({ default: 'DateTimePicker' }));
vi.mock('expo-router', () => ({ router: {} }));
vi.mock('expo-document-picker', () => ({ getDocumentAsync: vi.fn() }));
vi.mock('expo-sharing', () => ({ isAvailableAsync: vi.fn() }));
vi.mock('expo-linking', () => ({ openURL: vi.fn() }));
vi.mock('@/lib/ai-config', () => ({ loadAIKey: vi.fn().mockResolvedValue(''), isAIKeyRequired: () => false }));

const task: Task = {
  id: 'entrance', title: 'Plan a trip', status: 'next', contexts: ['@home', '@work'], tags: ['#trip'],
  description: 'Short note', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
  checklist: ['Tickets', 'Hotel', 'Map'].map(title => ({ id: title, title, isCompleted: false })),
};
let tree: ReactTestRenderer;
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv('NODE_ENV', 'production');
  animation.finish = undefined;
  animation.timing = undefined;
});
afterEach(() => {
  act(() => tree?.unmount());
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

const surface = () => tree.root.findByProps({ testID: 'moe-page-surface' });
const layoutSurface = () => act(() => surface().props.onLayout());

it('starts sliding in one window commit without an idle editor or background render', async () => {
  const editorRef = React.createRef<OpenTaskEditor>();
  const commits = vi.fn();
  const background = vi.fn(() => null);
  const Background = background;
  await act(async () => {
    tree = create(
      <ToastProvider>
        <Profiler id="window" onRender={commits}><MoePageSheetHost>
          <Background />
          <TaskEditModalHost editorRef={editorRef} onSave={vi.fn()} />
        </MoePageSheetHost></Profiler>
      </ToastProvider>
    );
  });
  background.mockClear();
  commits.mockClear();
  const subscribers = () => tree.root.findAll(node => typeof node.type === 'function' && node.type.name === 'TaskEditModalInner');
  expect(subscribers()).toHaveLength(0);
  act(() => editorRef.current!(task, undefined, 'view'));
  expect(subscribers()).toHaveLength(1);
  expect(commits).toHaveBeenCalledOnce();
  const first = 844 - surface().props.style.at(-1).transform[0].translateY;
  expect(first).toBeGreaterThan(80);
  expect(first).toBeLessThan(105);
  const preview = tree.root.find(node => node.props.mergedTask?.id === task.id);
  expect(preview.findAllByType(Text).some(node => node.props.children === task.title)).toBe(true);
  const header = tree.root.findByType(TaskEditHeader);
  const tabs = tree.root.findByType(TaskEditTabs);
  const [close, more, save] = header.findAllByType(AppPressable);
  expect([more, ...tabs.findAllByType(AppPressable)].every(node => node.props.scaleOnPress === false)).toBe(true);
  expect([close, save].every(node => node.props.scaleOnPress !== false)).toBe(true);
  expect(preview.findAllByType(TaskEditOpeningCheck)).toHaveLength(3);
  expect(animation.finish).toBeUndefined();
  layoutSurface();
  expect(commits).toHaveBeenCalledOnce();
  expect(tree.root.find(node => node.props.mergedTask?.id === task.id)).toBe(preview);
  expect(tree.root.findByType(TaskEditHeader)).toBe(header);
  expect(tree.root.findByType(TaskEditTabs)).toBe(tabs);
  expect(tree.root.findAllByType(TaskEditOpeningCheck)).toHaveLength(3);
  const timing = animation.timing!;
  expect(timing.duration + 1000 / 120).toBeCloseTo(250);
  expect(timing.easing(0)).toBeCloseTo(0);
  expect(timing.easing(1)).toBeCloseTo(1);
  const second = first + (844 - first) * timing.easing(1000 / 120 / timing.duration);
  expect(second - first).toBeGreaterThan(80);
  expect(second - first).toBeLessThan(first);
  expect(animation.finish).toBeTypeOf('function');
  expect(tree.root.findAllByType(Modal).filter(node => node.props.visible)).toHaveLength(0);
  expect(tree.root.findAll(node => typeof node.props.renderField === 'function')).toHaveLength(0);
  act(() => animation.finish!(true));
  await act(async () => { await vi.advanceTimersByTimeAsync(32); });
  expect(tree.root.findAll(node => typeof node.props.renderField === 'function')).toHaveLength(1);
  expect(background).not.toHaveBeenCalled();
  const pagerHook = vi.spyOn(pager, 'useTaskEditPager');
  const button = close.findByType(Pressable);
  act(() => button.props.onPressIn({}));
  act(() => button.props.onPress({}));
  expect(tree.root.findByType(TaskEditModal).props).toMatchObject({ visible: false, task, sessionId: 1 });
  expect(subscribers()[0].props).toMatchObject({ visible: true, task, sessionId: 1 });
  commits.mockClear();
  act(() => { vi.advanceTimersByTime(130); button.props.onPressOut({}); });
  act(() => { vi.advanceTimersByTime(79); });
  expect(commits).not.toHaveBeenCalled();
  expect(pagerHook).not.toHaveBeenCalled();
  expect(tree.root.findAllByProps({ testID: 'moe-page-surface' })).not.toHaveLength(0);
  act(() => { vi.advanceTimersByTime(330); });
  expect(tree.root.findAllByProps({ testID: 'moe-page-surface' })).toHaveLength(0);
  expect(subscribers()).toHaveLength(0);
});

it('keeps the actual Inbox fields, context and tag chips in the first commit through entry', async () => {
  const editorRef = React.createRef<OpenTaskEditor>();
  const commits = vi.fn();
  const contexts = ['@电脑', '@机房', '@沙发', '@手机', '@深夜', '@出门'];
  const inbox = { ...task, status: 'inbox' as const, contexts: ['@手机'] };
  const library = { ...task, id: 'library', contexts, tags: ['#travel', '#trip'] };
  const previous = useTaskStore.getState();
  useTaskStore.setState({ _allTasks: [inbox, library] });
  try {
    const cached = previous.getDerivedState();
    const tokens = vi.spyOn(useTaskStore.getState(), 'getDerivedState');
    act(() => {
      tree = create(<ToastProvider><Profiler id="page" onRender={commits}>
        <MoePageSheetHost><TaskEditModalHost editorRef={editorRef} onSave={vi.fn()} /></MoePageSheetHost>
      </Profiler></ToastProvider>);
    });
    commits.mockClear();
    act(() => editorRef.current!(inbox, undefined, 'task'));
    expect(commits).toHaveBeenCalledOnce();
    expect(tokens.mock.results[0].value).toBe(cached);
    const fields = () => tree.root.findAllByType(TaskEditFieldRenderer);
    const first = fields();
    expect(first.map(field => field.props.fieldId).slice(0, 5)).toEqual(['status', 'project', 'area', 'contexts', 'dueDate']);
    const chips = () => fields().filter(field => ['contexts', 'tags'].includes(field.props.fieldId))
      .flatMap(field => field.findAllByType(Text).map(label => label.props.children))
      .filter(label => typeof label === 'string' && /^[@#]/.test(label));
    const initialChips = chips();
    expect(initialChips).toEqual(expect.arrayContaining([...contexts, '#trip', '#travel']));
    const title = tree.root.findByProps({ value: inbox.title });
    layoutSurface();
    const description = tree.root.findByProps({ value: inbox.description });
    act(() => description.props.onSelectionChange({ nativeEvent: { selection: { start: 5, end: 5 } } }));
    await act(async () => { await vi.advanceTimersByTimeAsync(250); });
    expect(commits).toHaveBeenCalledOnce();
    expect(tree.root.findAllByType(TaskEditOverlayStack)).toHaveLength(0);
    act(() => animation.finish!(true));
    await act(async () => { await vi.advanceTimersByTimeAsync(32); });
    expect(tree.root.findByProps({ value: inbox.title })).toBe(title);
    first.forEach((field, index) => expect(fields()[index]).toBe(field));
    expect(chips()).toEqual(initialChips);
    expect(tokens).toHaveBeenCalledOnce();
    expect(tree.root.findAllByType(TaskEditOverlayStack)).toHaveLength(1);
  } finally {
    act(() => {
      tree.unmount();
      useTaskStore.setState({ _allTasks: previous._allTasks, getDerivedState: previous.getDerivedState });
    });
  }
});

it('shows real attachment cards on a short preview and waits to mount the rest', () => {
  const editorRef = React.createRef<OpenTaskEditor>();
  const attachments = Array.from({ length: 36 }, (_, index) => ({
    id: String(index), title: `Notes ${index}`, kind: 'link' as const, uri: `https://example.com/${index}`,
    createdAt: task.createdAt, updatedAt: task.updatedAt,
  }));
  act(() => {
    tree = create(<ToastProvider><MoePageSheetHost>
      <TaskEditModalHost editorRef={editorRef} onSave={vi.fn()} />
    </MoePageSheetHost></ToastProvider>);
  });
  act(() => editorRef.current!({ ...task, checklist: [], description: '', attachments }, undefined, 'view'));
  const preview = tree.root.find(node => node.props.mergedTask?.id === task.id);
  const cards = () => preview.findAllByType(Text).filter(label => String(label.props.children).startsWith('Notes '));
  const first = cards()[0];
  expect(first.props.children).toBe('Notes 0');
  expect(cards().length).toBeLessThan(attachments.length);
  layoutSurface();
  act(() => animation.finish!(true));
  expect(cards()).toHaveLength(attachments.length);
  expect(cards()[0]).toBe(first);
});

it('replays only the last tab request after entry and after measuring the final width', async () => {
  const editorRef = React.createRef<OpenTaskEditor>();
  const commits = vi.fn();
  act(() => {
    tree = create(<ToastProvider><Profiler id="page" onRender={commits}>
      <MoePageSheetHost><TaskEditModalHost editorRef={editorRef} onSave={vi.fn()} /></MoePageSheetHost>
    </Profiler></ToastProvider>);
  });
  act(() => editorRef.current!(task, undefined, 'view'));
  commits.mockClear();
  layoutSurface();
  const tabs = tree.root.findByType(TaskEditTabs);
  act(() => {
    tree.root.findByProps({ pagingEnabled: true }).parent!.props.onLayout({ nativeEvent: { layout: { width: 411.1 } } });
    tabs.props.onTabPress('task');
    tabs.props.onTabPress('view');
    tabs.props.onTabPress('task');
  });
  expect(commits).not.toHaveBeenCalled();
  expect(tree.root.findAllByType(TaskEditFieldRenderer)).toHaveLength(0);
  act(() => animation.finish!(true));
  await act(async () => { await vi.advanceTimersByTimeAsync(32); });
  expect(tabs.props).toMatchObject({ editTab: 'task', containerWidth: 411 });
  expect(tree.root.findByProps({ pagingEnabled: true }).props.scrollEnabled).toBe(true);
  expect(tree.root.findAllByType(TaskEditFieldRenderer).length).toBeGreaterThan(0);
});

it('paints the anchored checklist immediately and accepts Back without mounting a queued tab', () => {
  const editorRef = React.createRef<OpenTaskEditor>();
  const nativeBack = React.createRef<() => boolean>();
  const save = vi.fn();
  act(() => {
    tree = create(<ToastProvider><MoePageSheetHost nativeBack={nativeBack}>
      <TaskEditModalHost editorRef={editorRef} onSave={save} />
    </MoePageSheetHost></ToastProvider>);
  });
  act(() => editorRef.current!(task, 'checklist'));
  const anchor = tree.root.findByProps({ testID: 'task-edit-checklist-anchor' });
  expect(anchor.findAllByType(TextInput).map(input => input.props.value)).toEqual(['Tickets', 'Hotel', 'Map']);
  const forms = () => tree.root.findAll(node => typeof node.props.renderField === 'function');
  expect(forms()).toHaveLength(1);
  const tabs = tree.root.findByType(TaskEditTabs);
  expect(tabs.props.editTab).toBe('task');
  act(() => tabs.props.onTabPress('view'));
  expect(tabs.props.editTab).toBe('task');
  expect(tree.root.findAll(node => node.props.mergedTask?.id === task.id)).toHaveLength(0);
  act(() => { expect(nativeBack.current?.()).toBe(true); });
  act(() => { vi.advanceTimersByTime(400); });
  expect(tree.root.findAllByProps({ testID: 'moe-page-surface' })).toHaveLength(0);
  expect(animation.finish).toBeUndefined();
  expect(save).not.toHaveBeenCalled();
});

it('starts a populated page if layout is delayed without inheriting a stale launch after dismissal', () => {
  const editorRef = React.createRef<OpenTaskEditor>();
  act(() => {
    tree = create(<ToastProvider><MoePageSheetHost>
      <TaskEditModalHost editorRef={editorRef} onSave={vi.fn()} />
    </MoePageSheetHost></ToastProvider>);
  });
  act(() => editorRef.current!(task, 'checklist'));
  const stale = surface().props.onLayout;
  act(() => tree.root.findByType(TaskEditHeader).props.onClose());
  act(() => editorRef.current!(task, undefined, 'view'));
  act(() => stale());
  expect(animation.finish).toBeUndefined();
  act(() => { vi.advanceTimersByTime(90); });
  expect(animation.finish).toBeTypeOf('function');
  expect(tree.root.findAllByType(TaskEditOpeningCheck)).toHaveLength(3);
});

it('bypasses the opening pose with reduced motion and localizes weekdays only on demand', () => {
  vi.spyOn(motion, 'useReducedMotion').mockReturnValue(true);
  const format = vi.spyOn(Intl, 'DateTimeFormat');
  const weekdayCalls = () => format.mock.calls.filter(([, options]) => options?.weekday);
  const editorRef = React.createRef<OpenTaskEditor>();
  act(() => {
    tree = create(<ToastProvider><MoePageSheetHost>
      <TaskEditModalHost editorRef={editorRef} onSave={vi.fn()} />
    </MoePageSheetHost></ToastProvider>);
  });
  act(() => editorRef.current!(task, 'checklist'));
  expect(surface().props.style.at(-1)).toEqual({ transform: [{ translateY: 0 }] });
  expect(tree.root.findAllByProps({ testID: 'task-edit-opening-title' })).toHaveLength(0);
  expect(animation.finish).toBeUndefined();
  const field = () => tree.root.find(node => typeof node.props.renderField === 'function').props.renderField('recurrence');
  expect(weekdayCalls()).toHaveLength(0);
  act(() => field().props.openCustomRecurrence());
  const overlay = tree.root.findByType(TaskEditOverlayStack);
  expect(overlay.props.recurrenceWeekdayButtons).toHaveLength(7);
  expect(overlay.props.recurrenceWeekdayLabels.MO).toBe('Monday');
  expect(weekdayCalls().length).toBeGreaterThan(0);
});

function mockRoute() {
  const route = new Map<string, Set<() => void>>();
  let focused = true;
  const setFocused = (next: boolean) => {
    focused = next;
    for (const listener of route.get(next ? 'focus' : 'blur') ?? []) listener();
  };
  const navigation = {
    isFocused: () => focused,
    addListener: (name: string, callback: () => void) => {
      const listeners = route.get(name) ?? new Set<() => void>();
      route.set(name, listeners);
      listeners.add(callback);
      return () => listeners.delete(callback);
    },
  };
  return { navigation, setFocused };
}

it('keeps the current draft on route blur, stale close and exit reversal, then releases a deleted task', () => {
  const editorRef = React.createRef<OpenTaskEditor>();
  const nativeBack = React.createRef<() => boolean>();
  const { navigation, setFocused } = mockRoute();
  const render = (tasksById: Map<string, Task>) => (
    <ToastProvider>
      <MoePageSheetHost nativeBack={nativeBack}>
        <NavigationContext.Provider value={navigation as any}>
          <TaskEditModalHost editorRef={editorRef} tasksById={tasksById} onSave={vi.fn()} />
        </NavigationContext.Provider>
      </MoePageSheetHost>
    </ToastProvider>
  );
  act(() => { tree = create(render(new Map([[task.id, task]]))); });
  act(() => editorRef.current!(task));
  layoutSurface();
  const active = () => tree.root.find(node => typeof node.type === 'function' && node.type.name === 'TaskEditModalInner');
  const staleClose = active().props.onClose;
  act(() => setFocused(false));
  expect(nativeBack.current).toBeNull();
  act(() => setFocused(true));
  act(() => { expect(nativeBack.current?.()).toBe(true); });
  expect(active().props).toMatchObject({ visible: true, task, sessionId: 1 });
  act(() => editorRef.current!(task, 'checklist'));
  act(() => { staleClose(); vi.advanceTimersByTime(400); });
  expect(active().props).toMatchObject({ visible: true, sessionId: 2, initialSection: 'checklist' });
  act(() => tree.update(render(new Map())));
  act(() => { vi.advanceTimersByTime(330); });
  expect(nativeBack.current).toBeNull();
  expect(tree.root.findAllByProps({ testID: 'moe-page-surface' })).toHaveLength(0);
});

it('suspends an open native picker on blur and restores its query and the page draft on focus', async () => {
  const editorRef = React.createRef<OpenTaskEditor>();
  const { navigation, setFocused } = mockRoute();
  act(() => {
    tree = create(<ToastProvider><MoePageSheetHost>
      <NavigationContext.Provider value={navigation as any}>
        <TaskEditModalHost editorRef={editorRef} onSave={vi.fn()} />
      </NavigationContext.Provider>
    </MoePageSheetHost></ToastProvider>);
  });
  act(() => editorRef.current!(task, undefined, 'task'));
  layoutSurface();
  act(() => animation.finish!(true));
  await act(async () => { await vi.advanceTimersByTimeAsync(32); });
  const form = () => tree.root.find(node => typeof node.props.renderField === 'function');
  const page = form();
  act(() => form().props.onTitleDraftChange('Unsaved'));
  act(() => form().props.renderField('project').props.setShowProjectPicker(true));
  const picker = () => tree.root.findByType(TaskEditProjectPicker);
  const dialog = () => picker().findByType(Modal);
  const search = () => picker().findByProps({ placeholder: 'common.search' });
  expect(dialog().props.visible).toBe(true);
  act(() => search().props.onChangeText('Holiday'));
  act(() => setFocused(false));
  expect(dialog().props.visible).toBe(false);
  expect(dialog().props.onRequestClose).toBeUndefined();
  act(() => { vi.advanceTimersByTime(400); });
  act(() => setFocused(true));
  expect(dialog().props.visible).toBe(true);
  expect(search().props.value).toBe('Holiday');
  expect(form()).toBe(page);
  expect(form().props.titleDraft).toBe('Unsaved');
  act(() => dialog().props.onRequestClose());
  act(() => { vi.advanceTimersByTime(400); });
  expect(tree.root.findAllByType(TaskEditProjectPicker)).toHaveLength(0);
  expect(form()).toBe(page);
  expect(form().props.titleDraft).toBe('Unsaved');
});

it.each(['view', 'task'] as const)('keeps a %s checkbox pressed across hydration and updates the draft only on release', async tab => {
  const editorRef = React.createRef<OpenTaskEditor>();
  const save = vi.fn();
  act(() => {
    tree = create(<ToastProvider><MoePageSheetHost>
      <TaskEditModalHost editorRef={editorRef} onSave={save} />
    </MoePageSheetHost></ToastProvider>);
  });
  act(() => editorRef.current!(task, tab === 'task' ? 'checklist' : undefined, tab));
  layoutSurface();
  const held = tree.root.findAllByType(TaskEditOpeningCheck)[0].findByType(Pressable);
  act(() => held.props.onPressIn());
  act(() => animation.finish!(true));
  await act(async () => { await vi.advanceTimersByTimeAsync(32); });
  expect(tree.root.findByType(TaskEditOpeningCheck).findByType(Pressable)).toBe(held);
  const first = () => tree.root.find(node => typeof node.props.renderField === 'function').props.checklist[0];
  expect(first().isCompleted).toBe(false);
  act(() => held.props.onPressOut());
  expect(first().isCompleted).toBe(false);
  act(() => held.props.onPress());
  expect(first().isCompleted).toBe(true);
  await act(async () => { await vi.advanceTimersByTimeAsync(32); });
  expect(tree.root.findAllByType(TaskEditOpeningCheck)).toHaveLength(0);
  expect(first().isCompleted).toBe(true);
  expect(save).not.toHaveBeenCalled();
});

it.each(['view', 'task'] as const)('bounds opening rows on %s and hydrates overlays and full checklists after entry', async tab => {
  const editorRef = React.createRef<OpenTaskEditor>();
  const checklist = Array.from({ length: 32 }, (_, index) => ({
    id: String(index), title: `Step ${index}`, isCompleted: index % 2 === 0,
  }));
  act(() => {
    tree = create(<ToastProvider><MoePageSheetHost>
      <TaskEditModalHost editorRef={editorRef} onSave={vi.fn()} />
    </MoePageSheetHost></ToastProvider>);
  });
  act(() => editorRef.current!({ ...task, checklist }, tab === 'task' ? 'checklist' : undefined, tab));
  layoutSurface();
  const rows = tree.root.findAllByType(TaskEditOpeningCheck);
  expect(rows.length).toBeGreaterThan(0);
  expect(rows.length).toBeLessThan(checklist.length);
  expect(tree.root.findAllByType(MoeChecklistItem)).toHaveLength(0);
  expect(tree.root.findAllByType(TaskEditOverlayStack)).toHaveLength(0);
  if (tab === 'task') {
    const form = tree.root.find(node => typeof node.props.renderField === 'function');
    act(() => form.props.renderField('project').props.setShowProjectPicker(true));
  }
  act(() => animation.finish!(true));
  await act(async () => { await vi.advanceTimersByTimeAsync(32); });
  expect(tree.root.findAllByType(TaskEditOpeningCheck)).toHaveLength(0);
  expect(tree.root.findAllByType(MoeChecklistItem)).toHaveLength(checklist.length);
  expect(tree.root.findAllByType(TaskEditOverlayStack)).toHaveLength(1);
  expect(tree.root.findAllByType(TaskEditProjectPicker)).toHaveLength(tab === 'task' ? 1 : 0);
});

it.each([
  ['view', undefined], ['task', undefined], ['view', 'checklist'],
] as const)('commits only the active page through animation completion (%s, %s)', async (defaultTab, initialSection) => {
  const commits = vi.fn();
  const tokens = vi.spyOn(useTaskStore.getState(), 'getDerivedState');
  const people = vi.spyOn(metadata, 'getAssignedToSuggestions');
  const edit = defaultTab === 'task' || !!initialSection;
  const render = (visible: boolean) => (
    <ToastProvider>
      <Profiler id="editor" onRender={commits}>
        <TaskEditModal visible={visible} task={visible ? task : null} sessionId={visible ? 1 : undefined} defaultTab={defaultTab}
          initialSection={initialSection} onClose={vi.fn()} onSave={vi.fn()} />
      </Profiler>
    </ToastProvider>
  );
  await act(async () => { tree = create(render(false)); });
  commits.mockClear();
  await act(async () => tree.update(render(true)));
  const layer = () => {
    const { renderToHardwareTextureAndroid, needsOffscreenAlphaCompositing } =
      tree.root.findByProps({ importantForAccessibility: 'auto', pointerEvents: 'auto' }).props;
    return { renderToHardwareTextureAndroid, needsOffscreenAlphaCompositing };
  };
  const form = () => tree.root.findAll(node => typeof node.props.renderField === 'function');
  const preview = () => tree.root.findAll(node => node.props.mergedTask?.id === task.id);
  const checkActive = () => {
    expect(form()).toHaveLength(edit ? 1 : 0);
    expect(preview()).toHaveLength(edit ? 0 : 1);
    if (edit) {
      expect(form()[0].props.titleDraft).toBe(task.title);
      expect(form()[0].props.draft).toMatchObject({ contexts: '@home, @work', tags: '#trip' });
    }
  };
  checkActive();
  expect.soft(commits).toHaveBeenCalledOnce();
  commits.mockClear();
  act(() => tree.root.findByType(Modal).props.onShow());
  const pager = tree.root.findByProps({ pagingEnabled: true });
  act(() => pager.parent!.props.onLayout({ nativeEvent: { layout: { width: 400.12 } } }));
  await act(async () => { await vi.advanceTimersByTimeAsync(300); });
  expect.soft(commits).not.toHaveBeenCalled();
  expect.soft(tokens).toHaveBeenCalledTimes(edit ? 1 : 0);
  expect.soft(people).not.toHaveBeenCalled();
  expect.soft(layer()).toEqual({ renderToHardwareTextureAndroid: undefined, needsOffscreenAlphaCompositing: undefined });
  checkActive();
  expect(animation.finish).toBeTypeOf('function');
  act(() => animation.finish!(true));
  expect(layer()).toEqual({ renderToHardwareTextureAndroid: undefined, needsOffscreenAlphaCompositing: undefined });
  checkActive();
  await act(async () => { await vi.advanceTimersByTimeAsync(32); });
  expect(form()).toHaveLength(1);
  expect(preview()).toHaveLength(1);
  expect(form()[0].props.containerWidth).toBe(400);
  expect(tokens).toHaveBeenCalledOnce();
  expect(people).not.toHaveBeenCalled();
});

it('prevents a swipe into an empty page, then cancels warmup on rapid reopen', () => {
  const tokens = vi.spyOn(useTaskStore.getState(), 'getDerivedState');
  const render = (sessionId?: number) => (
    <ToastProvider>
      <TaskEditModal visible={!!sessionId} sessionId={sessionId} task={sessionId ? task : null}
        defaultTab="view" onClose={vi.fn()} onSave={vi.fn()} />
    </ToastProvider>
  );
  const forms = () => tree.root.findAll(node => typeof node.props.renderField === 'function');
  act(() => { tree = create(render(1)); });
  const window = tree.root.findByType(Modal);
  act(() => window.props.onShow());
  act(() => { vi.advanceTimersByTime(20); });
  expect(tree.root.findByProps({ pagingEnabled: true }).props.scrollEnabled).toBe(false);
  act(() => tree.root.findByProps({ pagingEnabled: true }).props.onScrollBeginDrag());
  expect(forms()).toHaveLength(0);
  expect(tokens).not.toHaveBeenCalled();
  act(() => animation.finish!(true));
  act(() => tree.update(render()));
  act(() => tree.update(render(2)));
  act(() => { vi.advanceTimersByTime(300); });
  expect(tree.root.findByType(Modal)).toBe(window);
  expect(forms()).toHaveLength(0);
  expect(tokens).not.toHaveBeenCalled();
  act(() => animation.finish!(true));
  act(() => { vi.advanceTimersByTime(32); });
  expect(forms()).toHaveLength(1);
  act(() => tree.update(render(3)));
  expect(forms()).toHaveLength(0);
  act(() => { vi.advanceTimersByTime(32); });
  expect(forms()).toHaveLength(1);
});
