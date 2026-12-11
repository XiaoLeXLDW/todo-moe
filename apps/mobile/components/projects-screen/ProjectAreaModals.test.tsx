import React from 'react';
import { act, create } from 'react-test-renderer';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity } from 'react-native';
import { useTaskStore, type Project } from '@mindwtr/core';
import { describe, expect, it, vi } from 'vitest';

import { ProjectAreaModals } from './ProjectAreaModals';

const keyboardInset = vi.hoisted(() => vi.fn(() => 0));
vi.mock('../../lib/use-android-keyboard-inset', () => ({ useAndroidKeyboardInset: keyboardInset }));
vi.mock('@/moe/glass/MoeGlassPanel', () => ({
  MoeGlassPanel: ({ children, ...props }: any) => React.createElement('MoeGlassPanel', props, children),
}));

type ProjectAreaModalsProps = React.ComponentProps<typeof ProjectAreaModals>;

const project = (id: string): Project => ({
  id,
  title: `Project ${id}`,
  status: 'active',
  color: '#3b82f6',
  order: 0,
  tagIds: [],
  createdAt: '2026-09-15T00:00:00.000Z',
  updatedAt: '2026-09-15T00:00:00.000Z',
});

const createProps = (overrides: Partial<ProjectAreaModalsProps> = {}): ProjectAreaModalsProps => ({
  standalone: false,
  addArea: vi.fn(),
  areaListMaxHeight: 280,
  areaUsage: new Map(),
  colors: ['#234'],
  expandedAreaColorId: null,
  newAreaColor: '#234',
  newAreaName: '',
  onCloseAreaManager: vi.fn(),
  onDeleteArea: vi.fn(),
  onSetExpandedAreaColorId: vi.fn(),
  onSetNewAreaColor: vi.fn(),
  onSetNewAreaName: vi.fn(),
  onSetSelectedProject: vi.fn(),
  onSetShowAreaManager: vi.fn(),
  onSetShowAreaPicker: vi.fn(),
  onShowToast: vi.fn(),
  overlayModalPresentation: 'overFullScreen',
  pickerCardMaxHeight: 560,
  selectedProject: null,
  showAreaManager: false,
  showAreaPicker: false,
  sortedAreas: [],
  sortAreasByColor: vi.fn(),
  sortAreasByName: vi.fn(),
  t: key => key,
  tc: { border: '#aaa', cardBg: '#fff', inputBg: '#fff', secondaryText: '#555', text: '#222', tint: '#234' },
  updateArea: vi.fn(),
  updateProject: vi.fn(),
  ...overrides,
});

