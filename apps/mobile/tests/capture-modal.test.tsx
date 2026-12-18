import React from 'react';
import {
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  Text,
  TextInput,
} from 'react-native';
import { act, create } from 'react-test-renderer';
import { Freeze } from 'react-freeze';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAIProvider, type AppData } from '@mindwtr/core';
import { getAttachmentsDir } from '@/lib/attachment-sync-utils';
import { resolveHref } from 'expo-router/build/link/href';
import { logError } from '@/lib/app-log';
import type { ToastOptions } from '@/contexts/toast-context';

import { AppPressable } from '@/components/app-pressable';
import CaptureScreen, { sanitizeCaptureReturnToParam } from '@/app/capture-modal';

const { hardwareBack, openTaskScreen, parseQuickAdd, returnToPreviousApp, routerMocks, routeParams, showToast, stashPendingCaptureTaskOpen, storeState } = vi.hoisted(() => {
  const parseQuickAdd = vi.fn<(value: string) => any>((value: string) => ({ title: value, props: {}, invalidDateCommands: [] }));
  return {
    hardwareBack: {
      handler: null as (() => boolean) | null,
      remove: vi.fn(),
    },
    openTaskScreen: vi.fn(),
    showToast: vi.fn<(options: ToastOptions) => void>(),
    returnToPreviousApp: vi.fn(),
    stashPendingCaptureTaskOpen: vi.fn(),
    parseQuickAdd,
    routerMocks: {
      back: vi.fn(),
      canGoBack: vi.fn(),
      push: vi.fn(),
      replace: vi.fn(),
    },
    routeParams: {
      current: { text: encodeURIComponent('Shared text') } as Record<string, string>,
      focused: true,
      focusListeners: new Set<() => void>(),
    },
    storeState: {
      addProject: vi.fn(),
      addTask: vi.fn(),
      addTasks: vi.fn(),
      projects: [] as any[],
      tasks: [] as any[],
      settings: { ai: { enabled: false }, features: {} },
      areas: [] as any[],
    },
  };
});

vi.mock('expo-router', () => ({
  useLocalSearchParams: () => routeParams.current,
  usePathname: () => '/projects-screen',
  useRouter: () => routerMocks,
}));

vi.mock('@react-navigation/native', () => ({
  useIsFocused: () => routeParams.focused,
  useNavigation: () => ({
    isFocused: () => routeParams.focused,
    addListener: (_event: 'focus', listener: () => void) => {
      routeParams.focusListeners.add(listener);
      return () => { routeParams.focusListeners.delete(listener); };
    },
  }),
}));

vi.mock('@mindwtr/core', async () => {
  // The shared capture transaction runs real; only its store actions are substituted.
  const actual = await vi.importActual<typeof import('@mindwtr/core')>('@mindwtr/core');
  return {
  CaptureSessionCoordinator: actual.CaptureSessionCoordinator,
  executeCaptureTransaction: actual.executeCaptureTransaction,
  getPendingInitialStoreLoad: actual.getPendingInitialStoreLoad,
  prepareCaptureTask: actual.prepareCaptureTask,
  buildQuickAddParseOptions: actual.buildQuickAddParseOptions,
  buildQuickAddPreviewEntries: actual.buildQuickAddPreviewEntries,
  formatQuickAddHelp: actual.formatQuickAddHelp,
  getPersonOptionNames: actual.getPersonOptionNames,
  createAIProvider: vi.fn(),
  DEFAULT_PROJECT_COLOR: '#94a3b8',
  getQuickAddProjectInitialProps: (props: any, fallbackAreaId?: string | null) => {
    const areaId = props?.areaId || fallbackAreaId || undefined;
    return areaId ? { areaId } : undefined;
  },
  getUsedTaskTokens: vi.fn(() => []),
  isSandboxMode: () => false,
  normalizeTimeEstimate: actual.normalizeTimeEstimate,
  isNaturalLanguageDatesEnabled: (settings?: { gtd?: { naturalLanguageDates?: boolean } } | null) =>
    settings?.gtd?.naturalLanguageDates !== false,
  isSelectableProjectForTaskAssignment: vi.fn((project: any) => (
    !project.deletedAt && project.status !== 'archived' && project.status !== 'completed'
  )),
  parseQuickAdd,
  normalizeClockTimeInput: (value?: string | null) => String(value ?? '').trim(),
  resolveDefaultNewTaskAreaId: (settings: any, areas: any[]) => {
    const areaId = settings?.gtd?.defaultAreaId;
    return typeof areaId === 'string' && areas.some((area) => area.id === areaId && !area.deletedAt)
      ? areaId
      : undefined;
  },
  resolveFeatureFlags: actual.resolveFeatureFlags,
  shallow: (left: unknown, right: unknown) => Object.is(left, right),
  splitQuickAddBulkLines: (input: string) => input
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean),
  tFallback: (t: (key: string) => string, key: string, fallback: string) => {
    const value = t(key);
    return value && value !== key ? value : fallback;
  },
  useTaskStore: (selector?: (state: typeof storeState) => unknown) => (
    typeof selector === 'function' ? selector(storeState) : storeState
  ),
};
});

vi.mock('@/contexts/language-context', () => ({
  useLanguage: () => ({
    t: (key: string) =>
      ({
        'nav.addTask': 'Add Task',
        'quickAdd.example': 'Quick add',
        'common.cancel': 'Cancel',
        'common.done': 'Done',
        'common.save': 'Save',
        'common.notice': 'Notice',
        'quickAdd.saveAndEdit': 'Save & edit',
        'quickAdd.invalidDateCommand': 'Invalid date command',
        'copilot.suggested': 'Suggested',
        'copilot.applyHint': 'Tap to apply',
        'copilot.applied': 'Applied',
        'quickAdd.help': 'Help text',
        'taskEdit.descriptionLabel': 'Description',
        'taskEdit.descriptionPlaceholder': 'Add notes...',
      }[key] ?? key),
  }),
}));

vi.mock('@/hooks/use-theme-tokens', () => ({ useThemeTokens: () => ({ isMaterial: false }) }));
vi.mock('@/hooks/use-theme-colors', () => ({
  useThemeColors: () => ({
    bg: '#0f172a',
    cardBg: '#111827',
    inputBg: '#1f2937',
    border: '#334155',
    text: '#f8fafc',
    secondaryText: '#94a3b8',
  }),
}));

vi.mock('@/contexts/toast-context', () => ({
  ToastViewport: () => null,
  useToast: () => ({
    showToast,
    dismissToast: vi.fn(),
  }),
}));

vi.mock('@/lib/ai-config', () => ({
  buildCopilotConfig: vi.fn(),
  isAIKeyRequired: vi.fn(() => false),
  loadAIKey: vi.fn().mockResolvedValue(''),
}));

vi.mock('@/lib/app-log', () => ({
  logError: vi.fn(),
  logInfo: vi.fn(),
}));

