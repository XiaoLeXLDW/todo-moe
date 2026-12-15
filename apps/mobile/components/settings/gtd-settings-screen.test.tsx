import React from 'react';
import renderer from 'react-test-renderer';
import { Modal, ScrollView, Switch, Text, TextInput } from 'react-native';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { AppData } from '@mindwtr/core';

import { GtdSettingsScreen } from './gtd-settings-screen';
import { ExactAlarmNoticeRow } from './exact-alarm-notice';
import { findSettingsMenuMatch } from './settings.constants';
import { SettingsTopBar } from './settings.shell';
import { en } from '../../../../packages/core/src/i18n/locales/en';

const alarmPermission = vi.hoisted(() => ({
  relevant: vi.fn(() => true),
  refresh: vi.fn(async () => true),
  open: vi.fn(async () => undefined),
}));
const contextBroadcasts = vi.hoisted(() => ({
  getEnabled: vi.fn(async () => false),
  setEnabled: vi.fn(async (enabled: boolean) => enabled),
}));
vi.mock('@/modules/context-automation', () => ({ default: contextBroadcasts }));
vi.mock('@/lib/exact-alarm-permission', () => ({
  isExactAlarmPermissionRelevant: alarmPermission.relevant,
  refreshExactAlarmPermission: alarmPermission.refresh,
  openExactAlarmSettings: alarmPermission.open,
}));

const updateSettings = vi.fn().mockResolvedValue(undefined);
const showToast = vi.fn();

const flattenStyle = (style: unknown): Record<string, unknown> => {
  if (Array.isArray(style)) {
    return Object.assign({}, ...style.map(flattenStyle));
  }
  return style && typeof style === 'object' ? style as Record<string, unknown> : {};
};

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn(async () => null),
    setItem: vi.fn(async () => undefined),
  },
}));

type MockStoreState = {
  settings: AppData['settings'];
  areas: AppData['areas'];
  updateSettings: typeof updateSettings;
};

const storeState: MockStoreState = {
  settings: {
    gtd: {
      taskEditor: {},
    },
    features: {
      priorities: true,
      timeEstimates: true,
    },
  },
  areas: [],
  updateSettings,
};

vi.mock('@mindwtr/core', () => ({
  LOCALES: {},
  DEFAULT_TASK_EDITOR_ORDER: ['status', 'project', 'priority'],
  DEFAULT_TASK_EDITOR_SECTION_BY_FIELD: { status: 'basic', project: 'basic', priority: 'basic' },
  DEFAULT_TASK_EDITOR_SECTION_OPEN: { basic: true, scheduling: false, organization: false, details: false },
  DEFAULT_TASK_EDITOR_VISIBLE: ['status', 'project', 'priority'],
  TASK_EDITOR_FIXED_FIELDS: ['status', 'project'],
  TASK_EDITOR_SECTION_ORDER: ['basic', 'scheduling', 'organization', 'details'],
  getTaskEditorSectionAssignments: () => ({ status: 'basic', project: 'basic', priority: 'basic' }),
  getTaskEditorSectionOpenDefaults: () => ({ basic: true, scheduling: false, organization: false, details: false }),
  isTaskEditorSectionableField: (id: string) => id === 'priority',
  FOCUS_TASK_LIMIT_OPTIONS: [1, 3, 5, 10],
  getDefaultTaskAreaMode: (settings: AppData['settings']) => {
    const mode = settings?.gtd?.defaultAreaMode;
    if (mode === 'none' || mode === 'fixed' || mode === 'active') return mode;
    return settings?.gtd?.defaultAreaId ? 'fixed' : 'none';
  },
  normalizeClockTimeInput: (value?: string | null) => {
    const trimmed = String(value ?? '').trim();
    if (!trimmed) return '';
    const match = /^(\d{1,2}):(\d{2})$/.exec(trimmed);
    if (!match) return null;
    const hour = Number(match[1]);
    const minute = Number(match[2]);
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
    return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  },
  normalizeFocusTaskLimit: (value?: number) => value ?? 3,
  resolveFeatureFlags: (settings: AppData['settings']) => ({
    priorities: settings?.features?.priorities !== false,
    timeEstimates: settings?.features?.timeEstimates !== false,
    pomodoro: settings?.features?.pomodoro === true,
  }),
  resolveDefaultNewTaskAreaId: (settings: AppData['settings'], areas: AppData['areas']) => {
    const mode = settings?.gtd?.defaultAreaMode ?? (settings?.gtd?.defaultAreaId ? 'fixed' : 'none');
    if (mode !== 'fixed') return undefined;
    const areaId = settings?.gtd?.defaultAreaId;
    return typeof areaId === 'string' && areas.some((area) => area.id === areaId && !area.deletedAt)
      ? areaId
      : undefined;
  },
  sanitizePomodoroDurations: (value?: { focusMinutes?: number; breakMinutes?: number }) => ({
    focusMinutes: Number.isFinite(value?.focusMinutes) ? Math.round(value!.focusMinutes!) : 25,
    breakMinutes: Number.isFinite(value?.breakMinutes) ? Math.round(value!.breakMinutes!) : 5,
  }),
  shallow: Object.is,
  tFallback: (t: (key: string) => string, key: string, fallback: string) => {
    const translated = t(key);
    return translated && translated !== key ? translated : fallback;
  },
  useTaskStore: () => storeState,
}));

