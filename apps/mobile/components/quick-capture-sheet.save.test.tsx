import React from 'react';
import { Alert, AppState, Keyboard, Platform } from 'react-native';
import { act, create } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { QuickCaptureSheet } from './quick-capture-sheet';
import { QuickCaptureConfirmation } from './quick-capture-sheet/QuickCaptureConfirmation';

const selectedAreaIdForNewTasksMock = vi.hoisted(() => ({ current: undefined as string | null | undefined }));
const pendingInitialRead = vi.hoisted(() => vi.fn<() => Promise<void> | undefined>());
const audioHookMock = vi.hoisted(() => ({ params: null as Record<string, any> | null }));

const {
  addTask,
  addTasks,
  addProject,
  updateSettings,
  showToast,
  openTaskScreen,
  getUsedTaskTokens,
  getDerivedState,
  getFocusedCount,
  parseQuickAdd,
  splitQuickAddBulkLines,
  selectStore,
  documentPickerGetDocumentAsync,
  fileSystemReadAsStringAsync,
  createMobileRecoverySnapshot,
} = vi.hoisted(() => {
  const addTask = vi.fn();
  const addTasks = vi.fn();
  const addProject = vi.fn();
  const updateSettings = vi.fn();
  const showToast = vi.fn();
  const openTaskScreen = vi.fn();
  const getUsedTaskTokens = vi.fn<() => string[]>(() => []);
  const getDerivedState = vi.fn(() => ({ focusedCount: 0 }));
  const getFocusedCount = vi.fn(() => 0);
  const parseQuickAdd = vi.fn<(input: string) => any>((input: string) => ({
    title: input,
    props: {},
    invalidDateCommands: [],
  }));
  const splitQuickAddBulkLines = vi.fn((input: string) => input
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean));
  const documentPickerGetDocumentAsync = vi.fn();
  const fileSystemReadAsStringAsync = vi.fn();
  const createMobileRecoverySnapshot = vi.fn();
  const storeState = {
    addTask,
    addTasks,
    addProject,
    updateSettings,
    areas: [],
    projects: [],
    settings: {},
    tasks: [],
    getDerivedState,
    getFocusedCount,
  };
  const selectStore = ((selector?: (state: typeof storeState) => unknown) => (
    selector ? selector(storeState) : storeState
  )) as any;
  selectStore.getState = () => storeState;
  return {
    addTask,
    addTasks,
    addProject,
    updateSettings,
    showToast,
    openTaskScreen,
    getUsedTaskTokens,
    getDerivedState,
    getFocusedCount,
    parseQuickAdd,
    splitQuickAddBulkLines,
    selectStore,
    documentPickerGetDocumentAsync,
    fileSystemReadAsStringAsync,
    createMobileRecoverySnapshot,
  };
});

vi.mock('@mindwtr/core', async () => {
  // The shared capture transaction is real; only its store actions are substituted.
  const actual = await vi.importActual<typeof import('@mindwtr/core')>('@mindwtr/core');
  const sessionActual = await vi.importActual<typeof import('../../../packages/core/src/capture-session')>(
    '../../../packages/core/src/capture-session'
  );
  return {
  CaptureSessionCoordinator: sessionActual.CaptureSessionCoordinator,
  AREA_FILTER_ALL: actual.AREA_FILTER_ALL,
  AREA_FILTER_NONE: actual.AREA_FILTER_NONE,
  areaFilterSelectionToValue: actual.areaFilterSelectionToValue,
  resolveAreaFilterSelection: actual.resolveAreaFilterSelection,
  getPendingInitialStoreLoad: pendingInitialRead,
  executeCaptureTransaction: actual.executeCaptureTransaction,
  filterCaptureAreas: actual.filterCaptureAreas,
  filterCaptureProjects: actual.filterCaptureProjects,
  hasExactCaptureProjectMatch: actual.hasExactCaptureProjectMatch,
  hasExactCaptureAreaMatch: actual.hasExactCaptureAreaMatch,
  prepareCaptureTask: actual.prepareCaptureTask,
  buildQuickAddParseOptions: actual.buildQuickAddParseOptions,
  buildQuickAddPreviewEntries: actual.buildQuickAddPreviewEntries,
  DEFAULT_PROJECT_COLOR: actual.DEFAULT_PROJECT_COLOR,
  getDefaultTaskAreaMode: (settings: any) => {
    const mode = settings?.gtd?.defaultAreaMode;
    if (mode === 'none' || mode === 'fixed' || mode === 'active') return mode;
    return settings?.gtd?.defaultAreaId ? 'fixed' : 'none';
  },
  getQuickAddProjectInitialProps: (props: any, fallbackAreaId?: string | null) => {
    const areaId = props?.areaId || fallbackAreaId || undefined;
    return areaId ? { areaId } : undefined;
  },
  getUsedTaskTokens,
  formatFocusTaskLimitText: (template: string, limit: number) => template.replace('{{count}}', String(limit)),
  canStarNewCapture: ({ focusedCount, focusTaskLimit }: { focusedCount: number; focusTaskLimit: number }) => focusedCount < focusTaskLimit,
  hasTimeComponent: (value?: string | null) => Boolean(value && /[T\s]\d{2}:\d{2}/.test(value)),
  isNaturalLanguageDatesEnabled: (settings?: { gtd?: { naturalLanguageDates?: boolean } } | null) =>
    settings?.gtd?.naturalLanguageDates !== false,
  isSandboxMode: () => false,
  isSelectableProjectForTaskAssignment: (project: any) => (
    !project.deletedAt && project.status !== 'archived' && project.status !== 'completed'
  ),
  parseQuickAdd,
  normalizeClockTimeInput: (value?: string | null) => String(value ?? '').trim(),
  normalizeFocusTaskLimit: (value: unknown) => (typeof value === 'number' ? value : 3),
  resolveDefaultNewTaskAreaId: (settings: any, areas: any[]) => {
    const mode = settings?.gtd?.defaultAreaMode ?? (settings?.gtd?.defaultAreaId ? 'fixed' : 'none');
    if (mode !== 'fixed') return undefined;
    const areaId = settings?.gtd?.defaultAreaId;
    return typeof areaId === 'string' && areas.some((area) => area.id === areaId && !area.deletedAt)
      ? areaId
      : undefined;
  },
  resolveFeatureFlags: actual.resolveFeatureFlags,
  splitQuickAddBulkLines,
  safeFormatDate: (value: Date | string, formatStr: string) => {
    const date = value instanceof Date ? value : new Date(value);
    if (formatStr === 'p') {
      return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
    }
    if (formatStr !== 'yyyy-MM-dd') return '';
    return [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, '0'),
      String(date.getDate()).padStart(2, '0'),
    ].join('-');
  },
  safeParseDate: actual.safeParseDate,
  shallow: (left: unknown, right: unknown) => left === right,
  tFallback: (t: (key: string) => string, key: string, fallback: string) => {
    const value = t(key);
    return value && value !== key ? value : fallback;
  },
  useTaskStore: selectStore,
};
});

const mockThemeTokens = vi.hoisted(() => ({
  value: { isMaterial: false, roles: null, shape: { large: 16 } } as {
    isMaterial: boolean;
    roles: Record<string, string> | null;
    shape: { large: number };
  },
}));

vi.mock('expo-document-picker', () => ({
  getDocumentAsync: documentPickerGetDocumentAsync,
}));

vi.mock('expo-file-system', () => ({
  readAsStringAsync: fileSystemReadAsStringAsync,
}));

vi.mock('../lib/recovery-snapshot', () => ({
  createMobileRecoverySnapshot,
}));

vi.mock('react-native', async () => {
  const actual = await vi.importActual<typeof import('react-native')>('react-native');
  return {
    ...actual,
    useWindowDimensions: () => ({
      fontScale: 1,
      height: 800,
      scale: 1,
      width: 400,
    }),
  };
});