describe('folder management from the lists screen', () => {
  it('brings the first folder into the name editor and saves the rename to the original store ID', async () => {
    const folders = Array.from({ length: 12 }, (_, order) => ({
      id: `area-${order}`, name: '跨城市旅行的票据与路线备忘'.repeat(6) + order, order, color: '#234',
      createdAt: '2026-09-15T00:00:00.000Z', updatedAt: '2026-09-15T00:00:00.000Z',
    }));
    const previousState = useTaskStore.getState();
    useTaskStore.setState({ _allAreas: folders });
    const focus = vi.fn(), scrollTo = vi.fn();
    const updateArea = vi.fn(previousState.updateArea);
    const props = createProps({ standalone: true, showAreaManager: true, sortedAreas: folders, updateArea });
    function Manager() {
      const [name, setName] = React.useState('');
      return <ProjectAreaModals {...props} newAreaName={name} onSetNewAreaName={setName} />;
    }
    let tree!: ReturnType<typeof create>;
    try {
      act(() => {
        tree = create(<Manager />, { createNodeMock: element => {
          if (element.type === 'TextInput') return { focus, isFocused: () => focus.mock.calls.length > 0 };
          if (element.type === 'ScrollView') return { scrollTo };
          return null;
        } });
      });
      const scroll = tree.root.findByProps({ keyboardShouldPersistTaps: 'handled' });
      const input = scroll.findByType(TextInput);
      act(() => { input.parent!.props.onLayout?.({ nativeEvent: { layout: { y: 920 } } }); });
      const edit = scroll.findByProps({ accessibilityLabel: `projects.renameArea: ${folders[0].name}` });
      act(() => { edit.props.onPress(); });
      expect(input.props.value).toBe(folders[0].name);
      expect.soft(focus).toHaveBeenCalledOnce();
      expect.soft(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ y: 920 }));
      scrollTo.mockClear();
      act(() => { scroll.props.onLayout?.({ nativeEvent: { layout: { height: 108 } } }); });
      expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ y: 920 }));
      act(() => { input.props.onChangeText('已经改名的第一个文件夹'); });
      const save = scroll.findAllByType(TouchableOpacity).find(button =>
        button.findAllByType(Text).some(text => text.props.children === 'common.save'));
      await act(async () => { await save!.props.onPress(); });
      expect(updateArea).toHaveBeenCalledExactlyOnceWith('area-0', { name: '已经改名的第一个文件夹', color: '#234' });
      const areas = useTaskStore.getState()._allAreas;
      expect(areas[0].name).toBe('已经改名的第一个文件夹');
      expect(areas.slice(1)).toEqual(folders.slice(1));
      expect(props.addArea).not.toHaveBeenCalled();
    } finally {
      if (tree) act(() => tree.unmount());
      useTaskStore.setState(previousState, true);
    }
  });

  it('keeps long folder names, editor and Save in one scroll viewport above a landscape keyboard', async () => {
    keyboardInset.mockReturnValue(180);
    const longName = '跨城市旅行的票据与路线备忘'.repeat(8);
    const addArea = vi.fn().mockResolvedValue({ id: 'new-folder' });
    const props = createProps({
      showAreaManager: true,
      standalone: true,
      pickerCardMaxHeight: 288, // 360dp landscape window
      newAreaName: longName,
      colors: ['#135', '#246', '#357', '#468', '#579', '#68A', '#79B', '#8AC'],
      sortedAreas: Array.from({ length: 8 }, (_, order) => ({
        id: String(order), name: longName + order, order,
        createdAt: '2026-09-15T00:00:00.000Z', updatedAt: '2026-09-15T00:00:00.000Z',
      })),
      addArea,
    });
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(<ProjectAreaModals {...props} />); });
    try {
      const panel = tree.root.findByProps({ active: true, cornerRadius: 14 });
      expect(StyleSheet.flatten(panel.props.style)).toMatchObject({ maxHeight: 288, flexShrink: 1 });
      const scroll = panel.findByType(ScrollView);
      expect(scroll.findByType(TextInput).props.value).toBe(longName);
      expect(scroll.findAllByType(Text).some((node) => node.props.children === longName + '7')).toBe(true);
      expect(scroll.props.keyboardShouldPersistTaps).toBe('handled');
      const overlay = tree.root.findAllByType(Pressable).find((node) =>
        StyleSheet.flatten(node.props.style)?.paddingBottom === 180);
      expect(overlay).toBeDefined();
      const frame = overlay!.findAllByType(Pressable).find((node) => StyleSheet.flatten(node.props.style)?.flexShrink === 1);
      expect(StyleSheet.flatten(frame!.props.style).maxHeight).toBe('100%');
      const save = scroll.findAllByType(TouchableOpacity).find((button) =>
        button.findAllByType(Text).some((text) => text.props.children === 'common.save'));
      expect(save?.props.disabled).toBe(false);
      await act(async () => { await save!.props.onPress(); });
      expect(addArea).toHaveBeenCalledExactlyOnceWith(longName, { color: '#234' });
    } finally {
      act(() => tree.unmount());
      keyboardInset.mockReturnValue(0);
    }
  });

  it('does not crowd inactive sort controls into an empty folder manager header', () => {
    let tree!: ReturnType<typeof create>;
    act(() => {
      tree = create(<ProjectAreaModals {...createProps({
        standalone: true,
        showAreaManager: true,
        sortedAreas: [],
      })} />);
    });

    expect(tree.root.findAllByType(Text).some(node => node.props.children === 'projects.sortByName')).toBe(false);
    expect(tree.root.findAllByType(Text).some(node => node.props.children === 'projects.sortByColor')).toBe(false);
    expect(tree.root.findAllByType(Text).some(node => node.props.children === 'projects.noArea')).toBe(true);
    act(() => tree.unmount());
  });

  it('allows standalone creation and keeps the typed name and manager open when creation fails', async () => {
    const addArea = vi.fn().mockResolvedValue(null);
    const onClose = vi.fn(), setName = vi.fn();
    const props = createProps({
      standalone: true,
      addArea,
      newAreaName: '旅行准备',
      onCloseAreaManager: onClose,
      onSetNewAreaName: setName,
      showAreaManager: true,
    });
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(<ProjectAreaModals {...props} />); });
    const save = tree.root.find(node => typeof node.props.onPress === 'function'
      && node.props.children?.props?.children === 'common.save');
    await act(async () => { await save.props.onPress(); });
    expect(addArea).toHaveBeenCalledWith('旅行准备', { color: '#234' });
    expect(onClose).not.toHaveBeenCalled();
    expect(setName).not.toHaveBeenCalledWith('');
    expect(tree.root.find(node => node.props.value === '旅行准备')).toBeTruthy();
    expect(tree.root.findAllByType('MoeGlassPanel' as any).some(node => node.props.active === true)).toBe(true);
    act(() => tree.unmount());
  });

  it.each(['another project opens', 'the same project picker reopens'] as const)(
    'does not publish or close a delayed area selection after %s',
    async (transition) => {
      const projectA = project('project-a');
      const projectB = project('project-b');
      const previousProjects = useTaskStore.getState()._allProjects;
      useTaskStore.setState({ _allProjects: [projectA, projectB] });
      let finishWrite!: (value: unknown) => void;
      const updateProject = vi.fn(() => new Promise<unknown>((resolve) => { finishWrite = resolve; }));
      const onSetSelectedProject = vi.fn();
      const onSetShowAreaPicker = vi.fn();
      const props = createProps({
        onSetSelectedProject,
        onSetShowAreaPicker,
        selectedProject: projectA,
        showAreaPicker: true,
        sortedAreas: [{
          id: 'area-2',
          name: 'Folder 2',
          order: 0,
          createdAt: '2026-09-15T00:00:00.000Z',
          updatedAt: '2026-09-15T00:00:00.000Z',
        }],
        updateProject,
      });
      let tree!: ReturnType<typeof create>;
      try {
        act(() => { tree = create(<ProjectAreaModals {...props} />); });
        const areaRow = tree.root.findAllByType(TouchableOpacity).find(node => (
          node.findAllByType(Text).some(text => text.props.children === 'Folder 2')
        ));
        expect(areaRow).toBeTruthy();
        let selection!: Promise<void>;
        act(() => { selection = areaRow!.props.onPress(); });
        expect(updateProject).toHaveBeenCalledWith(projectA.id, { areaId: 'area-2' });

        if (transition === 'another project opens') {
          act(() => { tree.update(<ProjectAreaModals {...props} selectedProject={projectB} />); });
        } else {
          act(() => { tree.update(<ProjectAreaModals {...props} showAreaPicker={false} />); });
          act(() => { tree.update(<ProjectAreaModals {...props} />); });
        }
        await act(async () => { finishWrite({ success: true }); await selection; });

        expect(onSetSelectedProject).not.toHaveBeenCalled();
        expect(onSetShowAreaPicker).not.toHaveBeenCalledWith(false);
      } finally {
        if (tree!) act(() => tree.unmount());
        useTaskStore.setState({ _allProjects: previousProjects });
      }
    }
  );
});
