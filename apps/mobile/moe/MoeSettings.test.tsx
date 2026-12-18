import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Check } from 'lucide-react-native';
import { MoeAppearanceSettings, MoeMotionSettings } from './MoeSettings';
import { findSettingsMenuMatch } from '../components/settings/settings.constants';
import { getMoePreferences, setMoePreferences } from './preferences';
const mocks = vi.hoisted(() => ({ setItem: vi.fn(), getItem: vi.fn().mockResolvedValue(null), haptic: vi.fn() }));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: mocks }));
vi.mock('react-native-safe-area-context', () => ({ SafeAreaView: (props: any) => React.createElement('SafeAreaView', props, props.children), useSafeAreaInsets: () => ({ top: 0, bottom: 24, left: 0, right: 0 }) }));
vi.mock('../contexts/language-context', () => ({ useLanguage: () => ({ language: 'zh' }) }));
vi.mock('../contexts/theme-context', () => ({ useTheme: () => ({ isDark: false }) }));
vi.mock('../hooks/use-theme-colors', () => ({ useThemeColors: () => ({ bg: '#fff', cardBg: '#fff', text: '#111', secondaryText: '#444', tint: '#234', onTint: '#fff', inputBg: '#eee', border: '#aaa', danger: '#b22' }) }));
vi.mock('./system-palette', () => ({ useSystemPalette: () => ({ supported: false }) }));
vi.mock('./glass/GlassSurface', () => ({ glassCapabilities: () => ({ liquid: false }) }));
vi.mock('../components/settings/settings.shell', () => ({ SettingsTopBar: (props: any) => React.createElement('Text', null, props.title) }));
vi.mock('./MoeMotionPreview', () => ({ MoeMotionPreview: () => React.createElement('Preview') }));
vi.mock('./haptics', () => ({ moeHaptic: mocks.haptic }));
let tree: ReactTestRenderer;
const buttons = () => tree.root.findAll((node) => String(node.type) === 'Pressable');
const textOf = (node: any): string => typeof node === 'string' ? node : (node.children ?? []).map(textOf).join('');
beforeEach(async () => { mocks.haptic.mockClear(); mocks.setItem.mockReset().mockResolvedValue(undefined); await setMoePreferences({ appearance: 'system', colorSource: 'dynamic', customColor: '#6750A4', glass: 'liquid', motion: 'lively', haptics: 'crisp', celebration: true, nextActionPrompt: true }); });
afterEach(() => { if (tree) act(() => tree.unmount()); });
describe('single appearance and motion pages', () => {
  it('finds the actual glass and custom accent controls from Chinese settings search', async () => {
    await act(async () => { tree = create(<MoeAppearanceSettings />); });
    const search = (query: string) => findSettingsMenuMatch('appearance', '外观', key => key, query, 'zh');
    const crystal = search('晶体');
    expect(crystal?.title).toBe('晶体');
    expect(buttons().some(node => textOf(node) === crystal!.title)).toBe(true);
    await act(async () => { buttons().find(node => textOf(node) === '自定义颜色')!.props.onPress(); });
    const accent = search('主色');
    expect(accent?.title).toContain('主色');
    expect(tree.root.findAll(node =>
      node.props.accessibilityLabel === accent!.title || node.props.children === accent!.title).length).toBeGreaterThan(0);
  });
  it('changes mode independently from custom color and removes family choices', async () => {
    await act(async () => { tree = create(<MoeAppearanceSettings />); });
    await act(async () => { buttons().find((node) => textOf(node) === '深色')!.props.onPress(); });
    expect(getMoePreferences()).toMatchObject({ appearance: 'dark', followSystem: false, colorSource: 'dynamic' });
    expect(JSON.stringify(tree.toJSON())).not.toContain('家族色');
    await act(async () => { buttons().find((node) => textOf(node) === '自定义颜色')!.props.onPress(); });
    const input = tree.root.findAll((node) => String(node.type) === 'TextInput')[0];
    act(() => input.props.onChangeText('#invalid'));
    expect(buttons().find((node) => textOf(node) === '应用颜色')!.props.disabled).toBe(true);
    act(() => input.props.onChangeText('#FFCC00'));
    await act(async () => { buttons().find((node) => textOf(node) === '应用颜色')!.props.onPress(); });
    expect(getMoePreferences()).toMatchObject({ appearance: 'dark', customColor: '#FFCC00', colorSource: 'custom' });
  });
  it('previews preset and tone changes until apply and counts the bottom inset once', async () => {
    await act(async () => { tree = create(<MoeAppearanceSettings />); });
    await act(async () => { buttons().find(node => textOf(node) === '自定义颜色')!.props.onPress(); });
    const swatch = () => buttons().find(node => node.props.accessibilityLabel === '主色 #365DB5')!;
    act(() => swatch().props.onPress());
    expect(swatch().props.accessibilityState.selected).toBe(true);
    const tone = () => buttons().find(node => node.props.accessibilityLabel?.startsWith('色阶 '))!;
    act(() => tone().props.onPress());
    expect(tone().props.accessibilityState.selected).toBe(true);
    expect(swatch().props.accessibilityState.selected).toBe(false);
    expect(getMoePreferences().customColor).toBe('#6750A4');
    act(() => swatch().props.onPress());
    await act(async () => { buttons().find(node => textOf(node) === '应用颜色')!.props.onPress(); });
    expect(getMoePreferences().customColor).toBe('#365DB5');
    expect(tree.root.find(node => String(node.type) === 'SafeAreaView').props.edges).toContain('bottom');
    const scroll = tree.root.find(node => String(node.type) === 'ScrollView');
    expect(scroll.props.contentContainerStyle.at(-1).paddingBottom).toBe(16);
  });
  it('rolls back a failed write and exposes an actionable error', async () => {
    await act(async () => { tree = create(<MoeAppearanceSettings />); });
    mocks.setItem.mockRejectedValueOnce(new Error('disk full'));
    await act(async () => { buttons().find((node) => textOf(node) === '深色')!.props.onPress(); });
    expect(getMoePreferences().appearance).toBe('system');
    expect(tree.root.findAll((node) => node.props.accessibilityRole === 'alert').length).toBeGreaterThan(0);
  });
  it('keeps preview on the dedicated motion page and persists reduced motion', async () => {
    await act(async () => { tree = create(<MoeMotionSettings />); });
    expect(textOf(tree.root)).toContain('高刷由系统和设备决定');
    expect(textOf(tree.root)).toContain('选择增强或夸张动画可显示礼花');
    expect(findSettingsMenuMatch('motion', '动画与触感', key => key, '礼花', 'zh')?.title).toBe('清单完成庆祝');
    expect(tree.root.findAll((node) => String(node.type) === 'Preview')).toHaveLength(1);
    await act(async () => { buttons().find((node) => textOf(node) === '简洁')!.props.onPress(); });
    expect(getMoePreferences().motion).toBe('simple');
    expect(JSON.stringify(tree.toJSON())).not.toContain('配色来源');
  });
  it('keeps independent selected states for animation and haptics and auditions without changing the selection', async () => {
    await act(async () => { tree = create(<MoeMotionSettings />); });
    await act(async () => { buttons().find((node) => textOf(node) === '夸张')!.props.onPress(); });
    await act(async () => { buttons().find((node) => textOf(node) === '清脆·强')!.props.onPress(); });
    const selected = buttons().filter((node) => node.props.accessibilityRole === 'radio' && node.props.accessibilityState.checked).map(textOf);
    expect(selected).toEqual(['夸张', '清脆·强']);
    for (const radio of buttons().filter(node => node.props.accessibilityRole === 'radio')) {
      expect(radio.findAllByType(Check)).toHaveLength(radio.props.accessibilityState.checked ? 1 : 0);
    }
    expect(getMoePreferences()).toMatchObject({ motion: 'maximal', haptics: 'strong' });
    act(() => { buttons().find((node) => textOf(node) === 'B · 紧双击')!.props.onPress(); });
    expect(mocks.haptic).toHaveBeenLastCalledWith('auditionDouble');
    expect(getMoePreferences()).toMatchObject({ motion: 'maximal', haptics: 'strong' });
  });
  it('preserves both list completion switches in the shared settings rows', async () => {
    await act(async () => { tree = create(<MoeMotionSettings />); });
    const switches = () => tree.root.findAll((node) => String(node.type) === 'Switch');
    await act(async () => { switches().find((node) => node.props.accessibilityLabel === '清单完成庆祝')!.props.onValueChange(false); });
    expect(getMoePreferences()).toMatchObject({ celebration: false, nextActionPrompt: true });
    await act(async () => { switches().find((node) => node.props.accessibilityLabel === '清单下一步提示')!.props.onValueChange(false); });
    expect(getMoePreferences()).toMatchObject({ celebration: false, nextActionPrompt: false });
  });
});