vi.mock('../contexts/language-context', () => ({
  useLanguage: () => ({
    t: (key: string) => ({
      'common.notice': 'Notice',
      'agenda.addToFocus': "Add to today's focus",
      'agenda.maxFocusItems': 'Max {{count}} focus items',
      'agenda.removeFromFocus': 'Remove from focus',
      'quickAdd.invalidDateCommand': 'Invalid date',
      'taskEdit.contextsLabel': 'Contexts',
      'taskEdit.dueDateLabel': 'Due Date',
      'taskEdit.noAreaOption': 'No Area',
      'taskEdit.priorityLabel': 'Priority',
      'taskEdit.projectLabel': 'Project',
    }[key] ?? key),
  }),
}));

vi.mock('@/contexts/toast-context', () => ({
  ToastViewport: () => null,
  useToast: () => ({ showToast }),
}));

vi.mock('@/hooks/use-mobile-area-filter', () => ({
  useMobileAreaFilter: () => ({ selectedAreaIdForNewTasks: selectedAreaIdForNewTasksMock.current }),
}));

vi.mock('@/hooks/use-theme-colors', () => ({
  useThemeColors: () => ({
    bg: '#0f172a',
    border: '#334155',
    cardBg: '#111827',
    filterBg: '#1f2937',
    inputBg: '#0f172a',
    onTint: '#ffffff',
    secondaryText: '#94a3b8',
    text: '#f8fafc',
    tint: '#3b82f6',
  }),
}));

vi.mock('@/hooks/use-theme-tokens', () => ({
  useThemeTokens: () => mockThemeTokens.value,
}));

vi.mock('@/lib/task-meta-navigation', () => ({
  openTaskScreen,
}));

vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

vi.mock('./use-quick-capture-audio', () => ({
  useQuickCaptureAudio: (params: Record<string, any>) => {
    audioHookMock.params = params;
    return {
    recording: false,
    recordingBusy: false,
    recordingReady: false,
    startRecording: vi.fn(),
    stopRecording: vi.fn(),
    };
  },
}));

vi.mock('./quick-capture-sheet/QuickCaptureSheetBody', () => ({
  QuickCaptureSheetBody: (props: Record<string, unknown>) => React.createElement('QuickCaptureSheetBody', props),
}));

vi.mock('./quick-capture-sheet/QuickCaptureSheetPickers', () => ({
  QuickCaptureSheetPickers: (props: Record<string, unknown>) => React.createElement('QuickCaptureSheetPickers', props),
}));

const withPlatform = async (os: typeof Platform.OS, run: () => Promise<void>) => {
  const originalPlatformOs = Platform.OS;
  Object.defineProperty(Platform, 'OS', {
    configurable: true,
    value: os,
  });
  try {
    await run();
  } finally {
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: originalPlatformOs,
    });
  }
};