vi.mock('@/hooks/use-theme-tokens', () => ({
  useThemeTokens: () => ({ isMaterial: false, roles: null, shape: { large: 16 } }),
}));
vi.mock('@/components/app-pressable', () => ({ AppPressable: 'Pressable' }));

vi.mock('@/hooks/use-theme-colors', () => ({
  useThemeColors: () => ({
    bg: '#0f172a',
    cardBg: '#111827',
    inputBg: '#111827',
    filterBg: '#1f2937',
    border: '#334155',
    text: '#f8fafc',
    secondaryText: '#94a3b8',
    tint: '#3b82f6',
  }),
}));

vi.mock('@/contexts/toast-context', () => ({
  ToastViewport: () => null,
  useToast: () => ({
    dismissToast: vi.fn(),
    showToast,
  }),
}));

vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: (props: any) => React.createElement('SafeAreaView', props, props.children),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

vi.mock('./settings.hooks', () => ({
  useSettingsLocalization: () => ({
    isChineseLanguage: false,
    language: 'en',
    tr: (key: string) =>
      ({
        'settings.gtdMobile.pomodoroWillNowAdvancePhasesAutomatically': 'Pomodoro will now advance phases automatically.',
      }[key] ?? key),
    t: (key: string) =>
      ({
        'settings.taskEditorLayout': 'Task editor layout',
        'settings.captureSettings': en['settings.captureSettings'],
        'settings.quickAddAutoClean': en['settings.quickAddAutoClean'],
        'settings.taskEditorLayoutDesc': 'Customize task editor layout.',
        'settings.taskEditorDefaultOpen': 'Open sections by default',
        'settings.visible': 'Shown',
        'settings.hidden': 'Hidden',
        'settings.resetToDefault': 'Reset to default',
        'common.done': 'Done',
        'taskEdit.basic': 'Basic',
        'taskEdit.scheduling': 'Scheduling',
        'taskEdit.organization': 'Organization',
        'taskEdit.details': 'Details',
        'taskEdit.statusLabel': 'Status',
        'taskEdit.projectLabel': 'Project',
      }[key] ?? key),
  }),
  useSettingsScrollContent: () => ({}),
}));

vi.mock('./settings.shell', () => ({
  SettingsTopBar: (props: { title?: string }) => React.createElement('SettingsTopBar', props),
  SubHeader: ({ title }: { title: string }) => React.createElement('SubHeader', { title }),
  MenuItem: (props: any) => React.createElement('MenuItem', props, props.children),
}));

