import React from 'react';
import { TextInput } from 'react-native';
import { act, create } from 'react-test-renderer';
import { describe, expect, it, vi } from 'vitest';
import MoeGlassLab from '../app/moe-glass-lab';

const brand = vi.hoisted(() => ({ channel: 'stable' }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: { todoMoe: brand } } } }));
vi.mock('expo-router', () => ({
    Redirect: (props: { href: string }) => React.createElement('Redirect', props),
    Stack: { Screen: () => null },
}));
vi.mock('react-native-safe-area-context', () => ({
    useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
vi.mock('@/moe/glass/GlassSurface', () => ({ glassCapabilities: () => ({ reason: '' }) }));
vi.mock('@/moe/glass/NativeLiquidTabBar', () => ({ NativeLiquidTabBar: 'NativeLiquidTabBar' }));

describe('glass lab route', () => {
    it.each(['stable', 'development'])('handles direct entry on %s', channel => {
        brand.channel = channel;
        let tree!: ReturnType<typeof create>;
        act(() => { tree = create(<MoeGlassLab />); });
        const redirects = tree.root.findAll(node => String(node.type) === 'Redirect');
        const inputs = tree.root.findAllByType(TextInput);
        if (channel === 'stable') {
            expect(redirects.map(node => node.props.href)).toEqual(['/focus']);
            expect(inputs).toHaveLength(0);
        } else {
            expect(redirects).toHaveLength(0);
            expect(inputs[0]?.props.accessibilityLabel).toBe('玻璃验证输入');
        }
        act(() => tree.unmount());
    });
});
