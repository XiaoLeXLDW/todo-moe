import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import renderer from 'react-test-renderer';
import { Text, TouchableOpacity, View } from 'react-native';
import { flushPendingSave, getStorageAdapter, resetForTests, setStorageAdapter, useTaskStore, type AppData, type Task } from '@mindwtr/core';

import { PersistenceFailureBanner, PersistenceFailureBannerView } from './persistence-failure-banner';

vi.mock('lucide-react-native', () => ({
  AlertTriangle: () => null,
}));

vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children, ...props }: { children: React.ReactNode }) =>
    React.createElement('SafeAreaView', props, children),
}));

vi.mock('@/contexts/language-context', () => ({
  useLanguage: () => ({ t: (key: string) => ({
    'persistence.failureMessage': 'Your latest changes could not be saved. Keep Mindwtr open and try again.',
    'errorBoundary.retry': 'Try again',
    'persistence.retrying': 'Saving…',
  } as Record<string, string>)[key] ?? key }),
}));

vi.mock('@/hooks/use-theme-colors', () => ({
  useThemeColors: () => ({
    cardBg: '#fff', text: '#111', secondaryText: '#555', border: '#ddd', danger: '#c00', tint: '#06c',
  }),
}));

const failure = {
  message: 'Failed to save data: secret native detail',
  failedAt: '2026-08-09T12:00:00.000Z',
  retrying: false,
};

describe('PersistenceFailureBannerView', () => {
  it('announces a generic recoverable failure without exposing diagnostics', () => {
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(<PersistenceFailureBannerView failure={failure} onRetry={vi.fn()} />);
    });

    const alert = tree.root.findAllByType(View).find((view) => view.props.accessibilityRole === 'alert');
    expect(alert?.props.accessibilityLiveRegion).toBe('assertive');
    expect(tree.root.findAllByType(Text).map((node) => node.props.children).join(' ')).toContain(
      'Your latest changes could not be saved',
    );
    expect(JSON.stringify(tree.toJSON())).not.toContain('secret native detail');
  });

  it('disables repeated retries while one is running', () => {
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(
        <PersistenceFailureBannerView failure={{ ...failure, retrying: true }} onRetry={vi.fn()} />,
      );
    });

    const retry = tree.root.findByType(TouchableOpacity);
    expect(retry.props.disabled).toBe(true);
    expect(retry.props.accessibilityState).toEqual({ busy: true, disabled: true });
  });

  it('lets the user read and dismiss only the current recovery draft', () => {
    const before = useTaskStore.getState();
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      useTaskStore.setState({ recoveryConflictDrafts: [
        { id: 'X', title: 'Local wording' }, { id: 'Z', title: 'Another edit' },
      ] });
      renderer.act(() => { tree = renderer.create(<PersistenceFailureBanner />); });
      const message = () => tree!.root.findAllByType(Text).map((node) => node.props.children).flat();
      expect(message()).toContain('storage.editConflict');
      expect(message()).toContain('Local wording');
      expect(message()).not.toContain('Another edit');
      renderer.act(() => tree!.root.findByType(TouchableOpacity).props.onPress());
      expect(message()).toContain('Another edit');
      renderer.act(() => tree!.root.findByType(TouchableOpacity).props.onPress());
      expect(tree!.toJSON()).toBeNull();
    } finally {
      renderer.act(() => tree?.unmount());
      useTaskStore.setState(before, true);
    }
  });
});

