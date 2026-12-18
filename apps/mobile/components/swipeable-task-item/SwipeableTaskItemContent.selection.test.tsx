import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { describe, expect, it, vi } from 'vitest';

import { AppPressable } from '../app-pressable';
import { MoeCheckButton, MoeSelectionIndicator } from '@/moe/MoeCheckButton';
import { MoeChecklistItem } from '@/moe/MoeChecklistItem';
import { customTheme, mixColor } from '@/moe/themes';
import { SwipeableTaskItemContent } from './SwipeableTaskItemContent';

vi.mock('@/moe/preferences', () => ({ useMoePreferences: () => ({ motion: 'standard' }) }));
vi.mock('@/hooks/use-reduced-motion', () => ({ useReducedMotion: () => false }));
vi.mock('@/hooks/use-theme-tokens', () => ({ useThemeTokens: () => ({ isMaterial: false }) }));
vi.mock('@/contexts/theme-context', () => ({ ThemeContext: React.createContext(null) }));
vi.mock('../markdown-text', () => ({ MarkdownInlineText: () => null }));
vi.mock('@/moe/MoeCompletionRow', () => ({ MoeCompletionTitle: Text }));

type Props = React.ComponentProps<typeof SwipeableTaskItemContent>;
const tc = customTheme('#6750A4', true);
const base: Props = {
  accessibilityActions: [], accessibilityHint: '', accessibilityLabel: 'Task', areas: [], canShowFocusToggle: true,
  dateLabels: { startLabel: null, dueLabel: null, dueAt: null, startAfterDue: false },
  checklistProgress: null, hideChecklistProgress: true, hideContexts: false, hideProjectMeta: true, hideStatusBadge: false,
  hideDetails: true, statusBadgeAsIcon: true, isDark: true, isHighlighted: false, isMultiSelected: false, showFocusHighlight: true,
  language: 'en', localChecklist: [], onAccessibilityAction: vi.fn(), onLongPress: vi.fn(), onOpenStatusMenu: vi.fn(),
  onPress: vi.fn(), onComplete: vi.fn(), onEditChecklist: vi.fn(), onToggleChecklist: vi.fn(), onToggleChecklistItem: vi.fn(),
  onToggleFocus: vi.fn(), projects: [], sectionById: new Map(), selectable: true, selectionMode: false, showChecklist: false,
  showTaskAge: false, t: key => key,
  task: { id: 'anchor', title: 'Long task title that wraps', status: 'inbox', tags: [], contexts: [], createdAt: '2026-01-01', updatedAt: '2026-01-01' }, tc,
};

