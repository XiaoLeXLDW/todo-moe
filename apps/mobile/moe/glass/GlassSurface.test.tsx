import React, { useEffect } from 'react';
import { act, create } from 'react-test-renderer';
import { describe, expect, it, vi } from 'vitest';
import { GlassSurface } from './GlassSurface';

vi.mock('react-native', () => ({
    Platform: { OS: 'android', Version: 33 },
    View: 'View', Text: 'Text', FlatList: 'FlatList', ScrollView: 'ScrollView',
    StyleSheet: { create: (styles: unknown) => styles, absoluteFillObject: {}, hairlineWidth: 1 },
}));
vi.mock('expo-modules-core', () => ({
    requireOptionalNativeModule: () => ({}),
    requireNativeViewManager: () => 'MoeGlassNative',
}));
vi.mock('../../hooks/use-theme-colors', () => ({
    useThemeColors: () => ({ cardBg: '#FFFFFF', tint: '#6750A4', border: '#D0C8DC' }),
}));

describe('native glass foreground ownership', () => {
    it('keeps navigation children inside the excluded native group and mounted when turning glass off', async () => {
        const mounted = vi.fn();
        const unmounted = vi.fn();
        function Navigation() {
            useEffect(() => { mounted(); return () => unmounted(); }, []);
            return React.createElement('NavigationControls');
        }
        let renderer: ReturnType<typeof create>;
        await act(async () => { renderer = create(<GlassSurface mode="liquid"><Navigation /></GlassSurface>); });
        const native = renderer!.root.findByType('MoeGlassNative' as any);
        expect(native.props.mode).toBe('liquid');
        expect(native.props.refractionDp).toBe(30);
        expect(native.props.chromaticEdge).toBeGreaterThan(0);
        expect(native.findByType(Navigation)).toBeDefined();
        await act(async () => {
            renderer!.update(<GlassSurface mode="liquid" samplingEnabled={false} retainBackdrop><Navigation /></GlassSurface>);
        });
        expect(native.props).toMatchObject({ samplingEnabled: false, retainBackdrop: true });
        await act(async () => { renderer!.update(<GlassSurface mode="off" dark><Navigation /></GlassSurface>); });
        expect(renderer!.root.findByType('MoeGlassNative' as any).props.mode).toBe('off');
        expect(mounted).toHaveBeenCalledTimes(1);
        expect(unmounted).not.toHaveBeenCalled();
        await act(async () => renderer!.unmount());
        expect(unmounted).toHaveBeenCalledTimes(1);
    });

    it('passes reduced motion through while replacing the liquid lens with soft blur', async () => {
        let renderer: ReturnType<typeof create>;
        await act(async () => { renderer = create(<GlassSurface mode="liquid" reducedMotion />); });
        const native = renderer!.root.findByType('MoeGlassNative' as any);
        expect(native.props.mode).toBe('soft');
        expect(native.props.reducedMotion).toBe(true);
        await act(async () => renderer!.unmount());
    });
});
