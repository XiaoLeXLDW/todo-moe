import React, { Profiler } from 'react';
import { Modal, Pressable } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useTaskStore, type Task } from '@mindwtr/core';
import { NavigationContext } from '@react-navigation/core';
import { ToastProvider } from '@/contexts/toast-context';
import { MoeChecklistItem } from '@/moe/MoeChecklistItem';
import { MoePageSheetHost } from '@/moe/MoePageSheetHost';
import { TaskEditModalHost, type OpenTaskEditor } from './task-edit-modal-host';
import { TaskEditModal } from './task-edit-modal';
import { TaskEditOpeningCheck } from './task-edit/TaskEditOpeningCheck';
import { TaskEditOverlayStack } from './task-edit/TaskEditOverlayStack';
import { TaskEditProjectPicker } from './task-edit/TaskEditProjectPicker';
import * as metadata from './task-metadata-suggestions';

const animation = vi.hoisted(() => ({ finish: undefined as undefined | ((finished: boolean) => void) }));
vi.mock('react-native', async (original) => ({
  ...await original<typeof import('react-native')>(),
  Platform: { OS: 'android', Version: 36, select: (options: any) => options.android ?? options.default },
  BackHandler: { addEventListener: () => ({ remove() {} }) },
}));
vi.mock('react-native-reanimated', async (original) => ({
  ...await original() as object,
  withTiming: (value: number, _: unknown, finish?: (finished: boolean) => void) => {
    if (value === 1 && finish) animation.finish = finish;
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
});
afterEach(() => {
  act(() => tree?.unmount());
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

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
  expect(tree.root.findByProps({ testID: 'moe-page-surface' }).props.style.at(-1)).toEqual({ transform: [{ translateY: 844 }] });
  expect(animation.finish).toBeTypeOf('function');
  expect(tree.root.findAllByType(Modal).filter(node => node.props.visible)).toHaveLength(0);
  expect(tree.root.findAll(node => typeof node.props.renderField === 'function')).toHaveLength(0);
  act(() => animation.finish!(true));
  await act(async () => { await vi.advanceTimersByTimeAsync(32); });
  expect(tree.root.findAll(node => typeof node.props.renderField === 'function')).toHaveLength(1);
  expect(background).not.toHaveBeenCalled();
  const editor = tree.root.find(node => node.props.sessionId === 1 && typeof node.props.onClose === 'function');
  act(() => editor.props.onClose());
  expect(tree.root.findAllByProps({ testID: 'moe-page-surface' })).not.toHaveLength(0);
  act(() => { vi.advanceTimersByTime(330); });
  expect(tree.root.findAllByProps({ testID: 'moe-page-surface' })).toHaveLength(0);
  expect(subscribers()).toHaveLength(0);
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
  const active = () => tree.root.find(node => typeof node.type === 'function' && node.type.name === 'TaskEditModalInner');
  const staleClose = active().props.onClose;
  act(() => setFocused(false));
  expect(nativeBack.current).toBeNull();
  act(() => setFocused(true));
  act(() => { expect(nativeBack.current?.()).toBe(true); });
  expect(active().props.visible).toBe(false);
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
  act(() => pager.parent!.props.onLayout({ nativeEvent: { layout: { width: 390.12 } } }));
  await act(async () => { await vi.advanceTimersByTimeAsync(300); });
  expect.soft(commits).not.toHaveBeenCalled();
  expect.soft(tokens).not.toHaveBeenCalled();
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
  expect(tokens).toHaveBeenCalled();
  expect(people).toHaveBeenCalled();
});

it('lets a gesture reveal the other page without indexing, then cancels warmup on rapid reopen', () => {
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
  act(() => tree.root.findByProps({ pagingEnabled: true }).props.onScrollBeginDrag());
  expect(forms()).toHaveLength(1);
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