describe('QuickCaptureSheet save handling', () => {
  it('does not subtract Activity keyboard frames from pickers in a native-resizing Android dialog', async () => {
    const listeners = new Map<string, ((event: unknown) => void)[]>();
    vi.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, listener: (event: unknown) => void) => {
      listeners.set(name, [...(listeners.get(name) ?? []), listener]);
      return { remove: vi.fn() };
    }) as unknown as typeof Keyboard.addListener);
    await withPlatform('android', async () => {
      let tree!: ReturnType<typeof create>;
      await act(async () => { tree = create(<QuickCaptureSheet visible openRequestId={1} initialValue="Capture" onClose={vi.fn()} />); });
      expect(tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetPickers')).toHaveLength(0);
      const body = tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
      act(() => { body.props.onOpenProjectPicker(); });
      act(() => {
        listeners.get('keyboardDidShow')?.forEach((listener) => listener({ endCoordinates: { screenY: 520, height: 320 } }));
      });
      const overlay = tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetPickers' && node.props.pickerLayer === 'overlay')[0];
      expect(overlay.props.overlayKeyboardInset).toBe(0);
      expect(body.props.androidKeyboardInset ?? 0).toBe(0);
      act(() => tree.unmount());
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  beforeEach(() => {
    AppState.currentState = 'active';
    addTask.mockReset();
    addTasks.mockReset();
    addProject.mockReset();
    updateSettings.mockReset();
    showToast.mockReset();
    selectStore.getState().areas = [];
    selectStore.getState().projects = [];
    selectStore.getState().tasks = [];
    selectStore.getState().people = [];
    selectStore.getState().settings = {};
    selectedAreaIdForNewTasksMock.current = undefined;
    pendingInitialRead.mockReset();
    audioHookMock.params = null;
    getDerivedState.mockClear();
    getDerivedState.mockReturnValue({ focusedCount: 0 });
    getFocusedCount.mockClear();
    getFocusedCount.mockReturnValue(0);
    getUsedTaskTokens.mockClear();
    getUsedTaskTokens.mockReturnValue([]);
    documentPickerGetDocumentAsync.mockReset();
    fileSystemReadAsStringAsync.mockReset();
    createMobileRecoverySnapshot.mockReset();
    createMobileRecoverySnapshot.mockResolvedValue('data.snapshot.json');
    parseQuickAdd.mockReset();
    parseQuickAdd.mockImplementation((input: string) => ({
      title: input,
      props: {},
      invalidDateCommands: [],
    }));
    mockThemeTokens.value = { isMaterial: false, roles: null, shape: { large: 16 } };
  });

  it.each(['automatic', 'manual', 'none'])('saves the %s folder when hydration changes the default for a typed draft', async (choice) => {
    addTask.mockResolvedValue({ success: true, id: 'saved' });
    let finishRead!: () => void;
    pendingInitialRead.mockReturnValue(new Promise<void>((resolve) => { finishRead = resolve; }));
    selectStore.getState().settings = { gtd: { defaultAreaMode: 'active' } };
    const onClose = vi.fn();
    let tree!: ReturnType<typeof create>;
    const sheet = () => <QuickCaptureSheet visible openRequestId={1} onClose={onClose} />;
    await act(async () => { tree = create(sheet()); });
    const body = () => tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
    act(() => { body().props.onValueChange('Still typing'); });
    if (choice === 'none') act(() => { body().props.onResetArea(); });
    if (choice === 'manual') {
      act(() => { body().props.onOpenAreaPicker(); });
      const pickers = tree.root.findAll((node) => typeof node.props.onSelectArea === 'function')[0];
      act(() => { pickers.props.onSelectArea('manual'); });
    }
    selectedAreaIdForNewTasksMock.current = 'area-from-sql';
    selectStore.getState().people = [{ id: 'person', name: 'From SQLite' }];
    pendingInitialRead.mockReturnValue(undefined);
    await act(async () => { finishRead(); tree.update(sheet()); });
    expect(body().props.value).toBe('Still typing');
    expect(parseQuickAdd).toHaveBeenLastCalledWith('Still typing', expect.anything(), expect.any(Date), expect.anything(),
      expect.objectContaining({ knownPeople: ['From SQLite'] }));
    await act(async () => { body().props.handleSave(); });
    const props = addTask.mock.calls[0]?.[1];
    expect(props).toBeDefined();
    expect(props.areaId).toBe(choice === 'automatic' ? 'area-from-sql' : choice === 'manual' ? 'manual' : undefined);
    act(() => tree.unmount());
  });

  it.each(['active', 'fixed'])('resolves the %s folder for a save already waiting on SQLite', async (mode) => {
    addTask.mockResolvedValue({ success: true, id: 'saved' });
    let finishRead!: () => void;
    pendingInitialRead.mockReturnValue(new Promise<void>((done) => { finishRead = done; }));
    let tree!: ReturnType<typeof create>;
    await act(async () => { tree = create(<QuickCaptureSheet visible openRequestId={1} onClose={vi.fn()} />); });
    const body = () => tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
    act(() => body().props.onValueChange('Save while loading'));
    act(() => { body().props.handleSave(); });
    expect(addTask).not.toHaveBeenCalled();
    selectStore.getState().areas = [{ id: 'folder', name: 'Folder', order: 1 }];
    selectStore.getState().settings = { gtd: { defaultAreaMode: mode, defaultAreaId: 'folder' }, filters: { areaId: 'folder' } };
    pendingInitialRead.mockReturnValue(undefined);
    await act(async () => { finishRead(); });
    expect(addTask.mock.calls[0]?.[1]).toMatchObject({ areaId: 'folder' });
    act(() => tree.unmount());
  });

  it('uses primaryContainer for the save button under Material, below the high-emphasis capture FAB', async () => {
    mockThemeTokens.value = {
      isMaterial: true,
      roles: { primaryContainer: '#00458B', onPrimaryContainer: '#D7E2FF' },
      shape: { large: 16 },
    };

    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(
        <QuickCaptureSheet visible openRequestId={1} initialValue="" onClose={vi.fn()} />
      );
      await Promise.resolve();
    });

    const body = tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
    if (!body) throw new Error('QuickCaptureSheetBody not found');
    expect(body.props.saveButtonBackgroundColor).toBe('#00458B');
    expect(body.props.saveButtonTextColor).toBe('#D7E2FF');
  });

  it('keeps the save button on the primary tint under non-Material themes', async () => {
    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(
        <QuickCaptureSheet visible openRequestId={1} initialValue="" onClose={vi.fn()} />
      );
      await Promise.resolve();
    });

    const body = tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
    if (!body) throw new Error('QuickCaptureSheetBody not found');
    expect(body.props.saveButtonBackgroundColor).toBe('#3b82f6');
    expect(body.props.saveButtonTextColor).toBe('#ffffff');
  });

  it.each(['android', 'ios'] as const)('preserves initial focus timing on %s', async (platform) => {
    vi.useFakeTimers();
    await withPlatform(platform, async () => {
      let tree!: ReturnType<typeof create>;
      await act(async () => { tree = create(<QuickCaptureSheet visible openRequestId={1} onClose={vi.fn()} />); });
      const body = tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
      const focus = vi.fn();
      body.props.inputRef.current = { focus, blur: vi.fn() };
      act(() => { vi.advanceTimersByTime(119); });
      expect(focus).not.toHaveBeenCalled();
      act(() => { vi.advanceTimersByTime(1); });
      expect(focus).toHaveBeenCalledOnce();
      act(() => { vi.advanceTimersByTime(500); });
      expect(focus).toHaveBeenCalledOnce();
      act(() => { tree.unmount(); });
    });
  });

  it.each(['close', 'more', 'audio', 'hidden', 'unmount'] as const)(
    'cancels pending Android initial focus after %s', async (reason) => {
      vi.useFakeTimers();
      await withPlatform('android', async () => {
        let tree!: ReturnType<typeof create>;
        const onClose = vi.fn();
        await act(async () => { tree = create(<QuickCaptureSheet visible openRequestId={1} onClose={onClose} />); });
        const body = tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
        const focus = vi.fn();
        body.props.inputRef.current = { focus, blur: vi.fn() };
        act(() => { vi.advanceTimersByTime(119); });
        await act(async () => {
          if (reason === 'close') body.props.handleClose();
          if (reason === 'more') body.props.onToggleOptions();
          if (reason === 'audio') tree.update(<QuickCaptureSheet visible openRequestId={2} autoRecord onClose={onClose} />);
          if (reason === 'hidden') tree.update(<QuickCaptureSheet visible={false} openRequestId={1} onClose={onClose} />);
          if (reason === 'unmount') tree.unmount();
        });
        act(() => { vi.advanceTimersByTime(500); });
        expect(focus).not.toHaveBeenCalled();
        if (reason !== 'unmount') act(() => { tree.unmount(); });
      });
    },
  );

  it('opens organize options collapsed for global capture', async () => {
    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(
        <QuickCaptureSheet
          visible
          openRequestId={1}
          initialValue=""
          onClose={vi.fn()}
        />
      );
      await Promise.resolve();
    });

    const body = tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
    if (!body) throw new Error('QuickCaptureSheetBody not found');
    expect(body.props.optionsExpanded).toBe(false);
    expect(getUsedTaskTokens).not.toHaveBeenCalled();
  });

  it.each([true, false])('discloses and collapses More without changing keyboard visibility (%s)', async (keyboardVisible) => {
    vi.useFakeTimers();
    vi.spyOn(Keyboard, 'isVisible').mockReturnValue(keyboardVisible);
    const dismiss = vi.spyOn(Keyboard, 'dismiss');
    const addListener = vi.spyOn(Keyboard, 'addListener');
    await withPlatform('android', async () => {
      let tree!: ReturnType<typeof create>;
      await act(async () => { tree = create(<QuickCaptureSheet visible openRequestId={1} onClose={vi.fn()} />); });
      const body = () => tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
      const blur = vi.fn(); body().props.inputRef.current = { blur, focus: vi.fn() };
      addListener.mockClear();
      act(() => { body().props.onToggleOptions(); });
      expect(body().props.optionsExpanded).toBe(true);
      expect(body().props.keyboardAvoidingEnabled).toBe(true);
      expect(dismiss).not.toHaveBeenCalled(); expect(blur).not.toHaveBeenCalled();
      expect(addListener).not.toHaveBeenCalled();
      act(() => { vi.advanceTimersByTime(1000); body().props.onToggleOptions(); });
      expect(body().props.optionsExpanded).toBe(false);
      expect(body().props.keyboardAvoidingEnabled).toBe(true);
      act(() => tree.unmount());
    });
  });

  it('loads context autocomplete only after the context picker opens', async () => {
    vi.useFakeTimers();
    getUsedTaskTokens.mockReturnValue(['@computer']);

    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(
        <QuickCaptureSheet
          visible
          openRequestId={1}
          initialValue=""
          onClose={vi.fn()}
        />
      );
      await Promise.resolve();
    });

    expect(getUsedTaskTokens).not.toHaveBeenCalled();

    const body = tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
    if (!body) throw new Error('QuickCaptureSheetBody not found');
    await act(async () => {
      body.props.onOpenContextPicker();
      await Promise.resolve();
    });

    expect(getUsedTaskTokens).not.toHaveBeenCalled();

    await act(async () => {
      vi.runOnlyPendingTimers();
      await Promise.resolve();
    });

    expect(getUsedTaskTokens).toHaveBeenCalledTimes(1);
    const pickers = tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetPickers')[0];
    if (!pickers) throw new Error('QuickCaptureSheetPickers not found');
    expect(pickers.props.filteredContexts).toEqual(['@computer']);
    expect(pickers.props.contextOptionsLoading).toBe(false);
  });

  it('previews the draft with the exact parse configuration its save runs', async () => {
    addTask.mockResolvedValue({ success: true, id: 'task-1' });
    parseQuickAdd.mockImplementation((input: string) => ({
      title: input,
      props: { contexts: ['@errands'] },
      invalidDateCommands: [],
    }));

    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(
        <QuickCaptureSheet visible openRequestId={1} initialValue="" onClose={vi.fn()} />
      );
      await Promise.resolve();
    });

    const getBody = () => {
      const body = tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
      if (!body) throw new Error('QuickCaptureSheetBody not found');
      return body;
    };

    await act(async () => {
      getBody().props.onValueChange('call mom @errands');
      await Promise.resolve();
    });

    // The strip is fed by the draft, live.
    expect(getBody().props.preview).toBeTruthy();
    expect(getBody().props.preview.props.entries).toEqual([
      expect.objectContaining({ kind: 'context', value: '@errands' }),
    ]);

    const parseCalls = parseQuickAdd.mock.calls as unknown as unknown[][];
    const previewCalls = parseCalls.length;
    const previewCall = parseCalls[previewCalls - 1];
    expect(previewCall[0]).toBe('call mom @errands');

    await act(async () => {
      getBody().props.handleSave();
      await Promise.resolve();
    });

    const saveCall = parseCalls[previewCalls];
    expect(saveCall).toBeDefined();
    expect(saveCall[0]).toBe(previewCall[0]);
    // Same options object, not a look-alike rebuilt at save time.
    expect(saveCall[4]).toBe(previewCall[4]);
    expect(addTask).toHaveBeenCalled();
  });

  it('knows a multi-word context created earlier in the same capture burst', async () => {
    // Real parsing: the point is which tokens the SECOND capture recognizes,
    // which depends on the known-token bag being rebuilt between captures.
    const core = await vi.importActual<typeof import('@mindwtr/core')>('@mindwtr/core');
    parseQuickAdd.mockImplementation(core.parseQuickAdd as never);
    addTask.mockImplementation(async (title: string, props: Record<string, unknown>) => {
      selectStore.getState().tasks.push({ id: `task-${title}`, title, ...props } as never);
      return { success: true, id: `task-${title}` };
    });

    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(
        <QuickCaptureSheet visible openRequestId={1} initialValue="" onClose={vi.fn()} />
      );
      await Promise.resolve();
    });

    const getBody = () => {
      const body = tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
      if (!body) throw new Error('QuickCaptureSheetBody not found');
      return body;
    };

    await act(async () => {
      getBody().props.onToggleAddAnother(true);
      await Promise.resolve();
    });

    await act(async () => {
      getBody().props.onValueChange('plan review @"deep work"');
      await Promise.resolve();
    });
    await act(async () => {
      getBody().props.handleSave();
      await Promise.resolve();
    });
    expect(addTask).toHaveBeenLastCalledWith('plan review', expect.objectContaining({
      contexts: ['@deep work'],
    }));

    // Second capture of the burst: the sheet never closed, so only a refreshed
    // bag can tokenize the unquoted form.
    await act(async () => {
      getBody().props.onValueChange('write notes @deep work');
      await Promise.resolve();
    });
    await act(async () => {
      getBody().props.handleSave();
      await Promise.resolve();
    });

    expect(addTask).toHaveBeenLastCalledWith('write notes', expect.objectContaining({
      contexts: ['@deep work'],
    }));
  });

  it('keeps the strip away when the draft is a plain title', async () => {
    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(
        <QuickCaptureSheet visible openRequestId={1} initialValue="call mom" onClose={vi.fn()} />
      );
      await Promise.resolve();
    });

    const body = tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
    if (!body) throw new Error('QuickCaptureSheetBody not found');
    expect(body.props.preview).toBeNull();
  });

  it('ignores duplicate save presses while the first save is in flight', async () => {
    let resolveAddTask: ((value: unknown) => void) | null = null;
    addTask.mockImplementation(() => new Promise((resolve) => {
      resolveAddTask = resolve;
    }));

    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(
        <QuickCaptureSheet
          visible
          openRequestId={1}
          initialValue="Double tap task"
          onClose={vi.fn()}
        />
      );
      await Promise.resolve();
    });

    const body = tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
    if (!body) throw new Error('QuickCaptureSheetBody not found');
    await act(async () => {
      body.props.handleSave();
      body.props.handleSave();
      await Promise.resolve();
    });

    expect(addTask).toHaveBeenCalledTimes(1);
    expect(addTask).toHaveBeenCalledWith('Double tap task', expect.objectContaining({ status: 'inbox' }));
    expect(tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0]?.props.saving).toBe(true);

    await act(async () => {
      resolveAddTask?.({ success: true, id: 'task-1' });
      await Promise.resolve();
    });
  });

  it('does not let a stale save close or clear a reopened capture session', async () => {
    let resolveAddTask: ((value: unknown) => void) | null = null;
    addTask.mockImplementation(() => new Promise((resolve) => {
      resolveAddTask = resolve;
    }));
    const onClose = vi.fn();

    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(
        <QuickCaptureSheet
          visible
          openRequestId={1}
          initialValue="First capture"
          onClose={onClose}
        />
      );
      await Promise.resolve();
    });

    const firstBody = tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
    if (!firstBody) throw new Error('QuickCaptureSheetBody not found');
    await act(async () => {
      firstBody.props.handleSave();
      await Promise.resolve();
    });

    await act(async () => {
      tree.update(
        <QuickCaptureSheet
          visible={false}
          openRequestId={1}
          initialValue="First capture"
          onClose={onClose}
        />
      );
      tree.update(
        <QuickCaptureSheet
          visible
          openRequestId={2}
          initialValue="Second capture"
          onClose={onClose}
        />
      );
      await Promise.resolve();
    });

    await act(async () => {
      resolveAddTask?.({ success: true, id: 'task-1' });
      await Promise.resolve();
    });

    const reopenedBody = tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
    if (!reopenedBody) throw new Error('QuickCaptureSheetBody not found');
    expect(onClose).not.toHaveBeenCalled();
    expect(reopenedBody.props.value).toBe('Second capture');
    expect(reopenedBody.props.saving).toBe(false);
  });

  it('blocks dismissal while audio owns the session and preserves reopened capture B', async () => {
    const onClose = vi.fn();
    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(
        <QuickCaptureSheet
          visible
          openRequestId={1}
          initialValue="First capture"
          onClose={onClose}
        />
      );
      await Promise.resolve();
    });

    const audioA = audioHookMock.params;
    if (!audioA) throw new Error('audio hook params unavailable');
    const firstSession = audioA.getActiveSubmissionSession();
    expect(firstSession).not.toBeNull();
    expect(audioA.submissionCoordinator.tryBeginSubmission(firstSession)).toBe(true);
    await act(async () => {
      audioA.onSubmissionBusyChange(true);
      await Promise.resolve();
    });
    const busyBody = tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
    if (!busyBody) throw new Error('QuickCaptureSheetBody not found');
    expect(busyBody.props.saving).toBe(true);
    await act(async () => {
      busyBody.props.handleClose();
      await Promise.resolve();
    });
    expect(onClose).not.toHaveBeenCalled();

    await act(async () => {
      tree.update(
        <QuickCaptureSheet
          visible={false}
          openRequestId={1}
          initialValue="First capture"
          onClose={onClose}
        />
      );
      tree.update(
        <QuickCaptureSheet
          visible
          openRequestId={2}
          initialValue="Second capture"
          onClose={onClose}
        />
      );
      await Promise.resolve();
    });

    const audioB = audioHookMock.params;
    if (!audioB) throw new Error('reopened audio hook params unavailable');
    const reopenedSession = audioB.getActiveSubmissionSession();
    expect(reopenedSession).not.toBe(firstSession);
    expect(audioB.submissionCoordinator.finishSubmission(firstSession)).toBe(false);
    expect(audioB.submissionCoordinator.isCurrent(reopenedSession)).toBe(true);
    const reopenedBody = tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
    expect(reopenedBody?.props.value).toBe('Second capture');
    expect(reopenedBody?.props.saving).toBe(false);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("stars a task for Today's Focus from the capture sheet", async () => {
    addTask.mockResolvedValue({ success: true, id: 'task-1' });

    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(
        <QuickCaptureSheet
          visible
          openRequestId={1}
          initialValue="File Q3 estimated tax payment"
          onClose={vi.fn()}
        />
      );
      await Promise.resolve();
    });

    const body = tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
    if (!body) throw new Error('QuickCaptureSheetBody not found');

    expect(body.props.focusNewTask).toBe(false);

    await act(async () => {
      body.props.onToggleFocusNewTask();
      await Promise.resolve();
    });

    const updatedBody = tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
    if (!updatedBody) throw new Error('QuickCaptureSheetBody not found after toggle');
    expect(updatedBody.props.focusNewTask).toBe(true);

    await act(async () => {
      updatedBody.props.handleSave();
      await Promise.resolve();
    });

    expect(addTask).toHaveBeenCalledWith('File Q3 estimated tax payment', expect.objectContaining({
      status: 'inbox',
      isFocusedToday: true,
    }));
  });

  // The confirm is rendered inside the capture sheet's own modal. It used to go
  // through Alert.alert, which on iOS stacked a second native presentation on
  // the sheet and never became visible — a .txt import looked like it silently
  // did nothing (#940). These tests pin the in-sheet confirm and that no Alert
  // is raised from the sheet at all.
  const findBulkConfirm = (tree: ReturnType<typeof create>) => (
    tree.root.findAllByType(QuickCaptureConfirmation)[0]
  );

  it('confirms multiline capture before creating one task per line', async () => {
    const alertSpy = vi.spyOn(Alert, 'alert').mockImplementation(vi.fn());
    addTask.mockResolvedValue({ success: true, id: 'task-1' });
    parseQuickAdd.mockImplementation((input: string) => ({
      title: input.replace(/\s+\/next$/u, ''),
      props: input.endsWith('/next') ? { status: 'next' } : {},
      invalidDateCommands: [],
    }));

    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(
        <QuickCaptureSheet
          visible
          openRequestId={1}
          initialValue={'Email Bob\n\nCall Alice /next'}
          onClose={vi.fn()}
        />
      );
      await Promise.resolve();
    });

    const body = tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
    if (!body) throw new Error('QuickCaptureSheetBody not found');

    await act(async () => {
      body.props.handleSave();
      await Promise.resolve();
    });

    expect(addTask).not.toHaveBeenCalled();
    expect(alertSpy).not.toHaveBeenCalled();

    const confirm = findBulkConfirm(tree);
    if (!confirm) throw new Error('Bulk confirm not rendered in the sheet');
    expect(confirm.props.title).toBe('Create 2 tasks?');
    expect(confirm.props.message).toContain('Email Bob');

    await act(async () => {
      confirm.props.onConfirm();
      await Promise.resolve();
    });

    expect(addTask).not.toHaveBeenCalled();
    expect(addTasks).toHaveBeenCalledTimes(1);
    expect(createMobileRecoverySnapshot).toHaveBeenCalledOnce();
    expect(createMobileRecoverySnapshot.mock.invocationCallOrder[0])
      .toBeLessThan(addTasks.mock.invocationCallOrder[0]);
    expect(addTasks).toHaveBeenCalledWith([
      { title: 'Email Bob', initialProps: expect.objectContaining({ status: 'inbox' }) },
      { title: 'Call Alice', initialProps: expect.objectContaining({ status: 'next' }) },
    ]);
  });

  it.each(['return', 'throw'])('reports a failed bulk write (%s) without discarding the draft', async (kind) => {
    if (kind === 'throw') addTasks.mockRejectedValueOnce(new Error('write failed'));
    else addTasks.mockResolvedValueOnce({ success: false });
    const onClose = vi.fn();
    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(<QuickCaptureSheet visible openRequestId={1} initialValue={'one\ntwo'} onClose={onClose} />);
    });
    const body = () => tree.root.find(node => String(node.type) === 'QuickCaptureSheetBody');
    act(() => body().props.handleSave());
    await act(async () => { findBulkConfirm(tree).props.onConfirm(); });
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ message: 'Could not create all tasks.', tone: 'warning' }));
    expect(onClose).not.toHaveBeenCalled();
    expect(body().props.saving).toBe(false);
    expect(body().props.value).toBe('one\ntwo');
    act(() => tree.unmount());
  });

  it('dismisses bulk confirmation on modal request close without closing the sheet', async () => {
    const onClose = vi.fn();
    const draft = 'Email Bob\n\nCall Alice /next';

    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(
        <QuickCaptureSheet
          visible
          openRequestId={1}
          initialValue={draft}
          onClose={onClose}
        />
      );
      await Promise.resolve();
    });

    const body = tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
    if (!body) throw new Error('QuickCaptureSheetBody not found');

    await act(async () => {
      body.props.handleSave();
      await Promise.resolve();
    });

    const pendingBody = tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
    if (!pendingBody) throw new Error('QuickCaptureSheetBody not found');
    expect(findBulkConfirm(tree)).toBeTruthy();
    expect(pendingBody.props.contentAccessibilityHidden).toBe(true);

    await act(async () => {
      pendingBody.props.handleRequestClose();
      await Promise.resolve();
    });

    const restoredBody = tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
    if (!restoredBody) throw new Error('QuickCaptureSheetBody not found');
    expect(findBulkConfirm(tree)).toBeUndefined();
    expect(restoredBody.props.contentAccessibilityHidden).toBe(false);
    expect(restoredBody.props.value).toBe(draft);
    expect(onClose).not.toHaveBeenCalled();
    expect(addTasks).not.toHaveBeenCalled();
    expect(addTask).not.toHaveBeenCalled();
  });

  it('imports a text file through the in-sheet bulk confirmation', async () => {
    const alertSpy = vi.spyOn(Alert, 'alert').mockImplementation(vi.fn());
    addTask.mockResolvedValue({ success: true, id: 'task-1' });
    documentPickerGetDocumentAsync.mockResolvedValue({
      canceled: false,
      assets: [{ name: 'tasks.txt', uri: 'file://tasks.txt', mimeType: 'text/plain' }],
    });
    fileSystemReadAsStringAsync.mockResolvedValue('First imported task\nSecond imported task\n');

    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(
        <QuickCaptureSheet
          visible
          openRequestId={1}
          initialValue=""
          onClose={vi.fn()}
        />
      );
      await Promise.resolve();
    });

    const body = tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
    if (!body) throw new Error('QuickCaptureSheetBody not found');

    await act(async () => {
      await body.props.handleImportTextFile();
      await Promise.resolve();
    });

    expect(documentPickerGetDocumentAsync).toHaveBeenCalledWith(expect.objectContaining({
      multiple: false,
      type: 'text/plain',
    }));
    expect(fileSystemReadAsStringAsync).toHaveBeenCalledWith('file://tasks.txt');
    expect(alertSpy).not.toHaveBeenCalled();

    const confirm = findBulkConfirm(tree);
    if (!confirm) throw new Error('Bulk confirm not rendered in the sheet');
    expect(confirm.props.title).toBe('Create 2 tasks?');
    expect(confirm.props.message).toContain('First imported task');

    await act(async () => {
      confirm.props.onConfirm();
      await Promise.resolve();
    });

    expect(addTask).not.toHaveBeenCalled();
    expect(addTasks).toHaveBeenCalledTimes(1);
    expect(addTasks).toHaveBeenCalledWith([
      { title: 'First imported task', initialProps: expect.objectContaining({ status: 'inbox' }) },
      { title: 'Second imported task', initialProps: expect.objectContaining({ status: 'inbox' }) },
    ]);
  });

  it('never raises a native Alert for an iOS import confirmation', async () => {
    const alertSpy = vi.spyOn(Alert, 'alert').mockImplementation(vi.fn());
    documentPickerGetDocumentAsync.mockResolvedValue({
      canceled: false,
      assets: [{ name: 'tasks.txt', uri: 'file://tasks.txt', mimeType: 'text/plain' }],
    });
    fileSystemReadAsStringAsync.mockResolvedValue('First imported task\nSecond imported task\n');

    await withPlatform('ios', async () => {
      let tree!: ReturnType<typeof create>;
      await act(async () => {
        tree = create(
          <QuickCaptureSheet
            visible
            openRequestId={1}
            initialValue=""
            onClose={vi.fn()}
          />
        );
        await Promise.resolve();
      });

      const body = tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
      if (!body) throw new Error('QuickCaptureSheetBody not found');

      await act(async () => {
        await body.props.handleImportTextFile();
        await Promise.resolve();
      });

      // No delay, no Alert: the confirm is already on screen inside the sheet.
      expect(alertSpy).not.toHaveBeenCalled();
      expect(findBulkConfirm(tree)?.props.title).toBe('Create 2 tasks?');
    });
  });

  it('creates nothing when the bulk confirmation is dismissed', async () => {
    documentPickerGetDocumentAsync.mockResolvedValue({
      canceled: false,
      assets: [{ name: 'tasks.txt', uri: 'file://tasks.txt', mimeType: 'text/plain' }],
    });
    fileSystemReadAsStringAsync.mockResolvedValue('First imported task\nSecond imported task\n');

    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(
        <QuickCaptureSheet
          visible
          openRequestId={1}
          initialValue=""
          onClose={vi.fn()}
        />
      );
      await Promise.resolve();
    });

    const body = tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
    if (!body) throw new Error('QuickCaptureSheetBody not found');

    await act(async () => {
      await body.props.handleImportTextFile();
      await Promise.resolve();
    });

    const confirm = findBulkConfirm(tree);
    if (!confirm) throw new Error('Bulk confirm not rendered in the sheet');

    await act(async () => {
      confirm.props.onCancel();
      await Promise.resolve();
    });

    expect(findBulkConfirm(tree)).toBeUndefined();
    expect(addTasks).not.toHaveBeenCalled();
    expect(addTask).not.toHaveBeenCalled();
  });

  it('opens the created task when save and edit is requested', async () => {
    addTask.mockResolvedValueOnce({ success: true, id: 'task-new' });
    const onClose = vi.fn();
    selectStore.getState().projects = [{
      id: 'project-1',
      title: 'Launch',
      status: 'active',
    }];

    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(
        <QuickCaptureSheet
          visible
          openRequestId={1}
          initialValue="Draft launch brief"
          initialProps={{ projectId: 'project-1', status: 'next' }}
          onClose={onClose}
        />
      );
      await Promise.resolve();
    });

    const body = tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
    if (!body) throw new Error('QuickCaptureSheetBody not found');
    await act(async () => {
      body.props.handleSaveAndEdit();
      await Promise.resolve();
    });

    expect(addTask).toHaveBeenCalledWith('Draft launch brief', expect.objectContaining({
      projectId: 'project-1',
      status: 'next',
    }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(openTaskScreen).toHaveBeenCalledWith('task-new', 'project-1', 'task');
  });

  it('uses the selected area filter for new captures in active area mode', async () => {
    selectedAreaIdForNewTasksMock.current = 'area-work';
    selectStore.getState().areas = [
      { id: 'area-home', name: 'Home', order: 0, createdAt: '2026-06-01T00:00:00.000Z', updatedAt: '2026-06-01T00:00:00.000Z' },
      { id: 'area-work', name: 'Work', order: 1, createdAt: '2026-06-01T00:00:00.000Z', updatedAt: '2026-06-01T00:00:00.000Z' },
    ];
    selectStore.getState().settings = { gtd: { defaultAreaMode: 'active', defaultAreaId: 'area-home' } };
    addTask.mockResolvedValue({ success: true, id: 'task-1' });

    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(
        <QuickCaptureSheet
          visible
          openRequestId={1}
          initialValue="Area-filtered task"
          onClose={vi.fn()}
        />
      );
      await Promise.resolve();
    });

    const body = tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
    if (!body) throw new Error('QuickCaptureSheetBody not found');

    await act(async () => {
      body.props.handleSave();
      await Promise.resolve();
    });

    expect(addTask).toHaveBeenCalledWith('Area-filtered task', expect.objectContaining({
      areaId: 'area-work',
      status: 'inbox',
    }));
  });

  it('uses the fixed GTD default area before the selected area filter in fixed area mode', async () => {
    selectedAreaIdForNewTasksMock.current = 'area-work';
    selectStore.getState().areas = [
      { id: 'area-home', name: 'Home', order: 0, createdAt: '2026-06-01T00:00:00.000Z', updatedAt: '2026-06-01T00:00:00.000Z' },
      { id: 'area-work', name: 'Work', order: 1, createdAt: '2026-06-01T00:00:00.000Z', updatedAt: '2026-06-01T00:00:00.000Z' },
    ];
    selectStore.getState().settings = { gtd: { defaultAreaMode: 'fixed', defaultAreaId: 'area-home' } };
    addTask.mockResolvedValue({ success: true, id: 'task-1' });

    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(
        <QuickCaptureSheet
          visible
          openRequestId={1}
          initialValue="Fixed-default task"
          onClose={vi.fn()}
        />
      );
      await Promise.resolve();
    });

    const body = tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
    if (!body) throw new Error('QuickCaptureSheetBody not found');

    await act(async () => {
      body.props.handleSave();
      await Promise.resolve();
    });

    expect(addTask).toHaveBeenCalledWith('Fixed-default task', expect.objectContaining({
      areaId: 'area-home',
      status: 'inbox',
    }));
  });

  it('does not apply the GTD default area while the no-area filter is active', async () => {
    selectedAreaIdForNewTasksMock.current = null;
    selectStore.getState().areas = [
      { id: 'area-home', name: 'Home', order: 0, createdAt: '2026-06-01T00:00:00.000Z', updatedAt: '2026-06-01T00:00:00.000Z' },
    ];
    selectStore.getState().settings = { gtd: { defaultAreaMode: 'active', defaultAreaId: 'area-home' } };
    addTask.mockResolvedValue({ success: true, id: 'task-1' });

    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(
        <QuickCaptureSheet
          visible
          openRequestId={1}
          initialValue="No-area task"
          onClose={vi.fn()}
        />
      );
      await Promise.resolve();
    });

    const body = tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
    if (!body) throw new Error('QuickCaptureSheetBody not found');

    await act(async () => {
      body.props.handleSave();
      await Promise.resolve();
    });

    const savedProps = addTask.mock.calls[0]?.[1] as { areaId?: string } | undefined;
    expect(savedProps?.areaId).toBeUndefined();
  });

  it.each(['dismissed', 'clear-date', 'clear-time'])('honors Android %s instead of restoring the original preset', async (action) => {
    await withPlatform('android', async () => {
      addTask.mockResolvedValueOnce({ success: true, id: 'created' });
      const initialProps = { dueDate: '2026-08-19T09:45:00.000Z' };
      let tree!: ReturnType<typeof create>;
      await act(async () => {
        tree = create(<QuickCaptureSheet visible openRequestId={1} initialProps={initialProps} initialValue="Check" onClose={vi.fn()} />);
      });
      const body = () => tree.root.find(node => String(node.type) === 'QuickCaptureSheetBody');
      const time = action === 'clear-time';
      act(() => time ? body().props.onOpenDueTimePicker() : body().props.onOpenDueDatePicker());
      const picker = tree.root.find(node => String(node.type) === 'QuickCaptureSheetPickers');
      const change = time ? picker.props.onDueTimeChange : picker.props.onDueDateChange;
      act(() => change({ type: action === 'dismissed' ? 'dismissed' : 'neutralButtonPressed' }, new Date(initialProps.dueDate)));
      expect(tree.root.findAll(node => String(node.type) === 'QuickCaptureSheetPickers')).toHaveLength(0);
      await act(async () => { body().props.handleSave(); });
      expect(addTask).toHaveBeenCalledOnce();
      expect(addTask.mock.calls[0][1].dueDate).toBe(action === 'dismissed' ? initialProps.dueDate
        : time ? '2026-08-19' : undefined);
      expect(initialProps.dueDate).toBe('2026-08-19T09:45:00.000Z');
      act(() => tree.unmount());
    });
  });

  it('honors cleared presets without losing unrelated defaults or typed commands', async () => {
    selectStore.getState().projects = [{ id: 'p', title: 'Work', status: 'active' }];
    addTask.mockResolvedValueOnce({ success: true, id: 'created' });
    parseQuickAdd.mockReturnValue({ title: 'Check', props: { contexts: ['@home'] }, invalidDateCommands: [] });
    const initialProps = { projectId: 'p', sectionId: 's', status: 'next' as const, contexts: ['@work'],
      priority: 'high' as const, isFocusedToday: true };
    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(<QuickCaptureSheet visible openRequestId={1} initialProps={initialProps} initialValue="Check @home" onClose={vi.fn()} />);
    });
    const body = () => tree.root.find(node => String(node.type) === 'QuickCaptureSheetBody');
    act(() => {
      body().props.onResetProject();
      body().props.onResetContexts();
      body().props.onResetPriority();
      body().props.onToggleFocusNewTask();
    });
    await act(async () => { body().props.handleSave(); });
    const props = addTask.mock.calls[0][1];
    expect(props.status).toBe('next');
    expect(props.contexts).toEqual(['@home']);
    expect(props.projectId).toBeUndefined();
    expect(props.sectionId).toBeUndefined();
    expect(props.priority).toBeUndefined();
    expect(props.isFocusedToday).toBeUndefined();
    expect(initialProps.projectId).toBe('p');
    act(() => tree.unmount());
  });

  it('does not reapply a folder preset after choosing no folder', async () => {
    addTask.mockResolvedValueOnce({ success: true, id: 'created' });
    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(<QuickCaptureSheet visible openRequestId={1} initialProps={{ areaId: 'work' }} initialValue="Check" onClose={vi.fn()} />);
    });
    const body = () => tree.root.find(node => String(node.type) === 'QuickCaptureSheetBody');
    act(() => body().props.onResetArea());
    await act(async () => { body().props.handleSave(); });
    expect(addTask.mock.calls[0][1].areaId).toBeUndefined();
    act(() => tree.unmount());
  });

  it('saves picker due dates as date-only values', async () => {
    addTask.mockResolvedValue({ success: true, id: 'task-1' });

    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(
        <QuickCaptureSheet
          visible
          openRequestId={1}
          initialValue="Plan the day"
          onClose={vi.fn()}
        />
      );
      await Promise.resolve();
    });

    act(() => tree.root.find((node) => String(node.type) === 'QuickCaptureSheetBody').props.onOpenDueDatePicker());
    const pickers = tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetPickers')[0];
    if (!pickers) throw new Error('QuickCaptureSheetPickers not found');

    await act(async () => {
      pickers.props.onDueDateChange({ type: 'set' }, new Date(2026, 4, 10, 14, 37, 0, 0));
      await Promise.resolve();
    });

    const body = tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
    if (!body) throw new Error('QuickCaptureSheetBody not found');

    await act(async () => {
      body.props.handleSave();
      await Promise.resolve();
    });

    expect(addTask).toHaveBeenCalledTimes(1);
    expect(addTask).toHaveBeenCalledWith('Plan the day', expect.objectContaining({
      dueDate: '2026-05-10',
      status: 'inbox',
    }));
  });

  it('previews the picked due date instead of the one the text parsed to', async () => {
    parseQuickAdd.mockReturnValue({
      title: 'Ship the build',
      props: { dueDate: '2026-05-04' },
      invalidDateCommands: [],
    });

    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(
        <QuickCaptureSheet
          visible
          openRequestId={1}
          initialValue="Ship the build /due:monday"
          onClose={vi.fn()}
        />
      );
      await Promise.resolve();
    });

    const dueChip = () => {
      const body = tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
      const entries = (body?.props?.preview?.props?.entries ?? []) as { kind: string; value: string }[];
      return entries.find((entry) => entry.kind === 'due')?.value;
    };

    expect(dueChip()).toContain('2026');

    act(() => tree.root.find((node) => String(node.type) === 'QuickCaptureSheetBody').props.onOpenDueDatePicker());
    const pickers = tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetPickers')[0];
    if (!pickers) throw new Error('QuickCaptureSheetPickers not found');
    await act(async () => {
      pickers.props.onDueDateChange({ type: 'set' }, new Date(2027, 2, 5, 9, 0, 0, 0));
      await Promise.resolve();
    });

    expect(dueChip()).toContain('2027');
  });

  it('saves picker due times only after the user explicitly selects one', async () => {
    addTask.mockResolvedValue({ success: true, id: 'task-1' });

    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(
        <QuickCaptureSheet
          visible
          openRequestId={1}
          initialValue="Call the office"
          onClose={vi.fn()}
        />
      );
      await Promise.resolve();
    });

    act(() => tree.root.find((node) => String(node.type) === 'QuickCaptureSheetBody').props.onOpenDueDatePicker());
    const pickers = tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetPickers')[0];
    if (!pickers) throw new Error('QuickCaptureSheetPickers not found');

    await act(async () => {
      pickers.props.onDueDateChange({ type: 'set' }, new Date(2026, 4, 10, 14, 37, 0, 0));
      await Promise.resolve();
    });

    act(() => tree.root.find((node) => String(node.type) === 'QuickCaptureSheetBody').props.onOpenDueTimePicker());
    const refreshedPickers = tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetPickers')[0];
    if (!refreshedPickers) throw new Error('QuickCaptureSheetPickers not found');
    await act(async () => {
      refreshedPickers.props.onDueTimeChange({ type: 'set' }, new Date(2026, 4, 10, 16, 15, 0, 0));
      await Promise.resolve();
    });

    const body = tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
    if (!body) throw new Error('QuickCaptureSheetBody not found');

    await act(async () => {
      body.props.handleSave();
      await Promise.resolve();
    });

    expect(addTask).toHaveBeenCalledTimes(1);
    expect(addTask).toHaveBeenCalledWith('Call the office', expect.objectContaining({
      dueDate: new Date(2026, 4, 10, 16, 15, 0, 0).toISOString(),
      status: 'inbox',
    }));
  });

  it('creates parsed quick-add projects inside the parsed area', async () => {
    addProject.mockResolvedValue({ id: 'project-launch' });
    addTask.mockResolvedValue({ success: true, id: 'task-1' });
    parseQuickAdd.mockReturnValue({
      title: 'Plan campaign',
      props: { areaId: 'area-work' },
      projectTitle: 'Launch',
      invalidDateCommands: [],
    });

    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(
        <QuickCaptureSheet
          visible
          openRequestId={1}
          initialValue="Plan campaign +Launch !Work"
          onClose={vi.fn()}
        />
      );
      await Promise.resolve();
    });

    const body = tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
    if (!body) throw new Error('QuickCaptureSheetBody not found');

    await act(async () => {
      body.props.handleSave();
      await Promise.resolve();
    });

    expect(addProject).toHaveBeenCalledWith('Launch', '#94a3b8', { areaId: 'area-work' });
    expect(addTask).toHaveBeenCalledWith('Plan campaign', expect.objectContaining({
      projectId: 'project-launch',
      areaId: undefined,
    }));
  });

  it('keeps project initial props when saving and adding another', async () => {
    selectStore.getState().projects = [{
      id: 'project-1',
      title: 'Launch',
      status: 'active',
    }];
    addTask.mockResolvedValue({ success: true, id: 'task-1' });
    const onClose = vi.fn();

    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(
        <QuickCaptureSheet
          visible
          openRequestId={1}
          initialValue="First task"
          initialProps={{ projectId: 'project-1', status: 'next' }}
          onClose={onClose}
        />
      );
      await Promise.resolve();
    });

    const getBody = () => {
      const body = tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
      if (!body) throw new Error('QuickCaptureSheetBody not found');
      return body;
    };

    await act(async () => {
      getBody().props.onToggleAddAnother(true);
      await Promise.resolve();
    });

    await act(async () => {
      getBody().props.handleSave();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(addTask).toHaveBeenCalledWith('First task', expect.objectContaining({
      projectId: 'project-1',
      status: 'next',
    }));
    expect(getBody().props.value).toBe('');
    expect(getBody().props.projectLabel).toBe('Launch');
    expect(getBody().props.projectSelected).toBe(true);
    expect(onClose).not.toHaveBeenCalled();

    await act(async () => {
      getBody().props.onValueChange('Second task');
      await Promise.resolve();
    });
    await act(async () => {
      getBody().props.handleSave();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(addTask).toHaveBeenLastCalledWith('Second task', expect.objectContaining({
      projectId: 'project-1',
      status: 'next',
    }));
    expect(onClose).not.toHaveBeenCalled();
  });
  it('preserves a prefilled description when quick capture defers note editing to details', async () => {
    addTask.mockResolvedValue({ success: true, id: 'task-1' });

    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(
        <QuickCaptureSheet
          visible
          openRequestId={1}
          initialValue="Renew passport"
          initialProps={{ description: '  Bring the old one and two photos  ' }}
          onClose={vi.fn()}
        />
      );
      await Promise.resolve();
    });

    const getBody = () => {
      const body = tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
      if (!body) throw new Error('QuickCaptureSheetBody not found');
      return body;
    };

    expect(getBody().props.noteValue).toBe('  Bring the old one and two photos  ');

    await act(async () => {
      getBody().props.handleSave();
      await Promise.resolve();
    });

    expect(addTask).toHaveBeenCalledWith('Renew passport', expect.objectContaining({
      description: 'Bring the old one and two photos',
      status: 'inbox',
    }));
  });

  it('keeps a /note: token typed in the title after the prefilled description', async () => {
    addTask.mockResolvedValue({ success: true, id: 'task-1' });
    parseQuickAdd.mockReturnValue({
      title: 'Renew passport',
      props: { description: 'from the token' },
      invalidDateCommands: [],
    });

    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(
        <QuickCaptureSheet
          visible
          openRequestId={1}
          initialValue="Renew passport /note: from the token"
          initialProps={{ description: 'typed in the field' }}
          onClose={vi.fn()}
        />
      );
      await Promise.resolve();
    });

    const getBody = () => {
      const body = tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
      if (!body) throw new Error('QuickCaptureSheetBody not found');
      return body;
    };

    await act(async () => {
      getBody().props.handleSave();
      await Promise.resolve();
    });

    // Same merge as the full capture screen: neither note is dropped, the typed
    // field leads.
    expect(addTask).toHaveBeenCalledWith('Renew passport', expect.objectContaining({
      description: 'typed in the field\nfrom the token',
    }));
  });

  it('keeps a dirty draft on Cancel, discards only after confirmation, and never writes a task', async () => {
    const onClose = vi.fn(); let tree!: ReturnType<typeof create>;
    await act(async () => { tree = create(<QuickCaptureSheet visible openRequestId={1} onClose={onClose} />); });
    const body = () => tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
    act(() => { body().props.onValueChange('Unfinished thought'); body().props.onQuickDueDateSelect(new Date('2026-09-13T00:00:00Z')); });
    act(() => body().props.handleClose());
    expect(onClose).not.toHaveBeenCalled();
    expect(findBulkConfirm(tree)?.props.title).toBe('Discard unsaved changes?');
    expect(body().props.contentAccessibilityHidden).toBe(true);
    act(() => findBulkConfirm(tree)?.props.onCancel());
    expect(body().props.value).toBe('Unfinished thought');
    expect(body().props.dueDate?.toISOString()).toBe('2026-09-13T00:00:00.000Z');
    expect(body().props.contentAccessibilityHidden).toBe(false);
    act(() => body().props.handleRequestClose());
    act(() => findBulkConfirm(tree)?.props.onConfirm());
    expect(onClose).toHaveBeenCalledOnce();
    expect(addTask).not.toHaveBeenCalled(); expect(addTasks).not.toHaveBeenCalled();
    // The existing draft survives only the presentation exit, then is cleared.
    act(() => body().props.onDidHide());
    expect(body().props.value).toBe('');
    act(() => tree.unmount());
  });

  it('protects metadata-only drafts and returns clean empty capture without confirmation', async () => {
    const onClose = vi.fn(); let tree!: ReturnType<typeof create>;
    await act(async () => { tree = create(<QuickCaptureSheet visible openRequestId={1} onClose={onClose} />); });
    const body = () => tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
    act(() => body().props.onQuickDueDateSelect(new Date('2026-09-14T00:00:00Z')));
    act(() => body().props.handleClose());
    expect(onClose).not.toHaveBeenCalled(); expect(findBulkConfirm(tree)).toBeTruthy();
    act(() => findBulkConfirm(tree)?.props.onCancel());
    act(() => body().props.onResetDueDate());
    act(() => body().props.handleClose());
    expect(onClose).toHaveBeenCalledOnce(); expect(findBulkConfirm(tree)).toBeUndefined();
    act(() => tree.unmount());
  });

  it('keeps failed save input recoverable and closes a successful save without a discard prompt', async () => {
    const onClose = vi.fn(); let tree!: ReturnType<typeof create>;
    addTask.mockResolvedValueOnce({ success: false, error: 'Disk full' }).mockResolvedValueOnce({ success: true, id: 'retried' });
    await act(async () => { tree = create(<QuickCaptureSheet visible openRequestId={1} initialValue="Keep this" onClose={onClose} />); });
    const body = () => tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
    await act(async () => { body().props.handleSave(); });
    expect(body().props.value).toBe('Keep this'); expect(onClose).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ message: 'Could not save task.', tone: 'warning' }));
    act(() => body().props.handleClose());
    expect(findBulkConfirm(tree)).toBeTruthy();
    act(() => findBulkConfirm(tree)?.props.onCancel());
    await act(async () => { body().props.handleSave(); });
    expect(onClose).toHaveBeenCalledOnce(); expect(findBulkConfirm(tree)).toBeUndefined();
    expect(addTask).toHaveBeenCalledTimes(2);
    act(() => tree.unmount());
  });


  it('does not open a delayed native picker into a reopened capture session', async () => {
    vi.useFakeTimers();
    await withPlatform('ios', async () => {
      const onClose = vi.fn(); let tree!: ReturnType<typeof create>;
      await act(async () => { tree = create(<QuickCaptureSheet visible openRequestId={1} onClose={onClose} />); });
      const body = () => tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
      act(() => { body().props.onOpenDueDatePicker(); body().props.handleClose(); });
      act(() => tree.update(<QuickCaptureSheet visible={false} openRequestId={1} onClose={onClose} />));
      act(() => tree.update(<QuickCaptureSheet visible openRequestId={2} onClose={onClose} />));
      act(() => { vi.advanceTimersByTime(121); });
      const dates = () => tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetPickers' && node.props.pickerLayer === 'date');
      expect(dates()).toHaveLength(0);
      act(() => body().props.onOpenDueDatePicker());
      act(() => { vi.advanceTimersByTime(121); });
      expect(dates()[0].props.showDatePicker).toBe(true);
      act(() => tree.unmount());
    });
  });


  it.each(['button', 'system-back'])('refocuses the current draft after cancelling discard via %s without a timer', async (method) => {
    vi.useFakeTimers(); const onClose = vi.fn(); let tree!: ReturnType<typeof create>;
    await act(async () => { tree = create(<QuickCaptureSheet visible openRequestId={1} initialValue="940020" onClose={onClose} />); });
    const body = () => tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
    const focus = vi.fn(); body().props.inputRef.current = { focus, blur: vi.fn() };
    act(() => body().props.handleClose());
    expect(focus).not.toHaveBeenCalled();
    act(() => { if (method === 'button') findBulkConfirm(tree)?.props.onCancel(); else body().props.handleRequestClose(); });
    expect(focus).toHaveBeenCalledOnce();
    expect(body().props.value).toBe('940020'); expect(onClose).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    act(() => tree.unmount());
  });

  it('reissues the native focus command when JS still remembers a now-unfocused input', async () => {
    vi.useFakeTimers(); const onClose = vi.fn(); let tree!: ReturnType<typeof create>;
    await act(async () => { tree = create(<QuickCaptureSheet visible openRequestId={1} initialValue="953022" onClose={onClose} />); });
    const body = () => tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
    // RN TextInputState.focusTextInput returns early when its JS registry still
    // holds this field. Native focus loss alone need not clear that registry yet.
    let jsRemembersFocus = true;
    const nativeFocus = vi.fn(); const order: string[] = [];
    body().props.inputRef.current = {
      blur: () => { order.push('blur'); jsRemembersFocus = false; },
      focus: () => {
        order.push('focus');
        if (jsRemembersFocus) return;
        jsRemembersFocus = true; nativeFocus();
      },
    };
    act(() => body().props.handleClose());
    act(() => findBulkConfirm(tree)?.props.onCancel());
    expect(nativeFocus).toHaveBeenCalledOnce();
    expect(order).toEqual(['blur', 'focus']);
    expect(body().props.value).toBe('953022'); expect(onClose).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    act(() => tree.unmount());
  });

  it.each(['hidden', 'reopened', 'background', 'busy'])('does not refocus a discarded-confirmation callback after %s', async (reason) => {
    vi.useFakeTimers(); const onClose = vi.fn(); let tree!: ReturnType<typeof create>;
    await act(async () => { tree = create(<QuickCaptureSheet visible openRequestId={1} initialValue="Original draft" onClose={onClose} />); });
    const body = () => tree.root.findAll((node) => String(node.type) === 'QuickCaptureSheetBody')[0];
    const focus = vi.fn(); body().props.inputRef.current = { focus, blur: vi.fn() };
    act(() => body().props.handleClose());
    const cancel = findBulkConfirm(tree)!.props.onCancel;
    if (reason === 'hidden' || reason === 'reopened') act(() => tree.update(<QuickCaptureSheet visible={false} openRequestId={1} onClose={onClose} />));
    if (reason === 'reopened') act(() => tree.update(<QuickCaptureSheet visible openRequestId={2} initialValue="New draft" onClose={onClose} />));
    if (reason === 'background') AppState.currentState = 'background';
    if (reason === 'busy') act(() => audioHookMock.params?.onSubmissionBusyChange(true));
    act(() => cancel());
    expect(focus).not.toHaveBeenCalled();
    if (reason === 'reopened') expect(body().props.value).toBe('New draft');
    if (reason === 'busy') { act(() => audioHookMock.params?.onSubmissionBusyChange(false)); expect(focus).not.toHaveBeenCalled(); }
    act(() => tree.unmount()); AppState.currentState = 'active';
    expect(vi.getTimerCount()).toBe(0);
  });

});
