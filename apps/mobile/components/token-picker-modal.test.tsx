import React from 'react';
import { Keyboard, Platform, Pressable, ScrollView, Text, TextInput } from 'react-native';
import { act, create } from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { TokenPickerModal } from './token-picker-modal';

vi.mock('../hooks/use-theme-tokens', () => ({ useThemeTokens: () => ({ isMaterial: false }) }));

vi.mock('../contexts/language-context', () => ({
  useLanguage: () => ({ t: (key: string) => key }),
}));

vi.mock('../hooks/use-theme-colors', () => ({
  useThemeColors: () => ({
    bg: '#000',
    cardBg: '#111',
    inputBg: '#222',
    border: '#333',
    text: '#fff',
    secondaryText: '#aaa',
    tint: '#4af',
    onTint: '#000',
    filterBg: '#444',
  }),
}));

const originalPlatformOs = Platform.OS;

const setPlatform = (os: typeof Platform.OS) => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: os });
};

const flattenStyle = (style: unknown): Record<string, any> => {
  if (Array.isArray(style)) {
    return style.reduce<Record<string, any>>((acc, item) => Object.assign(acc, flattenStyle(item)), {});
  }
  return style && typeof style === 'object' ? (style as Record<string, any>) : {};
};

afterEach(() => {
  setPlatform(originalPlatformOs);
  vi.restoreAllMocks();
});

describe('TokenPickerModal', () => {
  it('allows the first tap after filtering to select a token and saves the chosen values', () => {
    const onConfirm = vi.fn();
    let tree!: ReturnType<typeof create>;
    act(() => {
      tree = create(<TokenPickerModal visible multiSelect title="Pick" tokens={['@家', '@工作']}
        onConfirm={onConfirm} onClose={vi.fn()} />);
    });
    const button = (label: string) => tree.root.findAllByType(Pressable).find(node =>
      node.props.accessibilityRole === 'button' && node.findAllByType(Text).some(item => item.props.children === label))!;
    act(() => tree.root.findByType(TextInput).props.onChangeText('工'));
    expect(tree.root.findByType(ScrollView).props.keyboardShouldPersistTaps).toBe('handled');
    act(() => button('@工作').props.onPress());
    expect(button('@工作').props.accessibilityState.selected).toBe(true);
    act(() => button('common.save').props.onPress());
    expect(onConfirm).toHaveBeenCalledExactlyOnceWith(['@工作']);
    act(() => tree.unmount());
  });

  it('lifts the centered card above the Android keyboard by the measured inset', () => {
    setPlatform('android');
    const listeners = new Map<string, (event?: any) => void>();
    vi.spyOn(Keyboard, 'addListener').mockImplementation((event: string, cb: any) => {
      listeners.set(event, cb);
      return { remove: vi.fn() } as any;
    });

    let tree!: ReturnType<typeof create>;
    act(() => {
      tree = create(
        <TokenPickerModal
          visible
          title="Pick"
          tokens={['@home', '@work']}
          onConfirm={vi.fn()}
          onClose={vi.fn()}
        />,
      );
    });

    // The dimmed overlay is the outermost Pressable inside the modal.
    const overlay = tree.root.findAllByType(Pressable)[0];
    expect(flattenStyle(overlay.props.style).paddingBottom).toBeUndefined();

    act(() => {
      listeners.get('keyboardDidShow')?.({ endCoordinates: { height: 300 } });
    });
    expect(flattenStyle(tree.root.findAllByType(Pressable)[0].props.style).paddingBottom).toBe(300);

    act(() => {
      listeners.get('keyboardDidHide')?.();
    });
    expect(flattenStyle(tree.root.findAllByType(Pressable)[0].props.style).paddingBottom).toBeUndefined();
  });
});