describe('final checklist item persistence', () => {
  it.each(['before retry', 'after retry'] as const)('reloads a consistent recurring checklist %s', async (restart) => {
    const initialState = useTaskStore.getState();
    const initialAdapter = getStorageAdapter();
    const parent: Task = {
      id: 'weekly-list', title: 'Weekly list', status: 'next', taskMode: 'task', recurrence: 'weekly',
      contexts: [], tags: [], createdAt: '2026-01-01T09:00:00.000Z', updatedAt: '2026-01-01T09:00:00.000Z',
      checklist: [
        { id: 'one', title: 'One', isCompleted: true },
        { id: 'two', title: 'Two', isCompleted: false },
      ],
    };
    let disk: AppData = { tasks: [parent], projects: [], sections: [], areas: [], settings: { deviceId: 'local' } };
    let canSave = false;
    let retryWrites = 0;
    let finishRetry!: () => void;
    const retryGate = new Promise<void>((resolve) => { finishRetry = resolve; });
    setStorageAdapter({
      getData: async () => structuredClone(disk),
      saveData: async (snapshot) => {
        if (!canSave) {
          await new Promise<void>((resolve) => setTimeout(resolve, 10));
          throw new Error('disk full');
        }
        retryWrites += 1;
        await retryGate;
        disk = structuredClone(snapshot);
      },
    });
    vi.useFakeTimers();
    let tree: renderer.ReactTestRenderer | undefined;
    try {
      useTaskStore.setState({ _allTasks: [parent], settings: disk.settings });
      await renderer.act(async () => {
        tree = renderer.create(<PersistenceFailureBanner />);
      });
      const banner = tree!;
      const getAlert = () => banner.root.findAllByType(View).find((view) => view.props.accessibilityRole === 'alert');
      // This is the single patch sent by the row when the last box is checked.
      const result = await useTaskStore.getState().updateTask(parent.id, {
        status: 'done', checklist: parent.checklist!.map((item) => ({ ...item, isCompleted: true })),
      });
      expect(result.success).toBe(true);
      const successor = useTaskStore.getState().tasks.find((task) => task.id !== parent.id)!;
      expect(successor.checklist?.map((item) => item.isCompleted)).toEqual([false, false]);
      expect(useTaskStore.getState()._tasksById.get(parent.id)?.status).toBe('done');
      expect(disk.tasks.map((task) => task.status)).toEqual(['next']);
      expect(getAlert()).toBeUndefined();

      await renderer.act(async () => { await vi.advanceTimersByTimeAsync(4_000); });
      expect(getAlert()?.props.accessibilityLiveRegion).toBe('assertive');
      expect(banner.root.findByType(TouchableOpacity).props.disabled).toBe(false);
      if (restart === 'after retry') {
        canSave = true;
        await renderer.act(async () => {
          const pressRetry = banner.root.findByType(TouchableOpacity).props.onPress;
          pressRetry();
          pressRetry();
        });
        expect(banner.root.findByType(TouchableOpacity).props.disabled).toBe(true);
        await renderer.act(async () => {
          finishRetry();
          await flushPendingSave();
        });
        expect(getAlert()).toBeUndefined();
        expect(retryWrites).toBe(1);
      }

      await renderer.act(async () => { banner.unmount(); });
      tree = undefined;
      resetForTests();
      useTaskStore.setState(initialState, true);
      await useTaskStore.getState().fetchData();
      const reloaded = useTaskStore.getState();
      const restored = reloaded._tasksById.get(parent.id)!;
      expect(reloaded.error).toBeNull();
      if (restart === 'before retry') {
        expect(reloaded.tasks.map((task) => task.id)).toEqual([parent.id]);
        expect(restored.status).toBe('next');
        expect(restored.checklist?.map((item) => item.isCompleted)).toEqual([true, false]);
      } else {
        expect(reloaded.tasks.map((task) => task.id).sort()).toEqual([parent.id, successor.id].sort());
        expect(restored.status).toBe('done');
        expect(restored.checklist?.map((item) => item.isCompleted)).toEqual([true, true]);
        const next = reloaded._tasksById.get(successor.id)!;
        expect(next.status).toBe('next');
        expect(next.checklist?.map((item) => item.isCompleted)).toEqual([false, false]);
      }
    } finally {
      if (tree) await renderer.act(async () => { tree!.unmount(); });
      canSave = true;
      finishRetry();
      await flushPendingSave();
      resetForTests();
      setStorageAdapter(initialAdapter);
      useTaskStore.setState(initialState, true);
      vi.useRealTimers();
    }
  });
});
