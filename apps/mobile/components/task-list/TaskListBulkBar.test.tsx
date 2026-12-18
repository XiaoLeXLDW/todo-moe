import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { StyleSheet } from 'react-native';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AppPressable } from '@/components/app-pressable';
import { getBulkMoveStatusOptions, TaskListBulkBar } from './TaskListBulkBar';
import { MoeSelectionChromeProvider, MoeSelectionRouteContext, useTabHasSelection } from '@/moe/MoeSelectionChrome';

const controls = vi.hoisted(() => ({ reduced: false }));
vi.mock('@/hooks/use-reduced-motion', () => ({ useReducedMotion: () => controls.reduced }));
vi.mock('@/moe/preferences', () => ({ useMoePreferences: () => ({ motion: 'standard' }) }));
vi.mock('@/moe/glass/MoeGlassPanel', () => ({
  MoeGlassPanel: (props: any) => React.createElement('GlassPanel', props, props.children),
}));
vi.mock('@/contexts/language-context', () => ({ useLanguage: () => ({ language: 'en' }) }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ left: 0, right: 0, bottom: 26 }) }));
vi.mock('@/hooks/use-theme-colors', () => ({ useThemeColors: () => ({ tint: '#2563eb', onTint: '#fff' }) }));
vi.mock('@/hooks/use-theme-tokens', () => ({
  useThemeTokens: () => ({ isMaterial: false, roles: null, shape: { large: 16 } }),
}));

const themeColors = {
  border: '#d1d5db',
  cardBg: '#ffffff',
  filterBg: '#f3f4f6',
  onTint: '#ffffff',
  secondaryText: '#6b7280',
  text: '#111827',
  tint: '#2563eb',
};

const t = (key: string) => ({
  'bulk.addTag': 'Add tag',
  'bulk.delete': 'Delete',
  'common.delete': 'Delete',
  'bulk.exitSelect': 'Done',
  'bulk.moveTo': 'Move to',
  'bulk.selectRange': 'Range',
  'bulk.selectRangeActive': 'Pick end',
  'bulk.selected': 'selected',
  'common.loading': 'Loading',
  'status.archived': 'Archived',
  'status.done': 'Done',
  'status.inbox': 'Inbox',
  'status.next': 'Next',
  'status.reference': 'Reference',
  'status.someday': 'Someday',
  'status.waiting': 'Waiting',
}[key] ?? key);

type Props = React.ComponentProps<typeof TaskListBulkBar>;
const makeProps = (overrides: Partial<Props> = {}): Props => ({
  bulkActionLabel: '', bulkActionLoading: false, hasSelection: true, rangeSelectMode: false, selectedCount: 2,
  handleBatchDelete: vi.fn(), handleBatchMove: vi.fn(), onExitSelectionMode: vi.fn(), onOpenTagModal: vi.fn(),
  onToggleRangeSelectMode: vi.fn(), t, themeColors, ...overrides,
});
let tree: ReactTestRenderer;
const render = (props: Props) => { act(() => { tree = create(<TaskListBulkBar {...props} />); }); };
const buttons = () => tree.root.findAllByType(AppPressable);
const button = (label: string) => buttons().find(node => node.props.accessibilityLabel === label)!;
afterEach(() => { if (tree) act(() => tree.unmount()); controls.reduced = false; });