vi.mock('@/lib/hardware-back', () => ({
  returnToPreviousApp,
  addHardwareBackPressListener: (handler: () => boolean) => {
    hardwareBack.handler = handler;
    return {
      remove: () => {
        hardwareBack.remove();
        if (hardwareBack.handler === handler) hardwareBack.handler = null;
      },
    };
  },
}));

vi.mock('@/lib/task-meta-navigation', () => ({
  openTaskScreen,
  stashPendingCaptureTaskOpen,
}));

vi.mock('@/lib/attachment-sync-utils', () => ({
  getAttachmentsDir: vi.fn(async () => 'file:///data/mindwtr/attachments/'),
}));

const findTouchableByText = (tree: ReturnType<typeof create>, label: string, root = tree.root) => {
  const button = root.findAll((node) => (
    node.type === AppPressable
    && node.findAllByType(Text).some((child) => child.props.children === label)
  ))[0];
  if (!button) throw new Error(`Button not found for ${label}`);
  return button;
};

describe('CaptureScreen', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hardwareBack.handler = null;
    parseQuickAdd.mockImplementation((value: string) => ({ title: value, props: {}, invalidDateCommands: [] }));
    routerMocks.canGoBack.mockReturnValue(false);
    routeParams.focused = true;
    routeParams.focusListeners.clear();
    routeParams.current = { text: encodeURIComponent('Shared text') };
    storeState.addProject.mockResolvedValue(null);
    storeState.addTask.mockResolvedValue({ success: true, id: 'task-created' });
    storeState.projects = [];
    storeState.areas = [];
  });

  it.each([
    ['share', 'keyboard'], ['project', 'keyboard'], ['share', 'save and edit'],
  ])('submits once from %s when %s and Save arrive together', async (entry, firstAction) => {
    routerMocks.canGoBack.mockReturnValue(true);
    if (entry === 'project') {
      storeState.projects = [{ id: 'project-1', title: 'Launch', status: 'active' }];
      routeParams.current = {
        initialValue: 'Project task',
        initialProps: JSON.stringify({ projectId: 'project-1', status: 'next' }),
        returnTo: '/projects-screen?projectId=project-1',
      };
    }
    let finishWrite!: () => void;
    const pending = new Promise<void>((resolve) => { finishWrite = resolve; });
    storeState.addTask.mockImplementation(() => pending.then(() => ({ success: true, id: 'saved' })));
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(<CaptureScreen />); });
    const save = findTouchableByText(tree, 'Save').props.onPress;
    const queuedCancel = findTouchableByText(tree, 'Cancel').props.onPress;

    await act(async () => {
      if (firstAction === 'keyboard') tree.root.findByType(TextInput).props.onSubmitEditing();
      else findTouchableByText(tree, 'Save & edit').props.onPress();
      save();
    });
    expect(storeState.addTask).toHaveBeenCalledTimes(1);
    if (entry === 'project') {
      expect(storeState.addTask).toHaveBeenCalledWith('Project task', { projectId: 'project-1', status: 'next' });
    }
    expect(findTouchableByText(tree, 'Cancel').props.disabled).toBe(true);
    act(() => {
      queuedCancel();
      expect(hardwareBack.handler?.()).toBe(true);
    });
    expect(routerMocks.back).not.toHaveBeenCalled();
    expect(openTaskScreen).not.toHaveBeenCalled();

    await act(async () => { finishWrite(); });
    // A late native tap may arrive after the write, during the navigation transition.
    await act(async () => { save(); });
    expect(storeState.addTask).toHaveBeenCalledTimes(1);
    expect(routerMocks.back).toHaveBeenCalledTimes(firstAction === 'keyboard' ? 1 : 0);
    expect(routerMocks.replace).not.toHaveBeenCalled();
    expect(openTaskScreen).toHaveBeenCalledTimes(firstAction === 'save and edit' ? 1 : 0);
  });

  const preparePendingAttachmentShare = async () => {
    const { useTaskStore, setStorageAdapter, flushPendingSave } =
      await vi.importActual<typeof import('@mindwtr/core')>('@mindwtr/core');
    let data: AppData = { tasks: [], projects: [], areas: [], sections: [], settings: {} };
    setStorageAdapter({ getData: async () => data, saveData: async (next) => { data = next; } });
    useTaskStore.setState(useTaskStore.getInitialState(), true);
    await useTaskStore.getState().fetchData();
    storeState.addTask.mockImplementation(useTaskStore.getState().addTask);
    routerMocks.canGoBack.mockReturnValue(true);
    const directory = 'file:///data/mindwtr/attachments/';
    let release!: (value: string) => void;
    const pendingDirectory = new Promise<string>((resolve) => { release = resolve; });
    vi.mocked(getAttachmentsDir).mockImplementationOnce(() => pendingDirectory);
    routeParams.current = { text: 'Same share', initialProps: JSON.stringify({
      attachments: [{ kind: 'file', id: 'file-a', uri: directory + 'picture.jpg' }],
    }) };
    return {
      finishLookup: () => release(directory),
      readSavedTasks: async () => {
        await flushPendingSave();
        return data.tasks;
      },
    };
  };

  it('stores one ID and one attachment after leaving and returning to the same saving draft', async () => {
    const share = await preparePendingAttachmentShare();
    let tree!: ReturnType<typeof create>;
    await act(async () => { tree = create(<CaptureScreen />); });
    await act(async () => { findTouchableByText(tree, 'Save').props.onPress(); });
    routeParams.focused = false;
    act(() => tree.update(<CaptureScreen />));
    routeParams.focused = true;
    act(() => tree.update(<CaptureScreen />));
    await act(async () => { tree.root.findByProps({ placeholder: 'Quick add' }).props.onSubmitEditing(); });
    await act(async () => { share.finishLookup(); });
    const tasks = await share.readSavedTasks();
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({ title: 'Same share', attachments: [{ id: 'file-a' }] });
    expect(routerMocks.back).toHaveBeenCalledTimes(1);
    act(() => tree.unmount());
  });

  describe('with a frozen capture route', () => {
    const screen = (frozen: boolean) => <Freeze freeze={frozen}><CaptureScreen /></Freeze>;

    it.each(['covered', 'regaining focus'])('returns once after an attachment is saved while %s', async phase => {
      const share = await preparePendingAttachmentShare();
      let tree!: ReturnType<typeof create>;
      await act(async () => { tree = create(screen(false)); });
      await act(async () => { findTouchableByText(tree, 'Save').props.onPress(); });
      routeParams.focused = false;
      await act(async () => { tree.update(screen(true)); });
      expect(tree.toJSON()).toBeNull();

      // Navigation can regain focus before the native stack reveals the form.
      routeParams.focused = phase === 'regaining focus';
      await act(async () => { share.finishLookup(); });
      const tasks = await share.readSavedTasks();
      expect(tasks).toHaveLength(1);
      expect(tasks[0]).toMatchObject({ title: 'Same share', attachments: [{ id: 'file-a' }] });
      expect(routerMocks.back).not.toHaveBeenCalled();

      routeParams.focused = true;
      await act(async () => { tree.update(screen(false)); });
      expect(routerMocks.back).toHaveBeenCalledTimes(1);
      act(() => routeParams.focusListeners.forEach(listener => listener()));
      expect(routerMocks.back).toHaveBeenCalledTimes(1);
      expect(routerMocks.replace).not.toHaveBeenCalled();
      act(() => tree.unmount());
    });

    it.each(['Cancel', 'Create tasks'])('accepts %s on the bulk confirmation after thawing', async action => {
      routeParams.current = { text: 'First\nSecond' };
      routerMocks.canGoBack.mockReturnValue(true);
      let tree!: ReturnType<typeof create>;
      await act(async () => { tree = create(screen(false)); });
      act(() => { findTouchableByText(tree, 'Save').props.onPress(); });
      expect(tree.root.findByProps({ accessibilityViewIsModal: true })).toBeTruthy();
      routeParams.focused = false;
      await act(async () => { tree.update(screen(true)); });
      expect(tree.toJSON()).toBeNull();
      routeParams.focused = true;
      await act(async () => { tree.update(screen(false)); });
      const dialog = tree.root.findByProps({ accessibilityViewIsModal: true });
      await act(async () => { findTouchableByText(tree, action, dialog).props.onPress(); });

      expect(tree.root.findAllByProps({ accessibilityViewIsModal: true })).toHaveLength(0);
      if (action === 'Cancel') {
        expect(storeState.addTasks).not.toHaveBeenCalled();
        expect(routerMocks.back).not.toHaveBeenCalled();
        expect(tree.root.findByType(TextInput).props.value).toBe('First\nSecond');
        expect(tree.root.findByType(TextInput).props.editable).toBe(true);
      } else {
        expect(storeState.addTasks).toHaveBeenCalledTimes(1);
        expect(storeState.addTasks).toHaveBeenCalledWith([
          { title: 'First', initialProps: { status: 'inbox' } },
          { title: 'Second', initialProps: { status: 'inbox' } },
        ]);
        expect(routerMocks.back).toHaveBeenCalledTimes(1);
      }
      act(() => tree.unmount());
    });
  });

  it.each(['single', 'bulk', 'save and edit'])('delivers a hidden %s success once when the original draft regains focus', async mode => {
    routeParams.current = { text: mode === 'bulk' ? 'One\nTwo' : 'One' };
    routerMocks.canGoBack.mockReturnValue(true);
    let finish!: () => void;
    const pending = new Promise<void>(resolve => { finish = resolve; });
    const write = mode === 'bulk' ? storeState.addTasks : storeState.addTask;
    write.mockImplementationOnce(() => pending.then(() => ({ success: true, id: 'only-id' })));
    let tree!: ReturnType<typeof create>;
    await act(async () => { tree = create(<CaptureScreen />); });
    await act(async () => { findTouchableByText(tree, mode === 'save and edit' ? 'Save & edit' : 'Save').props.onPress(); });
    if (mode === 'bulk') await act(async () => { findTouchableByText(tree, 'Create tasks').props.onPress(); });
    routeParams.focused = false;
    // Frozen native stacks can deliver focus events without rendering the blur.
    if (mode !== 'save and edit') act(() => tree.update(<CaptureScreen />));
    await act(async () => { finish(); });
    expect(routerMocks.back).not.toHaveBeenCalled();
    expect(openTaskScreen).not.toHaveBeenCalled();
    routeParams.focused = true;
    if (mode === 'save and edit') act(() => routeParams.focusListeners.forEach(listener => listener()));
    else act(() => tree.update(<CaptureScreen />));
    await act(async () => { tree.root.findByProps({ placeholder: 'Quick add' }).props.onSubmitEditing(); });
    expect(write).toHaveBeenCalledTimes(1);
    expect(routerMocks.back).toHaveBeenCalledTimes(mode === 'save and edit' ? 0 : 1);
    expect(openTaskScreen).toHaveBeenCalledTimes(mode === 'save and edit' ? 1 : 0);
    act(() => tree.unmount());
  });

  it.each(['focus', 'unmount'])('keeps a hidden failed draft recoverable on %s', async next => {
    const alert = vi.spyOn(Alert, 'alert').mockImplementation(() => {});
    let fail!: () => void;
    const pending = new Promise<void>(resolve => { fail = resolve; });
    storeState.addTask.mockImplementationOnce(() => pending.then(() => ({ success: false, error: 'offline' })));
    let tree!: ReturnType<typeof create>;
    await act(async () => { tree = create(<CaptureScreen />); });
    await act(async () => { findTouchableByText(tree, 'Save').props.onPress(); });
    routeParams.focused = false;
    act(() => tree.update(<CaptureScreen />));
    await act(async () => { fail(); });
    expect(showToast).not.toHaveBeenCalled();
    expect(alert).not.toHaveBeenCalled();
    if (next === 'unmount') {
      act(() => tree.unmount());
      expect(alert).toHaveBeenCalledTimes(1);
    } else {
      routeParams.focused = true;
      act(() => tree.update(<CaptureScreen />));
      expect(showToast).toHaveBeenCalledTimes(1);
      expect(alert).not.toHaveBeenCalled();
      await act(async () => { findTouchableByText(tree, 'Save').props.onPress(); });
      expect(storeState.addTask).toHaveBeenCalledTimes(2);
      act(() => tree.unmount());
    }
    expect(routerMocks.push).not.toHaveBeenCalled();
    alert.mockRestore();
  });

  it('requires the bulk confirmation to belong to the focused route before accepting a queued tap', async () => {
    routeParams.current = { text: 'First\nSecond' };
    let tree!: ReturnType<typeof create>;
    await act(async () => { tree = create(<CaptureScreen />); });
    act(() => { findTouchableByText(tree, 'Save').props.onPress(); });
    const confirm = findTouchableByText(tree, 'Create tasks').props.onPress;
    routeParams.focused = false;
    expect(hardwareBack.handler?.()).toBe(false);
    await act(async () => { confirm(); });
    expect(storeState.addTasks).not.toHaveBeenCalled();
    routeParams.focused = true;
    await act(async () => { confirm(); });
    expect(storeState.addTasks).toHaveBeenCalledTimes(1);
    act(() => tree.unmount());
  });

  it.each(['single', 'bulk'])('can restore a replaced %s draft after its write fails without taking over the new share', async mode => {
    const alert = vi.spyOn(Alert, 'alert').mockImplementation(() => {});
    const originalText = mode === 'bulk' ? 'First line\nSecond line' : 'Edited %20 title';
    const editedNote = mode === 'bulk' ? '' : 'Edited note';
    const attachment = { kind: 'file', id: 'first-file', uri: 'file:///data/mindwtr/attachments/a%20b.jpg' };
    storeState.projects = [{ id: 'original-project', title: 'Launch', status: 'active' }];
    routeParams.current = { text: 'Prefill', initialProps: JSON.stringify({
      description: 'Prefill note', projectId: 'original-project', attachments: [attachment],
    }) };
    let fail!: () => void;
    const deferred = new Promise<void>(resolve => { fail = resolve; });
    const write = mode === 'bulk' ? storeState.addTasks : storeState.addTask;
    write.mockImplementationOnce(async () => {
      await deferred;
      if (mode === 'bulk') throw new Error('bulk write refused');
      return { success: false, error: 'write refused' };
    });
    let tree!: ReturnType<typeof create>;
    await act(async () => { tree = create(<CaptureScreen />); });
    act(() => {
      tree.root.findByProps({ placeholder: 'Quick add' }).props.onChangeText(originalText);
      tree.root.findByProps({ placeholder: 'Add notes...' }).props.onChangeText(editedNote);
    });
    await act(async () => { findTouchableByText(tree, 'Save').props.onPress(); });
    if (mode === 'bulk') await act(async () => { findTouchableByText(tree, 'Create tasks').props.onPress(); });
    const newShare = { text: 'New share' };
    routeParams.current = newShare;
    act(() => tree.update(<CaptureScreen />));
    act(() => tree.root.findByProps({ placeholder: 'Quick add' }).props.onChangeText('New unsaved edits'));
    await act(async () => { fail(); });
    expect(logError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ scope: 'capture' }));
    expect(alert).toHaveBeenCalledWith('quickAdd.previousSaveFailed', originalText, expect.any(Array), { cancelable: false });
    expect(routerMocks.push).not.toHaveBeenCalled();
    act(() => { alert.mock.lastCall?.[2]?.find(button => button.text === 'quickAdd.restoreDraft')?.onPress?.(); });
    expect(routerMocks.push).toHaveBeenCalledTimes(1);
    expect(routerMocks.replace).not.toHaveBeenCalled();
    expect(routerMocks.back).not.toHaveBeenCalled();
    expect(tree.root.findByProps({ placeholder: 'Quick add' }).props.value).toBe('New unsaved edits');
    const href = resolveHref(routerMocks.push.mock.lastCall![0]);
    // Expo parses the URL query, then useLocalSearchParams decodes each route value.
    const query = new URL(href, 'https://example.test').searchParams;
    routeParams.current = Object.fromEntries(Array.from(query, ([name, raw]) => [name, decodeURIComponent(raw)]));
    let recovery!: ReturnType<typeof create>;
    act(() => { recovery = create(<CaptureScreen />); });
    expect(recovery.root.findByProps({ placeholder: 'Quick add' }).props.value).toBe(originalText);
    expect(recovery.root.findByProps({ placeholder: 'Add notes...' }).props.value).toBe(editedNote);
    write.mockResolvedValueOnce({ success: true, id: 'recovered' });
    routerMocks.canGoBack.mockReturnValue(true);
    await act(async () => { findTouchableByText(recovery, 'Save').props.onPress(); });
    if (mode === 'bulk') await act(async () => { findTouchableByText(recovery, 'Create tasks').props.onPress(); });
    const props = mode === 'bulk' ? write.mock.lastCall![0][0].initialProps : write.mock.lastCall![1];
    expect(props).toMatchObject({ projectId: 'original-project', attachments: [attachment] });
    expect(props.description).toBe(editedNote || undefined);
    if (mode === 'bulk') expect(write.mock.lastCall![0][1].initialProps.attachments).toBeUndefined();
    expect(write).toHaveBeenCalledTimes(2);
    expect(routerMocks.back).toHaveBeenCalledTimes(1);
    act(() => recovery.unmount());
    routeParams.current = newShare;
    act(() => tree.update(<CaptureScreen />));
    expect(tree.root.findByProps({ placeholder: 'Quick add' }).props.value).toBe('New unsaved edits');
    act(() => tree.unmount());
    alert.mockRestore();
  });

  it('retains the draft after a failed save and lets the user retry once', async () => {
    routerMocks.canGoBack.mockReturnValue(true);
    storeState.addTask.mockResolvedValueOnce({ success: false, error: 'write failed' });
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(<CaptureScreen />); });
    act(() => { tree.root.findByType(TextInput).props.onChangeText('Edited title'); });
    await act(async () => { findTouchableByText(tree, 'Save').props.onPress(); });
    expect(routerMocks.back).not.toHaveBeenCalled();
    expect(tree.root.findByType(TextInput).props.value).toBe('Edited title');
    await act(async () => {
      tree.root.findByType(TextInput).props.onSubmitEditing();
      findTouchableByText(tree, 'Save').props.onPress();
    });
    expect(storeState.addTask).toHaveBeenCalledTimes(2);
    expect(routerMocks.back).toHaveBeenCalledTimes(1);
  });

  it('accepts a bulk confirmation once and keeps the same lines available for retry', async () => {
    const lines = 'First task\nSecond task';
    routeParams.current = { text: encodeURIComponent(lines) };
    routerMocks.canGoBack.mockReturnValue(true);
    storeState.addTasks.mockReset().mockResolvedValueOnce({ success: false }).mockResolvedValue({ success: true });
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(<CaptureScreen />); });
    const submitBulk = async () => {
      act(() => { findTouchableByText(tree, 'Save').props.onPress(); });
      const confirm = findTouchableByText(tree, 'Create tasks').props.onPress;
      await act(async () => { confirm(); confirm(); });
    };
    await submitBulk();
    expect(storeState.addTasks).toHaveBeenCalledTimes(1);
    expect(tree.root.findByType(TextInput).props.value).toBe(lines);
    expect(routerMocks.back).not.toHaveBeenCalled();
    await submitBulk();
    expect(storeState.addTasks).toHaveBeenCalledTimes(2);
    expect(routerMocks.back).toHaveBeenCalledTimes(1);
  });

  it('lets the user keep edited share notes on Back and leaves only on explicit discard', async () => {
    routerMocks.canGoBack.mockReturnValue(true);
    routeParams.current = {
      text: 'Shared title',
      initialProps: JSON.stringify({ description: 'Shared note' }),
    };
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(<CaptureScreen />); });
    const note = tree.root.findByProps({ placeholder: 'Add notes...' });
    act(() => { note.props.onChangeText('My note'); });
    act(() => { findTouchableByText(tree, 'Cancel').props.onPress(); });
    expect(routerMocks.back).not.toHaveBeenCalled();
    const firstDiscard = findTouchableByText(tree, 'Discard').props.onPress;
    act(() => { expect(hardwareBack.handler?.()).toBe(true); });
    expect(tree.root.findByProps({ placeholder: 'Add notes...' }).props.value).toBe('My note');
    expect(tree.root.findByType(ScrollView).props.accessibilityElementsHidden).toBe(false);
    // A tap from the dismissed confirmation cannot discard the retained draft.
    act(() => { firstDiscard(); });
    expect(routerMocks.back).not.toHaveBeenCalled();
    act(() => { expect(hardwareBack.handler?.()).toBe(true); });
    const discard = findTouchableByText(tree, 'Discard').props.onPress;
    act(() => { discard(); discard(); });
    expect(routerMocks.back).toHaveBeenCalledTimes(1);
    expect(storeState.addTask).not.toHaveBeenCalled();
  });

  it('leaves directly after restoring the original shared title and note', () => {
    routeParams.current = { text: 'Shared title', initialProps: JSON.stringify({ description: 'Shared note' }) };
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(<CaptureScreen />); });
    const title = tree.root.findByProps({ placeholder: 'Quick add' });
    act(() => { title.props.onChangeText('My title'); });
    act(() => { title.props.onChangeText('Shared title'); });
    // Leave a clean hardware Back to the router/OS, including a cold system share.
    act(() => { expect(hardwareBack.handler?.() ?? false).toBe(false); });
    expect(routerMocks.replace).not.toHaveBeenCalled();
    act(() => { findTouchableByText(tree, 'Cancel').props.onPress(); });
    expect(routerMocks.replace).toHaveBeenCalledExactlyOnceWith('/inbox');
    expect(storeState.addTask).not.toHaveBeenCalled();
  });

  it('ignores an old editor handoff after a new share opens during its write', async () => {
    let finishWrite!: () => void;
    const pending = new Promise<void>((resolve) => { finishWrite = resolve; });
    storeState.addTask.mockImplementationOnce(() => pending.then(() => ({ success: true, id: 'old' })));
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(<CaptureScreen />); });
    await act(async () => { findTouchableByText(tree, 'Save & edit').props.onPress(); });
    routeParams.current = { text: 'Second share' };
    act(() => { tree.update(<CaptureScreen />); });
    await act(async () => { finishWrite(); });
    expect(openTaskScreen).not.toHaveBeenCalled();
    expect(tree.root.findByType(TextInput).props.value).toBe('Second share');
    await act(async () => { findTouchableByText(tree, 'Save').props.onPress(); });
    expect(storeState.addTask).toHaveBeenCalledTimes(2);
    expect(routerMocks.replace).toHaveBeenCalledExactlyOnceWith('/inbox');
  });

  it('ignores late bulk confirmation actions from a previous share', async () => {
    routeParams.current = { text: 'First\nSecond' };
    let tree!: ReturnType<typeof create>;
    await act(async () => { tree = create(<CaptureScreen />); });
    act(() => { findTouchableByText(tree, 'Save').props.onPress(); });
    const oldConfirm = findTouchableByText(tree, 'Create tasks').props.onPress;
    const oldCancel = tree.root.find(node => node.type === Pressable && node.props.accessibilityLabel === 'Cancel').props.onPress;
    routeParams.current = { text: 'New share' };
    act(() => { tree.update(<CaptureScreen />); });
    act(() => { tree.root.findByType(TextInput).props.onChangeText('Edited new share'); });
    act(() => { findTouchableByText(tree, 'Cancel').props.onPress(); });
    await act(async () => { oldCancel(); oldConfirm(); });
    expect(storeState.addTasks).not.toHaveBeenCalled();
    expect(routerMocks.replace).not.toHaveBeenCalled();
    expect(findTouchableByText(tree, 'Discard')).toBeDefined();
    expect(tree.root.findByType(TextInput).props.value).toBe('Edited new share');
  });

  it('reads the parsed draft back as chips under the input', () => {
    parseQuickAdd.mockImplementation((value: string) => ({
      title: value,
      props: { contexts: ['@errands'], dueDate: '2026-08-12' },
      invalidDateCommands: [],
    }));

    let tree!: ReturnType<typeof create>;
    act(() => {
      tree = create(<CaptureScreen />);
    });

    const strip = tree.root.findByProps({ testID: 'quick-add-preview' });
    const chipText = strip.findAllByType(Text).map((node) => node.props.children);
    expect(chipText).toContain('@errands');
    // The resolved date the task will store, formatted for reading.
    expect(chipText.some((text) => typeof text === 'string' && /2026/.test(text))).toBe(true);
  });

  it('returns to inbox when cancelling without a back stack', () => {
    let tree!: ReturnType<typeof create>;

    act(() => {
      tree = create(<CaptureScreen />);
    });

    const cancelButton = findTouchableByText(tree, 'Cancel');

    act(() => {
      cancelButton.props.onPress();
    });

    expect(routerMocks.back).not.toHaveBeenCalled();
    expect(routerMocks.replace).toHaveBeenCalledWith('/inbox');
  });

  it('returns to a requested internal route when cancelling', () => {
    routeParams.current = {
      text: encodeURIComponent('Shared text'),
      returnTo: encodeURIComponent('/projects-screen?projectId=project-1'),
    };

    let tree!: ReturnType<typeof create>;

    act(() => {
      tree = create(<CaptureScreen />);
    });

    const cancelButton = findTouchableByText(tree, 'Cancel');

    act(() => {
      cancelButton.props.onPress();
    });

    expect(routerMocks.back).not.toHaveBeenCalled();
    expect(routerMocks.replace).toHaveBeenCalledWith('/projects-screen?projectId=project-1');
  });

  it('goes back when cancelling from a stacked navigation flow', () => {
    routerMocks.canGoBack.mockReturnValue(true);

    let tree!: ReturnType<typeof create>;

    act(() => {
      tree = create(<CaptureScreen />);
    });

    const cancelButton = findTouchableByText(tree, 'Cancel');

    act(() => {
      cancelButton.props.onPress();
    });

    expect(routerMocks.back).toHaveBeenCalledTimes(1);
    expect(routerMocks.replace).not.toHaveBeenCalled();
  });

  it('adds keyboard-aware layout and exposes a dismiss action while the keyboard is visible', () => {
    const listeners = new Map<string, ((event?: unknown) => void) | undefined>();
    vi.spyOn(Keyboard, 'addListener').mockImplementation(((eventName: string, listener: (event?: unknown) => void) => {
      listeners.set(eventName, listener);
      return {
        remove: () => {
          listeners.delete(eventName);
        },
      };
    }) as any);
    const dismissSpy = vi.spyOn(Keyboard, 'dismiss');

    let tree!: ReturnType<typeof create>;

    act(() => {
      tree = create(<CaptureScreen />);
    });

    expect(tree.root.findByType(KeyboardAvoidingView)).toBeTruthy();
    expect(tree.root.findByType(ScrollView).props.keyboardShouldPersistTaps).toBe('handled');
    expect(tree.root.findByType(ScrollView).props.keyboardDismissMode).toBe('on-drag');

    act(() => {
      listeners.get('keyboardDidShow')?.();
    });

    const dismissButton = tree.root.find(
      (node) => node.type === AppPressable && node.props.accessibilityLabel === 'Hide keyboard'
    );
    const help = tree.root.findByProps({ accessibilityLabel: 'quickAdd.syntaxHelp' });
    expect(help.props.style[0]).toMatchObject({ width: 40, height: 40 });
    expect(dismissButton.props.style[0]).toMatchObject({ width: 40, height: 40 });
    expect(help.props.accessibilityState.expanded).toBe(false);
    act(() => help.props.onPress());
    expect(help.props.accessibilityState.expanded).toBe(true);
    expect(findTouchableByText(tree, 'Save').props.style[0].minHeight).toBeGreaterThanOrEqual(44);

    act(() => {
      dismissButton.props.onPress();
    });

    expect(dismissSpy).toHaveBeenCalledTimes(1);
  });

  it('submits a capture only once when Save is tapped twice before storage is ready', async () => {
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(<CaptureScreen />); });
    const save = findTouchableByText(tree, 'Save');
    await act(async () => { await Promise.all([save.props.onPress(), save.props.onPress()]); });
    expect(storeState.addTask).toHaveBeenCalledTimes(1);
  });

  it('closes a cancelled system share once when an earlier Save & edit finishes afterwards', async () => {
    let acknowledge!: (result: { success: boolean; id: string }) => void;
    storeState.addTask.mockImplementationOnce(() => new Promise((resolve) => { acknowledge = resolve; }));
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(<CaptureScreen />); });
    await act(async () => { findTouchableByText(tree, 'Save & edit').props.onPress(); });
    expect(storeState.addTask).toHaveBeenCalledOnce();
    expect(findTouchableByText(tree, 'Cancel').props.disabled).toBe(true);

    // A new incoming share owns a fresh, cancellable draft while the old write settles.
    routeParams.current = { text: 'Second share', origin: 'system' };
    act(() => tree.update(<CaptureScreen />));
    const cancel = findTouchableByText(tree, 'Cancel');
    expect(cancel.props.disabled).toBe(false);
    act(() => cancel.props.onPress());
    expect(routerMocks.replace).toHaveBeenCalledExactlyOnceWith('/inbox');
    expect(returnToPreviousApp).toHaveBeenCalledOnce();
    await act(async () => { acknowledge({ success: true, id: 'committed' }); });
    expect(storeState.addTask).toHaveBeenCalledOnce();
    expect(storeState.addTasks).not.toHaveBeenCalled();
    expect(routerMocks.replace).toHaveBeenCalledExactlyOnceWith('/inbox');
    expect(routerMocks.back).not.toHaveBeenCalled();
    expect(returnToPreviousApp).toHaveBeenCalledOnce();
    expect(openTaskScreen).not.toHaveBeenCalled();
    expect(stashPendingCaptureTaskOpen).not.toHaveBeenCalled();
    act(() => tree.unmount());
  });

  it('saves App Action capture details from initial props after confirmation', async () => {
    routeParams.current = {
      initialValue: encodeURIComponent('Call dentist'),
      initialProps: encodeURIComponent(JSON.stringify({
        description: 'Tomorrow morning',
        tags: ['#phone'],
      })),
    };

    let tree!: ReturnType<typeof create>;

    act(() => {
      tree = create(<CaptureScreen />);
    });

    const saveButton = findTouchableByText(tree, 'Save');

    await act(async () => {
      await saveButton.props.onPress();
    });

    expect(storeState.addTask).toHaveBeenCalledWith('Call dentist', {
      status: 'inbox',
      description: 'Tomorrow morning',
      tags: ['#phone'],
    });
    expect(routerMocks.replace).toHaveBeenCalledWith('/inbox');
  });

  it('creates the task with shared-file attachments and drops uris outside the managed dir', async () => {
    routeParams.current = {
      initialValue: encodeURIComponent('report'),
      initialProps: encodeURIComponent(JSON.stringify({
        attachments: [
          {
            id: 'att-1',
            kind: 'file',
            title: 'report.pdf',
            uri: 'file:///data/mindwtr/attachments/att-1.pdf',
            mimeType: 'application/pdf',
            size: 1024,
            createdAt: '2026-07-12T00:00:00.000Z',
            updatedAt: '2026-07-12T00:00:00.000Z',
            localStatus: 'available',
          },
          {
            id: 'att-2',
            kind: 'file',
            title: 'outside.bin',
            uri: 'file:///data/other-app/outside.bin',
            createdAt: '2026-07-12T00:00:00.000Z',
            updatedAt: '2026-07-12T00:00:00.000Z',
          },
        ],
      })),
    };

    let tree!: ReturnType<typeof create>;

    act(() => {
      tree = create(<CaptureScreen />);
    });

    // The pending attachment is visible on the sheet before saving.
    expect(tree.root.findAllByType(Text).some((node) => node.props.children === 'report.pdf')).toBe(true);

    const saveButton = findTouchableByText(tree, 'Save');

    await act(async () => {
      await saveButton.props.onPress();
    });

    expect(storeState.addTask).toHaveBeenCalledTimes(1);
    const [title, initialProps] = storeState.addTask.mock.calls[0];
    expect(title).toBe('report');
    expect(initialProps.attachments).toHaveLength(1);
    expect(initialProps.attachments[0]).toMatchObject({
      id: 'att-1',
      kind: 'file',
      title: 'report.pdf',
      uri: 'file:///data/mindwtr/attachments/att-1.pdf',
      mimeType: 'application/pdf',
      size: 1024,
    });
  });

  // This route is presented modally, so an Alert raised over it is a second
  // native presentation on the first. On iOS it never showed: saving a
  // multi-line paste did nothing and left the screen blocked (#941). The
  // confirmation is drawn on the screen itself now, and no Alert is raised.
  it('dismisses multiline confirmation with hardware Back before creating one task per line', async () => {
    routeParams.current = {
      initialValue: encodeURIComponent('Email Bob\n\nCall Alice /next'),
    };
    parseQuickAdd.mockImplementation((value: string) => ({
      title: value.replace(/\s+\/next$/u, ''),
      props: value.endsWith('/next') ? { status: 'next' } : {},
      invalidDateCommands: [],
    }));
    const alertSpy = vi.spyOn(Alert, 'alert').mockImplementation(vi.fn());

    let tree!: ReturnType<typeof create>;

    act(() => {
      tree = create(<CaptureScreen />);
    });

    const saveButton = findTouchableByText(tree, 'Save');

    await act(async () => {
      await saveButton.props.onPress();
    });

    expect(storeState.addTask).not.toHaveBeenCalled();
    expect(alertSpy).not.toHaveBeenCalled();

    const hiddenForm = tree.root.findByType(ScrollView);
    expect(hiddenForm.props.accessibilityElementsHidden).toBe(true);
    expect(hiddenForm.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(tree.root.find(
      (node) => node.props.accessibilityViewIsModal === true
        && node.props.importantForAccessibility === 'yes'
    )).toBeTruthy();

    const backHandler = hardwareBack.handler;
    expect(backHandler).not.toBeNull();
    let handled = false;
    act(() => {
      handled = backHandler?.() ?? false;
    });

    expect(handled).toBe(true);
    expect(routerMocks.back).not.toHaveBeenCalled();
    expect(routerMocks.replace).not.toHaveBeenCalled();
    expect(storeState.addTasks).not.toHaveBeenCalled();
    expect(tree.root.findAll((node) => (
      node.type === AppPressable
      && node.findAllByType(Text).some((child) => child.props.children === 'Create tasks')
    ))).toHaveLength(0);
    expect(tree.root.findByType(ScrollView).props.accessibilityElementsHidden).toBe(false);
    expect(tree.root.findByType(ScrollView).props.importantForAccessibility).toBe('auto');
    expect(tree.root.findByType(TextInput).props.value).toBe('Email Bob\n\nCall Alice /next');

    await act(async () => {
      await findTouchableByText(tree, 'Save').props.onPress();
    });

    // The confirmation is on screen, reachable as ordinary rendered content.
    const confirmButton = findTouchableByText(tree, 'Create tasks');
    await act(async () => {
      await confirmButton.props.onPress();
    });

    expect(storeState.addTask).not.toHaveBeenCalled();
    expect(storeState.addTasks).toHaveBeenCalledTimes(1);
    expect(storeState.addTasks).toHaveBeenCalledWith([
      { title: 'Email Bob', initialProps: expect.objectContaining({ status: 'inbox' }) },
      { title: 'Call Alice', initialProps: expect.objectContaining({ status: 'next' }) },
    ]);
    expect(routerMocks.replace).toHaveBeenCalledWith('/inbox');
  });

  it('preserves safe status and project initial props from capture links', async () => {
    routeParams.current = {
      initialValue: encodeURIComponent('Project task'),
      initialProps: encodeURIComponent(JSON.stringify({
        projectId: 'project-1',
        status: 'next',
      })),
    };
    storeState.projects = [{
      id: 'project-1',
      title: 'Launch',
      status: 'active',
    }];

    let tree!: ReturnType<typeof create>;

    act(() => {
      tree = create(<CaptureScreen />);
    });

    const saveButton = findTouchableByText(tree, 'Save');

    await act(async () => {
      await saveButton.props.onPress();
    });

    expect(storeState.addTask).toHaveBeenCalledWith('Project task', {
      status: 'next',
      projectId: 'project-1',
    });
  });

  it('sends the app behind the previous screen after a capture opened by a system entry point (#1169)', async () => {
    routeParams.current = { origin: 'system' };
    routerMocks.canGoBack.mockReturnValue(false);
    returnToPreviousApp.mockReturnValue(true);

    let tree!: ReturnType<typeof create>;
    act(() => {
      tree = create(<CaptureScreen />);
    });
    act(() => {
      tree.root.findByType(TextInput).props.onChangeText('Call the plumber');
    });
    await act(async () => {
      await findTouchableByText(tree, 'Save').props.onPress();
    });

    expect(storeState.addTask).toHaveBeenCalledWith('Call the plumber', expect.objectContaining({ status: 'inbox' }));
    expect(routerMocks.replace).toHaveBeenCalledWith('/inbox');
    expect(returnToPreviousApp).toHaveBeenCalledTimes(1);
  });

  it('keeps the app in front after a save from inside the app', async () => {
    routeParams.current = {};
    routerMocks.canGoBack.mockReturnValue(true);

    let tree!: ReturnType<typeof create>;
    act(() => {
      tree = create(<CaptureScreen />);
    });
    act(() => {
      tree.root.findByType(TextInput).props.onChangeText('Call the plumber');
    });
    await act(async () => {
      await findTouchableByText(tree, 'Save').props.onPress();
    });

    expect(routerMocks.back).toHaveBeenCalled();
    expect(returnToPreviousApp).not.toHaveBeenCalled();
  });

  it('stays in the editor when save and edit is chosen from a system entry point', async () => {
    routeParams.current = { origin: 'system' };
    routerMocks.canGoBack.mockReturnValue(false);
    storeState.addTask.mockResolvedValueOnce({ success: true, id: 'task-1' });

    let tree!: ReturnType<typeof create>;
    act(() => {
      tree = create(<CaptureScreen />);
    });
    act(() => {
      tree.root.findByType(TextInput).props.onChangeText('Call the plumber');
    });
    await act(async () => {
      await findTouchableByText(tree, 'Save & edit').props.onPress();
    });

    expect(openTaskScreen).toHaveBeenCalled();
    expect(returnToPreviousApp).not.toHaveBeenCalled();
  });

  it('returns to the requested project route after saving a project task', async () => {
    routeParams.current = {
      initialValue: encodeURIComponent('Project task'),
      initialProps: encodeURIComponent(JSON.stringify({
        projectId: 'project-1',
        status: 'next',
      })),
      returnTo: encodeURIComponent('/projects-screen?projectId=project-1'),
    };
    storeState.projects = [{
      id: 'project-1',
      title: 'Launch',
      status: 'active',
    }];

    let tree!: ReturnType<typeof create>;

    act(() => {
      tree = create(<CaptureScreen />);
    });

    const saveButton = findTouchableByText(tree, 'Save');

    await act(async () => {
      await saveButton.props.onPress();
    });

    expect(storeState.addTask).toHaveBeenCalledWith('Project task', {
      status: 'next',
      projectId: 'project-1',
    });
    expect(routerMocks.replace).toHaveBeenCalledWith('/projects-screen?projectId=project-1');
    expect(routerMocks.replace).not.toHaveBeenCalledWith('/inbox');
  });

  it('pops back to the project instead of stacking a duplicate screen per saved task (#938)', async () => {
    // The project add-task flow pushes capture on top of the project screen, so
    // replacing capture with returnTo left one extra screen on the stack per
    // save: leaving the project then took one back tap per task added.
    routerMocks.canGoBack.mockReturnValue(true);
    routeParams.current = {
      initialValue: encodeURIComponent('Project task'),
      initialProps: encodeURIComponent(JSON.stringify({
        projectId: 'project-1',
        status: 'next',
      })),
      returnTo: encodeURIComponent('/projects-screen?projectId=project-1'),
    };
    storeState.projects = [{
      id: 'project-1',
      title: 'Launch',
      status: 'active',
    }];

    let tree!: ReturnType<typeof create>;

    act(() => {
      tree = create(<CaptureScreen />);
    });

    await act(async () => {
      await findTouchableByText(tree, 'Save').props.onPress();
    });

    expect(storeState.addTask).toHaveBeenCalledWith('Project task', {
      status: 'next',
      projectId: 'project-1',
    });
    expect(routerMocks.back).toHaveBeenCalledTimes(1);
    expect(routerMocks.replace).not.toHaveBeenCalled();
  });

  it('sanitizes capture return routes to app-internal paths', () => {
    expect(sanitizeCaptureReturnToParam(encodeURIComponent('/projects-screen?projectId=project-1')))
      .toBe('/projects-screen?projectId=project-1');
    expect(sanitizeCaptureReturnToParam(encodeURIComponent('//example.com/path'))).toBeNull();
    expect(sanitizeCaptureReturnToParam(encodeURIComponent('https://example.com/path'))).toBeNull();
    expect(sanitizeCaptureReturnToParam('')).toBeNull();
  });

  it('ignores unsupported URL-controlled initial props', async () => {
    routeParams.current = {
      initialValue: encodeURIComponent('Visible task'),
      initialProps: encodeURIComponent(JSON.stringify({
        description: 'Keep this',
        tags: ['phone'],
        status: 'archived',
        deletedAt: '2026-05-09T12:00:00.000Z',
        attachments: [{ id: 'attachment-1' }],
      })),
    };

    let tree!: ReturnType<typeof create>;

    act(() => {
      tree = create(<CaptureScreen />);
    });

    const saveButton = findTouchableByText(tree, 'Save');

    await act(async () => {
      await saveButton.props.onPress();
    });

    expect(storeState.addTask).toHaveBeenCalledWith('Visible task', {
      status: 'inbox',
      description: 'Keep this',
      tags: ['#phone'],
    });
  });

  it('resolves project names supplied by shortcut capture links', async () => {
    routeParams.current = {
      initialValue: encodeURIComponent('Call dentist'),
      project: encodeURIComponent('Health'),
    };
    storeState.addProject.mockResolvedValue({ id: 'project-health', title: 'Health' });

    let tree!: ReturnType<typeof create>;

    act(() => {
      tree = create(<CaptureScreen />);
    });

    const saveButton = findTouchableByText(tree, 'Save');

    await act(async () => {
      await saveButton.props.onPress();
    });

    expect(storeState.addProject).toHaveBeenCalledWith('Health', '#94a3b8', undefined);
    expect(storeState.addTask).toHaveBeenCalledWith('Call dentist', {
      status: 'inbox',
      projectId: 'project-health',
    });
  });

  it('creates parsed quick-add projects inside the parsed area', async () => {
    routeParams.current = {
      initialValue: encodeURIComponent('Plan campaign +Launch !Work'),
    };
    parseQuickAdd.mockReturnValue({
      title: 'Plan campaign',
      props: { areaId: 'area-work' },
      projectTitle: 'Launch',
      invalidDateCommands: [],
    });
    storeState.addProject.mockResolvedValue({ id: 'project-launch', title: 'Launch' });

    let tree!: ReturnType<typeof create>;

    act(() => {
      tree = create(<CaptureScreen />);
    });

    const saveButton = findTouchableByText(tree, 'Save');

    await act(async () => {
      await saveButton.props.onPress();
    });

    expect(storeState.addProject).toHaveBeenCalledWith('Launch', '#94a3b8', { areaId: 'area-work' });
    expect(storeState.addTask).toHaveBeenCalledWith('Plan campaign', {
      status: 'inbox',
      projectId: 'project-launch',
      areaId: undefined,
    });
  });

  it('opens the created task when save and edit is requested', async () => {
    routeParams.current = {
      initialValue: encodeURIComponent('Project task'),
      initialProps: encodeURIComponent(JSON.stringify({
        projectId: 'project-1',
        status: 'next',
      })),
    };
    storeState.projects = [{
      id: 'project-1',
      title: 'Launch',
      status: 'active',
    }];
    storeState.addTask.mockResolvedValueOnce({ success: true, id: 'task-new' });

    let tree!: ReturnType<typeof create>;

    act(() => {
      tree = create(<CaptureScreen />);
    });

    const saveAndEditButton = findTouchableByText(tree, 'Save & edit');

    await act(async () => {
      await saveAndEditButton.props.onPress();
    });

    expect(storeState.addTask).toHaveBeenCalledWith('Project task', {
      status: 'next',
      projectId: 'project-1',
    });
    // replace, not push: the capture route must leave the stack when it hands
    // off to the editor, or backing out reopens it pre-filled (#1029).
    expect(openTaskScreen).toHaveBeenCalledWith('task-new', 'project-1', 'task', { replace: true });
    expect(routerMocks.replace).not.toHaveBeenCalledWith('/inbox');
  });

  it('stashes the editor open and pops when save and edit came from the project screen', async () => {
    routeParams.current = {
      initialValue: encodeURIComponent('Project task'),
      initialProps: encodeURIComponent(JSON.stringify({
        projectId: 'project-1',
        status: 'next',
      })),
      returnTo: encodeURIComponent('/projects-screen?projectId=project-1'),
    };
    storeState.projects = [{
      id: 'project-1',
      title: 'Launch',
      status: 'active',
    }];
    storeState.addTask.mockResolvedValueOnce({ success: true, id: 'task-new' });
    routerMocks.canGoBack.mockReturnValue(true);

    let tree!: ReturnType<typeof create>;

    act(() => {
      tree = create(<CaptureScreen />);
    });

    const saveAndEditButton = findTouchableByText(tree, 'Save & edit');

    await act(async () => {
      await saveAndEditButton.props.onPress();
    });

    // The project screen is directly underneath: navigating to it would stack
    // a duplicate of it, so the editor request is stashed for its focus
    // effect and the capture closes exactly like a plain save (#1029).
    expect(stashPendingCaptureTaskOpen).toHaveBeenCalledWith({
      taskId: 'task-new',
      projectId: 'project-1',
      taskTab: 'task',
    });
    expect(openTaskScreen).not.toHaveBeenCalled();
    expect(routerMocks.back).toHaveBeenCalled();
  });

  describe('copilot suggestion chips (#1022)', () => {
    const findChip = (tree: ReturnType<typeof create>, label: string) => tree.root.findAll(
      (node) => node.props.accessibilityRole === 'button' && node.props.accessibilityLabel === label
    )[0];

    const mountWithSuggestion = async () => {
      vi.mocked(createAIProvider).mockReturnValue({
        predictMetadata: vi.fn().mockResolvedValue({ context: '@phone', timeEstimate: '15min', tags: ['#health'] }),
      } as never);

      let tree!: ReturnType<typeof create>;
      await act(async () => {
        tree = create(<CaptureScreen />);
      });
      // The debounced copilot request plus the promise it awaits.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(900);
      });
      return tree;
    };

    beforeEach(() => {
      vi.useFakeTimers();
      storeState.settings = { ai: { enabled: true, provider: 'openai' }, features: {} } as never;
    });

    afterEach(() => {
      vi.useRealTimers();
      storeState.settings = { ai: { enabled: false }, features: {} } as never;
    });

    it('applies only the tapped part to the captured task', async () => {
      const tree = await mountWithSuggestion();

      await act(async () => {
        findChip(tree, '@phone').props.onPress();
      });

      await act(async () => {
        await findTouchableByText(tree, 'Save').props.onPress();
      });

      expect(storeState.addTask).toHaveBeenCalledWith('Shared text', {
        status: 'inbox',
        contexts: ['@phone'],
      });
    });

    it('applies the remaining parts through apply all', async () => {
      const tree = await mountWithSuggestion();

      await act(async () => {
        findChip(tree, '@phone').props.onPress();
      });
      await act(async () => {
        findChip(tree, 'copilot.applyAll').props.onPress();
      });

      await act(async () => {
        await findTouchableByText(tree, 'Save').props.onPress();
      });

      expect(storeState.addTask).toHaveBeenCalledWith('Shared text', {
        status: 'inbox',
        contexts: ['@phone'],
        tags: ['#health'],
        timeEstimate: '15min',
      });
    });
  });
});