vi.mock('./android-capture-intent-section', () => ({
  AndroidCaptureIntentSection: () => React.createElement('AndroidCaptureIntentSection'),
}));

vi.mock('@/components/task-edit/task-edit-modal.utils', () => ({
  buildTaskEditorPresetConfig: () => ({ order: ['status', 'project'], hidden: [], sections: {}, sectionOpen: {} }),
  resolveTaskEditorPresetId: () => 'custom',
}));

describe('GtdSettingsScreen task editor layout', () => {
  beforeEach(() => {
    updateSettings.mockClear();
    showToast.mockClear();
    alarmPermission.relevant.mockReturnValue(true);
    alarmPermission.refresh.mockReset().mockResolvedValue(true);
    alarmPermission.open.mockClear();
    storeState.settings = {
      gtd: {
        taskEditor: {},
      },
      features: {
        priorities: true,
        timeEstimates: true,
      },
    };
    storeState.areas = [];
  });

  it('opts this installation into context broadcasts, keeps native state on errors, and revokes access', async () => {
    let tree!: renderer.ReactTestRenderer;
    await renderer.act(async () => {
      tree = renderer.create(<GtdSettingsScreen onNavigate={vi.fn()} screen="gtd-capture" />);
    });
    const toggle = () => tree.root.findByProps({ testID: 'android-context-broadcast-switch' });
    expect(toggle().props.value).toBe(false);
    await renderer.act(async () => { toggle().props.onValueChange(true); });
    expect(toggle().props.value).toBe(true);
    contextBroadcasts.setEnabled.mockRejectedValueOnce(new Error('unavailable'));
    contextBroadcasts.getEnabled.mockResolvedValueOnce(true);
    await renderer.act(async () => { toggle().props.onValueChange(false); });
    expect(toggle().props.value).toBe(true);
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ tone: 'error' }));
    await renderer.act(async () => { toggle().props.onValueChange(false); });
    expect(toggle().props.value).toBe(false);
    expect(updateSettings).not.toHaveBeenCalled();
    await renderer.act(async () => tree.unmount());
  });

  it('can retry an unreadable broadcast permission and revoke the confirmed grant in place', async () => {
    contextBroadcasts.getEnabled.mockRejectedValueOnce(new Error('unavailable')).mockResolvedValueOnce(true);
    let tree!: renderer.ReactTestRenderer;
    await renderer.act(async () => {
      tree = renderer.create(<GtdSettingsScreen onNavigate={vi.fn()} screen="gtd-capture" />);
    });
    const toggle = { testID: 'android-context-broadcast-switch' };
    expect(tree.root.findAllByProps(toggle)).toHaveLength(0);
    expect(tree.root.findAllByType(Text).some(node => node.props.children === 'Could not read the permission. Tap to retry.')).toBe(true);
    await renderer.act(async () => {
      tree.root.findByProps({ accessibilityLabel: 'Retry reading context broadcast permission' }).props.onPress();
    });
    expect(tree.root.findByProps(toggle).props.value).toBe(true);
    await renderer.act(async () => { tree.root.findByProps(toggle).props.onValueChange(false); });
    expect(contextBroadcasts.setEnabled).toHaveBeenLastCalledWith(false);
    expect(tree.root.findByProps(toggle).props.value).toBe(false);
    expect(updateSettings).not.toHaveBeenCalled();
    await renderer.act(async () => tree.unmount());
  });

  it('reads the native grant again when a change may have succeeded before its acknowledgement failed', async () => {
    let tree!: renderer.ReactTestRenderer;
    await renderer.act(async () => {
      tree = renderer.create(<GtdSettingsScreen onNavigate={vi.fn()} screen="gtd-capture" />);
    });
    const toggle = () => tree.root.findByProps({ testID: 'android-context-broadcast-switch' });
    expect(toggle().props.value).toBe(false);
    contextBroadcasts.setEnabled.mockRejectedValueOnce(new Error('could not confirm the change'));
    contextBroadcasts.getEnabled.mockResolvedValueOnce(true);
    await renderer.act(async () => { toggle().props.onValueChange(true); });
    expect(toggle().props.value).toBe(true);
    await renderer.act(async () => { toggle().props.onValueChange(false); });
    expect(toggle().props.value).toBe(false);
    await renderer.act(async () => tree.unmount());
  });

  it('quick-toggles the eye icon without opening the field sheet', () => {
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(<GtdSettingsScreen onNavigate={vi.fn()} screen="gtd-task-editor" />);
    });

    const visibilityButton = tree.root.find((node) => node.props.testID === 'task-editor-visibility-status');

    renderer.act(() => {
      visibilityButton.props.onPress();
    });

    expect(updateSettings).toHaveBeenCalledWith(expect.objectContaining({
      gtd: expect.objectContaining({
        taskEditor: expect.objectContaining({
          order: ['status', 'project', 'priority'],
          hidden: ['status'],
        }),
      }),
    }));
    expect(tree.root.findByType(Modal).props.visible).toBe(false);
  });

  it('still opens the field sheet when the row body is tapped', () => {
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(<GtdSettingsScreen onNavigate={vi.fn()} screen="gtd-task-editor" />);
    });

    const rowButton = tree.root.find((node) => node.props.testID === 'task-editor-row-status');

    renderer.act(() => {
      rowButton.props.onPress();
    });

    expect(tree.root.findByType(Modal).props.visible).toBe(true);
  });

  it('keeps a custom editor layout unselected and offers a single destination section per movable field', () => {
    storeState.settings.gtd!.taskEditor = { order: ['status', 'project', 'priority'] };
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => { tree = renderer.create(<GtdSettingsScreen onNavigate={vi.fn()} screen="gtd-task-editor" />); });
    const presets = tree.root.findByProps({ accessibilityRole: 'radiogroup', accessibilityLabel: 'settings.gtdMobile.presets' });
    expect(presets.findAllByProps({ accessibilityRole: 'radio' }).map((option) => option.props.accessibilityState.checked))
      .toEqual([false, false, false]);
    renderer.act(() => { tree.root.findByProps({ testID: 'task-editor-row-priority' }).props.onPress(); });
    const group = tree.root.findByProps({ accessibilityRole: 'radiogroup', accessibilityLabel: 'settings.gtdMobile.moveToSection' });
    const target = group.findAllByProps({ accessibilityRole: 'radio' })
      .find((option) => option.findByType(Text).props.children === 'Scheduling');
    renderer.act(() => { target!.props.onPress(); });
    expect(updateSettings).toHaveBeenCalledWith(expect.objectContaining({
      gtd: expect.objectContaining({ taskEditor: expect.objectContaining({ sections: { priority: 'scheduling' } }) }),
    }));
  });

  it.each([
    { enabled: true, alert: true, allowed: false, relevant: true, notice: true },
    { enabled: true, alert: false, allowed: false, relevant: true, notice: false },
    { enabled: false, alert: true, allowed: false, relevant: true, notice: false },
    { enabled: true, alert: true, allowed: true, relevant: true, notice: false },
    { enabled: true, alert: true, allowed: false, relevant: false, notice: false },
  ])('groups Android permission help with the enabled Pomodoro alert: %j', async ({ enabled, alert, allowed, relevant, notice }) => {
    storeState.settings = { features: { pomodoro: enabled }, gtd: { pomodoro: { completionAlert: alert } } };
    alarmPermission.relevant.mockReturnValue(relevant);
    alarmPermission.refresh.mockResolvedValue(allowed);
    let tree!: renderer.ReactTestRenderer;
    await renderer.act(async () => {
      tree = renderer.create(<GtdSettingsScreen onNavigate={vi.fn()} screen="gtd-pomodoro" />);
    });
    expect(tree.root.findByType(ScrollView).props.keyboardShouldPersistTaps).toBe('handled');
    const notices = tree.root.findAllByType(ExactAlarmNoticeRow);
    expect(notices).toHaveLength(notice ? 1 : 0);
    if (notice) {
      expect(notices[0].props).toMatchObject({
        inline: true,
        label: 'settings.pomodoroAlertPermissionTitle',
        description: 'settings.pomodoroAlertPermissionDesc',
        actionLabel: 'settings.pomodoroAlertPermissionAction',
      });
      expect(notices[0].props.divider).toBeUndefined();
      const control = tree.root.findAllByType(Switch).find((node) => node.props.testID === 'pomodoro-completion-alert');
      expect(control?.props.value).toBe(true);
      expect(control?.props.accessibilityLabel).toBe('Alert when timer ends');
      await renderer.act(async () => { control?.props.onValueChange(false); });
      expect(updateSettings).toHaveBeenCalledWith(expect.objectContaining({
        gtd: expect.objectContaining({ pomodoro: expect.objectContaining({ completionAlert: false }) }),
      }));
    }
    if (!enabled || !alert || !relevant) expect(alarmPermission.refresh).not.toHaveBeenCalled();
    renderer.act(() => tree.unmount());
  });

  it('shows one notice when enabling Pomodoro auto-start', async () => {
    storeState.settings = {
      features: {
        priorities: true,
        timeEstimates: true,
        pomodoro: true,
      },
      gtd: {
        pomodoro: {
          autoStartBreaks: false,
          autoStartFocus: false,
        },
        taskEditor: {},
      },
    };

    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(<GtdSettingsScreen onNavigate={vi.fn()} screen="gtd-pomodoro" />);
    });

    const disabledPomodoroSwitches = tree.root.findAllByType(Switch).filter((node) => node.props.value === false);
    expect(disabledPomodoroSwitches).toHaveLength(3);
    const autoStartSwitches = disabledPomodoroSwitches.slice(1);

    await renderer.act(async () => {
      autoStartSwitches[0].props.onValueChange(true);
      await Promise.resolve();
    });

    expect(updateSettings).toHaveBeenCalledWith(expect.objectContaining({
      gtd: expect.objectContaining({
        pomodoro: expect.objectContaining({ autoStartBreaks: true }),
      }),
    }));
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({
      message: 'Pomodoro will now advance phases automatically.',
      tone: 'info',
    }));

    await renderer.act(async () => {
      autoStartSwitches[1].props.onValueChange(true);
      await Promise.resolve();
    });

    expect(showToast).toHaveBeenCalledTimes(1);
  });

  it('saves the default schedule time from GTD settings', async () => {
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(<GtdSettingsScreen onNavigate={vi.fn()} screen="gtd" />);
    });

    expect(tree.root.findByType(ScrollView).props.keyboardShouldPersistTaps).toBe('handled');
    await renderer.act(async () => {
      const scheduleTimeInput = tree.root.findAllByType(TextInput)[0];
      scheduleTimeInput.props.onChangeText('9:30');
      await Promise.resolve();
    });

    await renderer.act(async () => {
      const scheduleTimeInput = tree.root.findAllByType(TextInput)[0];
      scheduleTimeInput.props.onBlur();
      await Promise.resolve();
    });

    expect(updateSettings).toHaveBeenCalledWith(expect.objectContaining({
      gtd: expect.objectContaining({
        defaultScheduleTime: '09:30',
      }),
    }));
  });

  it.each([
    ['gtd', 'settings.focusTaskLimit', '3', 4],
    ['gtd', 'Default project flow', 'Parallel', 2],
    ['gtd-capture', 'settings.captureDefault', 'settings.captureDefaultText', 2],
    ['gtd-archive', 'settings.autoArchive', '7 common.days', 7],
  ] as const)('offers wrapping 44dp radios for %s / %s', (screen, title, checked, count) => {
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => { tree = renderer.create(<GtdSettingsScreen onNavigate={vi.fn()} screen={screen} />); });
    const group = tree.root.findByProps({ accessibilityRole: 'radiogroup', accessibilityLabel: title });
    expect(flattenStyle(group.props.style).flexWrap).toBe('wrap');
    const buttons = group.findAllByProps({ accessibilityRole: 'radio' });
    expect(buttons).toHaveLength(count);
    expect(buttons.filter((button) => button.props.accessibilityState.checked)
      .map((button) => button.findByType(Text).props.children)).toEqual([checked]);
    for (const button of buttons) expect(flattenStyle(button.props.style).minHeight).toBeGreaterThanOrEqual(44);
  });

  it('persists a focus limit of 1 when selected', () => {
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(<GtdSettingsScreen onNavigate={vi.fn()} screen="gtd" />);
    });

    const oneButton = tree.root.findAllByProps({ accessibilityRole: 'radio' }).find((candidate) => (
      candidate.findAllByType(Text).some((textNode) => textNode.props.children === '1')
    ));
    expect(oneButton).toBeTruthy();

    renderer.act(() => {
      oneButton?.props.onPress();
    });

    expect(updateSettings).toHaveBeenCalledWith(expect.objectContaining({
      gtd: expect.objectContaining({
        focusTaskLimit: 1,
      }),
    }));
  });

  it('saves the default project flow mode from GTD settings', () => {
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(<GtdSettingsScreen onNavigate={vi.fn()} screen="gtd" />);
    });

    const sequentialButton = tree.root.findAllByProps({ accessibilityRole: 'radio' }).find((button) => (
      button.findAllByType(Text).some((text) => text.props.children === 'Sequential')
    ));
    expect(sequentialButton).toBeTruthy();

    renderer.act(() => {
      sequentialButton?.props.onPress();
    });

    expect(updateSettings).toHaveBeenCalledWith(expect.objectContaining({
      gtd: expect.objectContaining({
        defaultProjectFlowMode: 'sequential',
      }),
    }));
  });

  it('opens a picker before saving the default area from capture settings', () => {
    storeState.settings = {
      gtd: {
        defaultAreaId: null,
        taskEditor: {},
      },
      features: {
        priorities: true,
        timeEstimates: true,
      },
    };
    storeState.areas = [{
      id: 'area-work',
      name: 'Work',
      color: '#64748b',
      order: 0,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }];

    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(<GtdSettingsScreen onNavigate={vi.fn()} screen="gtd-capture" />);
    });

    expect(tree.root.findByType(Modal).props.visible).toBe(false);

    renderer.act(() => {
      tree.root.findByProps({ testID: 'default-area-picker-button' }).props.onPress();
    });

    expect(tree.root.findByType(Modal).props.visible).toBe(true);

    renderer.act(() => {
      tree.root.findByProps({ testID: 'default-area-picker-option-area-work' }).props.onPress();
    });

    expect(updateSettings).toHaveBeenCalledWith(expect.objectContaining({
      gtd: expect.objectContaining({
        defaultAreaMode: 'fixed',
        defaultAreaId: 'area-work',
      }),
    }));
    expect(tree.root.findByType(Modal).props.visible).toBe(false);
  });

  it('saves the active area mode from capture settings', () => {
    storeState.settings = {
      gtd: {
        defaultAreaId: null,
        taskEditor: {},
      },
      features: {
        priorities: true,
        timeEstimates: true,
      },
    };
    storeState.areas = [];

    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(<GtdSettingsScreen onNavigate={vi.fn()} screen="gtd-capture" />);
    });

    renderer.act(() => {
      tree.root.findByProps({ testID: 'default-area-picker-button' }).props.onPress();
    });

    renderer.act(() => {
      tree.root.findByProps({ testID: 'default-area-picker-option-__active-area__' }).props.onPress();
    });

    expect(updateSettings).toHaveBeenCalledWith(expect.objectContaining({
      gtd: expect.objectContaining({
        defaultAreaMode: 'active',
        defaultAreaId: null,
      }),
    }));
    expect(tree.root.findByType(Modal).props.visible).toBe(false);
  });

  it('saves the natural-language dates toggle from capture settings (#742)', () => {
    storeState.settings = {
      gtd: {
        taskEditor: {},
      },
      features: {
        priorities: true,
        timeEstimates: true,
      },
    };
    storeState.areas = [];

    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(<GtdSettingsScreen onNavigate={vi.fn()} screen="gtd-capture" />);
    });

    const naturalLanguageDatesRow = tree.root.findAllByType(Text).find((text) => (
      text.props.children === 'settings.naturalLanguageDates'
    ));
    expect(naturalLanguageDatesRow).toBeTruthy();

    const naturalLanguageDatesSwitch = tree.root.findAllByType(Switch).find((node) => node.props.value === true);
    expect(naturalLanguageDatesSwitch).toBeTruthy();

    renderer.act(() => {
      naturalLanguageDatesSwitch?.props.onValueChange(false);
    });

    expect(updateSettings).toHaveBeenCalledWith(expect.objectContaining({
      gtd: expect.objectContaining({
        naturalLanguageDates: false,
      }),
    }));
  });

  it('follows the search breadcrumb through the capture menu to the editable toggle', () => {
    const query = en['settings.quickAddAutoClean'];
    const match = findSettingsMenuMatch('tasks', 'Tasks & reminders', key => en[key] ?? key, query);
    const onNavigate = vi.fn();
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(<GtdSettingsScreen onNavigate={onNavigate} screen="gtd" />);
    });
    const menu = tree.root.findByProps({ testID: 'gtd-nav-capture' });
    const heading = menu.findAllByType(Text)[0].props.children;
    expect(match).toEqual({ title: query, path: `Tasks & reminders → Task behavior → ${heading}`, target: 'gtd-capture' });
    renderer.act(() => menu.props.onPress());
    expect(onNavigate).toHaveBeenCalledWith('gtd-capture');
    renderer.act(() => {
      tree.update(<GtdSettingsScreen onNavigate={onNavigate} screen={onNavigate.mock.calls[0][0]} />);
    });
    expect(tree.root.findByType(SettingsTopBar).props.title).toBe(heading);
    const control = tree.root.find(node => node.props.label === match?.title && typeof node.props.onChange === 'function');
    renderer.act(() => control.props.onChange(true));
    expect(updateSettings).toHaveBeenCalledWith({ quickAddAutoClean: true });
    renderer.act(() => tree.unmount());
  });

  it('routes GTD feature areas to sub-screens from the hub', () => {
    storeState.settings = {
      features: {
        priorities: true,
        timeEstimates: true,
        pomodoro: true,
      },
      gtd: {
        taskEditor: {},
      },
    };
    const onNavigate = vi.fn();
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(<GtdSettingsScreen onNavigate={onNavigate} screen="gtd" />);
    });

    renderer.act(() => {
      const pomodoroRow = tree.root.findByProps({ testID: 'gtd-nav-pomodoro' });
      expect(pomodoroRow.props.accessibilityRole).toBe('button');
      pomodoroRow.props.onPress();
      tree.root.findByProps({ testID: 'gtd-nav-capture' }).props.onPress();
      tree.root.findByProps({ testID: 'gtd-nav-inbox' }).props.onPress();
    });

    expect(onNavigate).toHaveBeenCalledWith('gtd-pomodoro');
    expect(onNavigate).toHaveBeenCalledWith('gtd-capture');
    expect(onNavigate).toHaveBeenCalledWith('gtd-inbox');
  });

  it('keeps the temporary manual onboarding trigger hidden by default', () => {
    let tree!: renderer.ReactTestRenderer;

    renderer.act(() => {
      tree = renderer.create(<GtdSettingsScreen onNavigate={vi.fn()} screen="gtd" />);
    });

    expect(tree.root.findAllByProps({ testID: 'mobile-onboarding-test-trigger' })).toHaveLength(0);
  });
});