describe('TaskListBulkBar', () => {
  it('offers Archived only when moving completed tasks', () => {
    expect(getBulkMoveStatusOptions('done')).toEqual(['inbox', 'next', 'waiting', 'someday', 'reference', 'archived']);
    expect(getBulkMoveStatusOptions('next')).not.toContain('archived');
  });

  it('floats above the safe area and reports its clearance without taking list space', () => {
    const onClearanceChange = vi.fn();
    render(makeProps({ onClearanceChange }));
    const dock = tree.root.findByProps({ testID: 'task-list-bulk-dock' });
    expect(StyleSheet.flatten(dock.props.style)).toMatchObject({ position: 'absolute', bottom: 26, left: 12, right: 12 });
    expect(tree.root.findByType('GlassPanel' as never).props.cornerRadius).toBe(28);
    expect(dock.props.entering().animations.transform).toEqual([{ translateY: 0 }]);
    expect(dock.props.exiting().initialValues.transform).toEqual([{ translateY: 0 }]);
    act(() => dock.props.onLayout({ nativeEvent: { layout: { height: 151.2 } } }));
    expect(onClearanceChange).toHaveBeenCalledWith(186);
    controls.reduced = true;
    act(() => tree.update(<TaskListBulkBar {...makeProps({ insideSafeArea: true })} />));
    const quiet = tree.root.findByProps({ testID: 'task-list-bulk-dock' });
    expect(StyleSheet.flatten(quiet.props.style)?.bottom).toBe(8);
    expect(quiet.props.entering).toBeUndefined();
    expect(quiet.props.exiting).toBeUndefined();
  });

  it('keeps all batch, range and exit callbacks reachable with their existing labels', () => {
    const props = makeProps({ onOpenOrganize: vi.fn(), onOpenRemoveTagPicker: vi.fn(), canRemoveTags: true });
    render(props);
    const range = button('Range');
    expect(range.props.testID).toBe('task-list-range-select-toggle');
    expect(range.props.accessibilityState.selected).toBe(false);
    for (const [label, action] of [
      ['Bulk organize', props.onOpenOrganize], ['Add tag', props.onOpenTagModal], ['Remove tag', props.onOpenRemoveTagPicker],
      ['Delete', props.handleBatchDelete], ['Range', props.onToggleRangeSelectMode], ['Done', props.onExitSelectionMode],
    ] as const) {
      act(() => button(label).props.onPress());
      expect(action).toHaveBeenCalledOnce();
    }
    for (const status of getBulkMoveStatusOptions()) {
      act(() => button(`Move to ${t(`status.${status}`)}`).props.onPress());
      expect(props.handleBatchMove).toHaveBeenLastCalledWith(status);
    }
    act(() => tree.update(<TaskListBulkBar {...props} rangeSelectMode canRemoveTags={false} />));
    expect(button('Pick end').props.accessibilityState.selected).toBe(true);
    expect(button('Remove tag').props.disabled).toBe(true);
    act(() => tree.update(<TaskListBulkBar {...props} bulkActionLoading />));
    expect(buttons().every(node => node.props.disabled)).toBe(true);
  });

  it('renders requested statuses in order without adding hidden statuses', () => {
    render(makeProps({ statusOptions: ['next', 'done', 'reference'] }));
    expect(buttons().map(node => node.props.accessibilityLabel).filter((label: string) => label.startsWith('Move to'))).toEqual([
      'Move to Next', 'Move to Done', 'Move to Reference',
    ]);
  });

  it('keeps each dock scoped to its mounted route and releases nested owners independently', () => {
    function TabProbe({ route }: { route: string }) {
      return React.createElement('TabProbe', { route, hidden: useTabHasSelection(route) });
    }
    const renderRoutes = (inboxDocks: number) => (
      <MoeSelectionChromeProvider>
        <MoeSelectionRouteContext.Provider value="inbox">
          {Array.from({ length: inboxDocks }, (_, index) => <TaskListBulkBar key={index} {...makeProps()} />)}
        </MoeSelectionRouteContext.Provider>
        <MoeSelectionRouteContext.Provider value="projects"><TaskListBulkBar {...makeProps()} /></MoeSelectionRouteContext.Provider>
        <TabProbe route="inbox" /><TabProbe route="projects" /><TabProbe route="focus" />
      </MoeSelectionChromeProvider>
    );
    act(() => { tree = create(renderRoutes(2)); });
    const hidden = () => tree.root.findAllByType('TabProbe' as never).map(node => node.props.hidden);
    expect(hidden()).toEqual([true, true, false]);
    act(() => tree.update(renderRoutes(1)));
    expect(hidden()).toEqual([true, true, false]);
    act(() => tree.update(renderRoutes(0)));
    expect(hidden()).toEqual([false, true, false]);
  });
});