describe('task row selection geometry', () => {
  it('registers layout at the old height before committing the first expanded or collapsed child set', () => {
    vi.useFakeTimers();
    const commits: [boolean, number][] = [];
    let tree!: ReactTestRenderer;
    function observe() {
      const card = tree.root.findByType(AppPressable);
      commits.push([Boolean(card.props.layout), card.findAllByType(MoeChecklistItem).length]);
    }
    const render = (expanded: boolean) => (
      <React.Profiler id="row" onRender={observe}>
        <SwipeableTaskItemContent {...base} showChecklist={expanded}
          checklistProgress={{ completed: 0, total: 1, percent: 0 }}
          localChecklist={[{ id: 'step', title: 'Build', isCompleted: false }]} />
      </React.Profiler>
    );
    try {
      act(() => { tree = create(render(false)); });
      act(() => tree.update(render(true)));
      expect(commits.slice(0, 3)).toEqual([[false, 0], [true, 0], [true, 1]]);
      act(() => { vi.advanceTimersByTime(250); });
      commits.length = 0;
      act(() => tree.update(render(false)));
      expect(commits.slice(0, 2)).toEqual([[true, 1], [true, 0]]);
    } finally {
      act(() => tree.unmount());
      vi.useRealTimers();
    }
  });

  it('reveals checklist contents by changing only the card height, leaving list positioning to the cell', () => {
    const props = { ...base, checklistProgress: { completed: 0, total: 1, percent: 0 },
      localChecklist: [{ id: 'step', title: 'Build', isCompleted: false }] };
    let tree!: ReactTestRenderer;
    act(() => { tree = create(<SwipeableTaskItemContent {...props} />); });
    const card = () => tree.root.findByType(AppPressable);
    expect(card().props.layout).toBeUndefined();
    act(() => tree.update(<SwipeableTaskItemContent {...props} showChecklist />));
    expect(StyleSheet.flatten(card().props.style).overflow).toBe('hidden');
    const animation = card().props.layout({ currentHeight: 74, targetHeight: 181 });
    expect(animation.initialValues).toEqual({ height: 74 });
    expect(animation.animations).toEqual({ height: 181 });
    act(() => tree.update(<SwipeableTaskItemContent {...props} />));
    expect(card().props.layout({ currentHeight: 181, targetHeight: 74 }).animations).toEqual({ height: 74 });
    act(() => tree.update(<SwipeableTaskItemContent {...props} selectionMode />));
    expect(card().props.layout).toBeUndefined();
    act(() => tree.unmount());
  });

  it('detaches after the transition, and never animates the initial expansion of a restored row', () => {
    vi.useFakeTimers();
    const props = { ...base, checklistProgress: { completed: 0, total: 1, percent: 0 },
      localChecklist: [{ id: 'step', title: 'Build', isCompleted: false }] };
    let tree!: ReactTestRenderer;
    try {
      act(() => { tree = create(<SwipeableTaskItemContent {...props} showChecklist />); });
      const card = () => tree.root.findByType(AppPressable);
      expect(card().props.layout).toBeUndefined();
      act(() => tree.update(<SwipeableTaskItemContent {...props} />));
      expect(card().props.layout).toBeTypeOf('function');
      act(() => { vi.advanceTimersByTime(250); });
      expect(card().props.layout).toBeUndefined();
    } finally {
      act(() => tree.unmount());
      vi.useRealTimers();
    }
  });

  it('keeps identical card borders, check targets, title and trailing-button slots through every highlight state', () => {
    let tree!: ReactTestRenderer;
    act(() => { tree = create(<SwipeableTaskItemContent {...base} />); });
    const card = () => tree.root.findByType(AppPressable);
    const status = () => tree.root.findByProps({ accessibilityLabel: 'Change status. Current status: status.inbox' });
    const focus = () => tree.root.find(node => ['agenda.addToFocus', 'agenda.removeFromFocus'].includes(node.props.accessibilityLabel));
    const checkTarget = tree.root.findByType(MoeCheckButton).findByType(Pressable).props.style;
    expect(checkTarget).toMatchObject({ width: 48, minHeight: 48, marginLeft: -10, marginRight: 2 });
    const statusSlot = StyleSheet.flatten(status().props.style);
    const focusSlot = StyleSheet.flatten(focus().props.style);
    const titleSlot = StyleSheet.flatten(tree.root.findByProps({ children: base.task.title }).props.style);
    for (const mode of [
      {}, { isHighlighted: true }, { task: { ...base.task, isFocusedToday: true } },
      { selectionMode: true }, { selectionMode: true, isMultiSelected: true }, {},
    ]) {
      act(() => tree.update(<SwipeableTaskItemContent {...base} {...mode} />));
      const style = StyleSheet.flatten(card().props.style);
      expect(style.borderWidth).toBe(1);
      expect(style.borderRadius).toBe(18);
      expect(card().props.scaleOnPress).toBe(!mode.selectionMode);
      expect(card().props.unstable_pressDelay).toBe(0);
      expect(card().props.cancelOnDrag).toBe(true);
      expect(status().props.unstable_pressDelay).toBe(0);
      expect(focus().props.unstable_pressDelay).toBe(0);
      expect(StyleSheet.flatten(tree.root.findByProps({ children: base.task.title }).props.style)).toEqual(titleSlot);
      expect(StyleSheet.flatten(status().props.style)).toMatchObject(statusSlot);
      if (mode.isHighlighted || mode.task?.isFocusedToday || mode.isMultiSelected) {
        expect(style).toMatchObject({ borderColor: tc.tint, backgroundColor: mixColor(tc.taskItemBg, tc.tint, 0.14) });
      }
      if (mode.selectionMode) {
        const indicator = tree.root.findByType(MoeSelectionIndicator);
        expect(indicator.findAllByType(View)[0].props.style).toEqual(checkTarget);
        expect(indicator.findAll(node => node.props.style?.width === 24 && node.props.style?.height === 24).length).toBeGreaterThan(0);
        expect(indicator.findAll(node => StyleSheet.flatten(node.props.style)?.borderRadius === 9).length).toBeGreaterThan(0);
        expect(status().props.pointerEvents).toBe('none');
        expect(StyleSheet.flatten(focus().props.style)).toEqual({ ...focusSlot, opacity: 0 });
      }
    }
    act(() => tree.unmount());
  });

  it('reserves the same leading slot on selectable reference rows before the indicator is shown', () => {
    const props = { ...base, task: { ...base.task, status: 'reference' as const } };
    let tree!: ReactTestRenderer;
    act(() => { tree = create(<SwipeableTaskItemContent {...props} />); });
    const indicator = () => tree.root.findByType(MoeSelectionIndicator);
    expect(indicator().props.visible).toBe(false);
    const target = indicator().findAllByType(View)[0].props.style;
    act(() => tree.update(<SwipeableTaskItemContent {...props} selectionMode isMultiSelected />));
    expect(indicator().props.visible).toBe(true);
    expect(indicator().findAllByType(View)[0].props.style).toBe(target);
    act(() => tree.unmount());
  });
});
