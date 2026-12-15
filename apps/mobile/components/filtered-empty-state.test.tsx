import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { describe, expect, it, vi } from 'vitest';
import { mobileUiTranslation } from '@/moe/ui-text';
import { FilteredEmptyState } from './filtered-empty-state';

vi.mock('./app-pressable', () => ({ AppPressable: 'Pressable' }));
vi.mock('@/contexts/language-context', () => ({
  useLanguage: () => ({ t: (key: string) => mobileUiTranslation(key, 'zh-Hans') }),
}));
vi.mock('@/hooks/use-theme-colors', () => ({
  useThemeColors: () => ({ tint: '#2563eb', onTint: '#ffffff' }),
}));

describe('FilteredEmptyState', () => {
  it.each([
    { area: true, local: false, message: '当前文件夹筛选隐藏了其他内容', label: '查看全部文件夹' },
    { area: false, local: true, message: '当前筛选隐藏了其他内容', label: '清除筛选' },
    { area: true, local: true, message: '当前文件夹和筛选条件隐藏了其他内容', label: '清除筛选' },
  ])('explains and resets just the relevant filters in one tap — $message', ({ area, local, message, label }) => {
    const clear = vi.fn();
    const setArea = vi.fn();
    let tree!: ReactTestRenderer;
    act(() => {
      tree = create(<FilteredEmptyState
        setAreaFilter={area ? setArea : undefined}
        clearFilters={local ? clear : undefined}
      />);
    });
    expect(tree.root.findByProps({ accessibilityLiveRegion: 'polite' }).props.children).toBe(message);
    const action = tree.root.findByProps({ accessibilityLabel: label });
    expect(action.props.style[0].minHeight).toBeGreaterThanOrEqual(44);
    expect(action.props.style[0].borderRadius).toBeGreaterThan(0);
    act(() => action.props.onPress());
    expect(clear).toHaveBeenCalledTimes(local ? 1 : 0);
    expect(setArea).toHaveBeenCalledTimes(area ? 1 : 0);
    if (area) expect(setArea).toHaveBeenCalledWith({ included: [], excluded: [] });
    act(() => tree.unmount());
  });
});
