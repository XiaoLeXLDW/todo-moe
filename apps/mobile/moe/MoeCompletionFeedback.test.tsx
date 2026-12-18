import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AppState, Pressable, StyleSheet, Text } from 'react-native';
import Reanimated, { measure, useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { runOnUISync } from 'react-native-worklets';
import { MoeCompletionFeedbackHost, useMoeCompletionFeedback, useMoeCompletionFeedbackActive } from './MoeCompletionFeedback';
import { MoeCompletionRow, useMoeCompletionRow } from './MoeCompletionRow';
import { MoeCompletionCheck } from './MoeCompletionCheck';
import { settleStoreAction } from '../components/store-action-result';
import { MoeCompletionCell } from './MoeCompletionCell';
import type { FeedbackAppearance } from './MoeCompletionFeedbackState';

const state = vi.hoisted(() => ({ reduced: false, motion: 'lively', listeners: new Set<(value: string) => void>() }));
vi.mock('./preferences', () => ({ useMoePreferences: () => ({ motion: state.motion }) }));
vi.mock('../hooks/use-reduced-motion', () => ({ useReducedMotion: () => state.reduced }));
vi.mock('@react-navigation/core', () => ({ NavigationContext: React.createContext(undefined) }));
vi.mock('lucide-react-native', () => ({ Check: (props: object) => React.createElement('Check', props) }));
vi.mock('react-native-reanimated', async (original) => ({ ...await original() as object, measure: vi.fn(),
    useAnimatedStyle: vi.fn((updater: () => object) => updater()),
    withTiming: vi.fn((target: number, config: { duration: number; easing?: (progress: number) => number }) => ({ target, config })),
}));
vi.mock('react-native-worklets', () => ({ runOnUISync: vi.fn((worklet, ...args) => worklet(...args)) }));
vi.mock('react-native', async (original) => ({ ...await original() as object, AppState: { currentState: 'active', addEventListener: (_: string, listener: (value: string) => void) => {
    state.listeners.add(listener); return { remove: () => state.listeners.delete(listener) };
} } }));

const appearance: FeedbackAppearance = { tintColor: '#306CDE', checkColor: '#173', checkForeground: '#fff' };
type Transition = ReturnType<typeof useMoeCompletionRow>;
let transition: Transition; let feedbackActive = false; let tree: ReactTestRenderer | undefined;
function Row({ done = false, focused = true }: { done?: boolean; focused?: boolean }) {
    transition = useMoeCompletionRow('task-a', done);
    return <MoeCompletionCell style={undefined} item={{ type: 'task', task: { id: 'task-a' } }}><MoeCompletionRow transition={transition}><Text testID="restore-star-state">{focused ? 'filled' : 'hollow'}</Text></MoeCompletionRow></MoeCompletionCell>;
}
function Active() { feedbackActive = useMoeCompletionFeedbackActive(); return null; }
function layout({ row = true, done = false, focused = true, scope = '/focus', active = true } = {}) {
    return <MoeCompletionFeedbackHost scopeKey={scope} active={active}><Active />{row ? <Row key={focused ? 'focus' : 'next'} done={done} focused={focused} /> : null}</MoeCompletionFeedbackHost>;
}
function mount() {
    act(() => { tree = create(layout()); });
    act(() => tree!.root.findAllByProps({ testID: 'moe-completion-feedback-host' }).at(-1)!.props.onLayout());
}
function geometry() {
    const base = { x: 0, y: 0 };
    vi.mocked(measure).mockReturnValueOnce({ ...base, pageX: 20, pageY: 100, width: 400, height: 800 })
        .mockReturnValueOnce({ ...base, pageX: 32, pageY: 270, width: 320, height: 64 })
        .mockReturnValueOnce({ ...base, pageX: 48, pageY: 290, width: 24, height: 24 });
}
const paints = () => tree!.root.findAll((node) => typeof node.type === 'string' && node.props.testID?.startsWith('moe-completion-feedback-') && node.props.testID !== 'moe-completion-feedback-host');
beforeEach(() => { state.reduced = false; state.motion = 'lively'; AppState.currentState = 'active'; feedbackActive = false; vi.useFakeTimers(); vi.mocked(measure).mockReset(); });
afterEach(() => { if (tree) act(() => tree!.unmount()); tree = undefined; state.listeners.clear(); vi.clearAllTimers(); vi.useRealTimers(); });

it('keeps the particle canvas and completion paints outside the glass source, never the list', () => {
    mount();
    const overlay = tree!.root.findByProps({ testID: 'moe-completion-feedback-host' });
    expect(overlay.props).toMatchObject({ nativeID: 'moe-glass-foreground-overlay', collapsable: false, pointerEvents: 'none' });
    expect(overlay.findAllByProps({ testID: 'restore-star-state' })).toHaveLength(0);
    geometry();
    act(() => { transition.arm(1, appearance); });
    expect(overlay.findAllByProps({ testID: paints()[0].props.testID }).length).toBeGreaterThan(0);
});

it('measures synchronously before business dispatch and survives the original row being filtered out', () => {
    mount(); geometry(); const write = vi.fn();
    act(() => { transition.arm(1, appearance); write(); tree!.update(layout({ row: false })); });
    expect(write).toHaveBeenCalledOnce(); expect(measure).toHaveBeenCalledTimes(3); expect(feedbackActive).toBe(true);
    expect(paints()).toHaveLength(1);
    expect(paints()[0].props.pointerEvents).toBe('none'); expect(paints()[0].props.importantForAccessibility).toBe('no-hide-descendants');
    expect(paints()[0].props.style[1]).toMatchObject({ left: 28, top: 190, width: 24, height: 24 });
    expect(paints()[0].findAllByType(MoeCompletionCheck)).toHaveLength(0);
    expect(transition.exiting().animations.opacity).toMatchObject({ target: 0, config: { duration: 160 } });
    act(() => { vi.advanceTimersByTime(680); }); expect(paints()).toHaveLength(0); expect(feedbackActive).toBe(false);
});

it('quick Undo clears host paint before the undo API and does not request old native restore entering', () => {
    mount(); geometry(); const old = transition;
    act(() => { old.arm(2, appearance); tree!.update(layout({ row: false })); });
    const undo = vi.fn();
    act(() => { old.cancel(2, true); undo(); tree!.update(layout()); });
    expect(undo).toHaveBeenCalledOnce(); expect(paints()).toHaveLength(0); expect(feedbackActive).toBe(false);
    expect(transition.entering).toBeUndefined(); expect(vi.getTimerCount()).toBe(0);
    expect(old.settle(2, true)).toBe(false);
});

it('hides only the canceled operation on UI before React removes the old paint', () => {
    let other!: ReturnType<typeof useMoeCompletionFeedback>;
    function Other() { other = useMoeCompletionFeedback('task-b'); return null; }
    act(() => { tree = create(<MoeCompletionFeedbackHost><Row /><Other /></MoeCompletionFeedbackHost>); });
    act(() => tree!.root.findAllByProps({ testID: 'moe-completion-feedback-host' }).at(-1)!.props.onLayout());
    geometry(); act(() => transition.arm(60, appearance));
    geometry(); act(() => { other.present('task-b', 61, appearance, 340); });
    const oldPaints = paints();
    const styles = vi.mocked(useAnimatedStyle).mock;
    const updaters = styles.calls.filter((_, index) => {
        const result = styles.results[index].value;
        return result && Object.keys(result).join() === 'opacity';
    }).slice(-2).map(([updater]) => updater);
    expect(oldPaints).toHaveLength(2); expect(updaters).toHaveLength(2);
    expect(updaters.map((updater) => updater())).toEqual([{ opacity: 1 }, { opacity: 1 }]);
    act(() => {
        transition.cancel(60, true); transition.beginUndo(60);
        // React has not committed this act yet. Re-evaluate the already-mounted
        // UI updaters against the synchronously delivered gate, not new props.
        expect(paints()).toHaveLength(2);
        expect(updaters.map((updater) => updater())).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    });
    expect(paints().map((paint) => paint.props.testID)).toEqual(['moe-completion-feedback-61']);
    act(() => { transition.finishUndo(60); });
    expect(updaters[0]()).toEqual({ opacity: 0 });
});

it('a retained Done row keeps only external fragments so Swipeable cannot clip them', () => {
    mount(); geometry(); act(() => { transition.arm(3, appearance); tree!.update(layout({ done: true })); });
    expect(paints()).toHaveLength(1); expect(feedbackActive).toBe(true);
    expect(paints()[0].findAllByType(Text)).toHaveLength(0);
    expect(transition.exiting().animations).toEqual({ opacity: 0 });
    act(() => { transition.cancel(3, true); });
    expect(paints()).toHaveLength(0); expect(vi.getTimerCount()).toBe(0);
});

it('failure and same-task replacement honor operation identity', () => {
    mount(); geometry(); act(() => transition.arm(4, appearance));
    geometry(); act(() => { transition.arm(5, appearance); transition.settle(4, false); });
    expect(paints().map((node) => node.props.testID)).toEqual(['moe-completion-feedback-5']);
    act(() => { transition.settle(5, false); }); expect(paints()).toHaveLength(0); expect(vi.getTimerCount()).toBe(0);
});

it('page change, modal deactivation and background dispose paint and pending cleanup', () => {
    mount(); geometry(); act(() => transition.arm(6, appearance));
    act(() => tree!.update(layout({ scope: '/lists' }))); expect(feedbackActive).toBe(false); expect(vi.getTimerCount()).toBe(0);
    geometry(); act(() => transition.arm(7, appearance));
    act(() => tree!.update(layout({ scope: '/lists', active: false }))); expect(paints()).toHaveLength(0); expect(vi.getTimerCount()).toBe(0);
    act(() => tree!.update(layout({ scope: '/lists', active: true }))); geometry(); act(() => transition.arm(8, appearance));
    act(() => state.listeners.forEach((listener) => listener('background')));
    expect(paints()).toHaveLength(0); expect(vi.getTimerCount()).toBe(0);
});

it('keeps non-interactive maximal shards only for their bounded lifetime after the row exits', () => {
    state.motion = 'maximal';
    mount(); geometry();
    act(() => { transition.arm(80, appearance); tree!.update(layout({ row: false })); });
    act(() => { vi.advanceTimersByTime(560); });
    expect(paints()).toHaveLength(1);
    expect(paints()[0].props.pointerEvents).toBe('none');
    expect(paints()[0].findAllByProps({ operationId: 80, profile: 'maximal' })).toHaveLength(1);
    act(() => { vi.advanceTimersByTime(690); });
    expect(paints()).toHaveLength(0);
    expect(feedbackActive).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
});

it('dismisses fixed-position paint on finger movement without discarding pending Undo identity', () => {
    mount(); geometry();
    act(() => { transition.arm(70, appearance); transition.beginUndo(70); });
    expect(paints()).toHaveLength(1); expect(feedbackActive).toBe(true);
    const host = tree!.root.findByProps({ testID: 'moe-feedback-touch-host' });
    act(() => {
      host.props.onTouchStart({ nativeEvent: { pageX: 10, pageY: 10 } });
      host.props.onTouchMove({ nativeEvent: { pageX: 10, pageY: 24 } });
    });
    expect(paints()).toHaveLength(0); expect(feedbackActive).toBe(true); expect(vi.getTimerCount()).toBe(0);
    act(() => transition.finishUndo(70));
    expect(feedbackActive).toBe(false);
});

it('keeps feedback through a tap but invalidates stale geometry on movement or host relayout', () => {
    mount(); geometry(); act(() => transition.arm(71, appearance));
    const host = tree!.root.findByProps({ testID: 'moe-feedback-touch-host' });
    act(() => {
      host.props.onTouchStart({ nativeEvent: { pageX: 20, pageY: 20 } });
      host.props.onTouchMove({ nativeEvent: { pageX: 23, pageY: 23 } });
      host.props.onTouchEnd();
    });
    expect(paints()).toHaveLength(1);
    act(() => {
      host.props.onTouchStart({ nativeEvent: { pageX: 20, pageY: 20 } });
      host.props.onTouchMove({ nativeEvent: { pageX: 31, pageY: 20 } });
    });
    expect(paints()).toHaveLength(0);
    geometry(); act(() => transition.arm(72, appearance));
    act(() => tree!.root.findByProps({ testID: 'moe-completion-feedback-host' }).props.onLayout());
    expect(paints()).toHaveLength(0); expect(feedbackActive).toBe(false);
});

it('null measurement immediately falls back without retries or delaying the store', () => {
    mount(); vi.mocked(measure).mockReturnValue(null); const write = vi.fn();
    act(() => { transition.arm(9, appearance); write(); });
    expect(write).toHaveBeenCalledOnce(); expect(feedbackActive).toBe(false); expect(vi.getTimerCount()).toBe(0);
    expect(transition.exiting().initialValues.opacity).toBe(1);
});

it('measurement failure and absence of a host leave the original immediate fallback available', () => {
    act(() => { tree = create(<Row />); });
    act(() => transition.arm(11, appearance));
    expect(measure).not.toHaveBeenCalled(); expect(transition.exiting().initialValues.opacity).toBe(1);
    act(() => tree!.unmount()); tree = undefined;
    mount(); vi.mocked(measure).mockImplementation(() => { throw new Error('No native measurement'); });
    const write = vi.fn(); act(() => { transition.arm(12, appearance); write(); });
    expect(write).toHaveBeenCalledOnce(); expect(feedbackActive).toBe(false); expect(vi.getTimerCount()).toBe(0);
});

it('reduced motion never captures a completion snapshot', () => {
    state.reduced = true; mount(); act(() => transition.arm(10, appearance));
    expect(measure).not.toHaveBeenCalled(); expect(feedbackActive).toBe(false); expect(vi.getTimerCount()).toBe(0);
    expect(cellPaint().props.layout).toBeUndefined();
});

it('clears all five overlapping bursts on motion reduction and does not replay them', () => {
    let feedback!: ReturnType<typeof useMoeCompletionFeedback>;
    function Actions() { feedback = useMoeCompletionFeedback('task'); return null; }
    const content = () => <MoeCompletionFeedbackHost><Actions /></MoeCompletionFeedbackHost>;
    act(() => { tree = create(content()); });
    act(() => tree!.root.findAllByProps({ testID: 'moe-completion-feedback-host' }).at(-1)!.props.onLayout());
    for (let id = 1; id <= 5; id++) {
        geometry();
        act(() => { feedback.present(`task-${id}`, id, appearance, 680); });
    }
    expect(paints()).toHaveLength(5);
    expect(vi.getTimerCount()).toBe(1);
    act(() => { feedback.cancel('task-3', 3); });
    expect(paints()).toHaveLength(4);
    state.reduced = true;
    act(() => tree!.update(content()));
    expect(vi.getTimerCount()).toBe(0);
    state.reduced = false;
    act(() => tree!.update(content()));
    expect(paints()).toHaveLength(0);
});

it('measurement failure leaves a checked exit without any window snapshot', () => {
    mount(); geometry();
    vi.mocked(runOnUISync).mockImplementationOnce((worklet, ...args) => worklet(...args))
        .mockImplementationOnce(() => { throw new Error('Unable to set native gate'); });
    const write = vi.fn(); act(() => { transition.arm(13, appearance); write(); });
    expect(write).toHaveBeenCalledOnce(); expect(feedbackActive).toBe(false); expect(paints()).toHaveLength(0);
    expect(transition.exiting().initialValues.opacity).toBe(1); expect(vi.getTimerCount()).toBe(0);
});

it.each(['before host layout', 'without geometry', 'with an unavailable native hide gate'] as const)(
    'keeps Today completion independent of the particle host %s', (condition) => {
        act(() => { tree = create(layout()); });
        if (condition !== 'before host layout') {
            act(() => tree!.root.findByProps({ testID: 'moe-completion-feedback-host' }).props.onLayout());
        }
        const sync = vi.mocked(runOnUISync);
        const run = sync.getMockImplementation()!;
        if (condition === 'with an unavailable native hide gate') {
            geometry();
            let failNextGate = true;
            sync.mockImplementation((worklet, ...args) => {
                if (failNextGate && typeof args[2] === 'boolean') {
                    failNextGate = false;
                    throw new Error('Cannot update the row exit gate');
                }
                return run(worklet, ...args);
            });
        } else {
            vi.mocked(measure).mockReturnValue(null);
        }
        try {
            const write = vi.fn();
            act(() => { transition.arm(14, appearance); write(); tree!.update(layout({ row: false })); });
            expect(write).toHaveBeenCalledOnce();
            if (condition === 'with an unavailable native hide gate') {
                expect(transition.exiting()).toEqual({ initialValues: { opacity: 0 }, animations: { opacity: 0 } });
                expect(paints()).toHaveLength(1);
                expect(paints()[0].findAllByType(MoeCompletionCheck)).toHaveLength(0);
                expect(paints()[0].props.pointerEvents).toBe('none');
                expect(paints()[0].findAllByType(Text)).toHaveLength(0);
            } else {
                expect(transition.checkExit!().initialValues.opacity).toBe(1);
                expect(transition.exiting().animations.opacity).toMatchObject({ target: 0, config: { duration: 160 } });
                expect(paints()).toHaveLength(0);
            }
        } finally { sync.mockImplementation(run); }
    },
);

const rowPaint = () => tree!.root.findByType(MoeCompletionRow).findAllByType('View' as unknown as React.ElementType)[0];
const cellPaint = () => tree!.root.findByType(MoeCompletionCell).findAllByType('View' as unknown as React.ElementType)[0];
const layoutValues = { currentOriginX: 0, currentOriginY: 100, currentWidth: 320, currentHeight: 64,
    targetOriginX: 0, targetOriginY: 180, targetWidth: 320, targetHeight: 64 };
type UndoVisual = Transition;

it.each([['lively', 680], ['maximal', 1250]] as const)(
    '%s keeps the incoming task tappable while the checked card glides out and only particles stay in the window',
    (motion, particleMs) => {
        state.motion = motion;
        const nativeTiming = vi.mocked(withTiming).mockClear();
        const writes = vi.fn();
        const titles = ['File the invoice', 'Call the printer'];
        const operations = new Map<number, Transition>();
        let restore!: (id: number) => void;
        function SampleRow({ id, remove }: { id: number; remove: () => void }) {
            const action = useMoeCompletionRow(String(id), false);
            return <MoeCompletionCell style={undefined}><MoeCompletionRow transition={action}>
                <Reanimated.View ref={action.measurementRefs.row} collapsable={false}
                    style={{ width: 320, height: 64, backgroundColor: '#fff' }}>
                <Pressable testID={`sample-task-${id}`} onPress={() => {
                    operations.set(id, action);
                    action.arm(id + 1, appearance);
                    writes(id);
                    remove();
                }}>
                    <Reanimated.View ref={action.measurementRefs.check} collapsable={false} style={{ width: 24, height: 24 }} />
                    <Text>{titles[id]}</Text>
                </Pressable>
                </Reanimated.View>
            </MoeCompletionRow></MoeCompletionCell>;
        }
        function List() {
            const [visible, setVisible] = React.useState([0, 1]);
            restore = (id) => setVisible((current) => [...current, id]);
            return <MoeCompletionFeedbackHost>{visible.map((id) => <SampleRow key={id} id={id}
                remove={() => setVisible((current) => current.filter((item) => item !== id))} />)}</MoeCompletionFeedbackHost>;
        }
        try {
            act(() => { tree = create(<List />); });
            act(() => tree!.root.findAllByProps({ testID: 'moe-completion-feedback-host' }).at(-1)!.props.onLayout());
            const tap = (id: number) => { geometry(); act(() => tree!.root.findByProps({ testID: `sample-task-${id}` }).props.onPress()); };
            tap(0);
            expect(writes.mock.calls).toEqual([[0]]);
            const reflow = cellPaint().props.layout({ ...layoutValues, currentOriginY: 234, targetOriginY: 170 }).animations.originY;
            expect(reflow.config.duration).toBe(180);
            expect(reflow.config.easing(0.1)).toBeGreaterThan(0);
            const [paint] = paints();
            expect(paint.props.style[1]).toMatchObject({ left: 28, top: 190, width: 24, height: 24 });
            expect(paint.props).toMatchObject({ pointerEvents: 'none', accessible: false,
                importantForAccessibility: 'no-hide-descendants', accessibilityElementsHidden: true });
            expect(paint.findAllByType(Text)).toHaveLength(0);
            expect(paint.findAll((node) => {
                const style = StyleSheet.flatten(node.props.style);
                return typeof node.type === 'string' && style?.width >= 320 && Boolean(style.backgroundColor);
            })).toHaveLength(0);
            expect(paint.findAllByType(MoeCompletionCheck)).toHaveLength(0);
            const fragments = paint.findByProps({ operationId: 1, profile: motion });
            const outgoing = operations.get(0)!;
            expect(outgoing.checkExit!().initialValues.opacity).toBe(1);
            const exit = outgoing.exiting().animations;
            expect(exit.opacity).toMatchObject({ target: 0, config: { duration: 160 } });
            expect(exit.transform).toMatchObject([{ translateX: { target: motion === 'maximal' ? 42 : 28, config: { duration: 160 } } }]);
            expect(fragments.props).toMatchObject({ profile: motion, seed: 1, operationId: 1,
                durationMs: particleMs, originX: 40, originY: 202 });
            act(() => { vi.advanceTimersByTime(180); });
            expect(tree!.root.findByProps({ testID: 'sample-task-1' }).findByType(Text).props.children).toBe(titles[1]);
            expect(paints()).toHaveLength(1);
            tap(1);
            expect(writes.mock.calls).toEqual([[0], [1]]);
            expect(paints()).toHaveLength(2);
            expect(paints().every(node => !node.findAllByType(MoeCompletionCheck).length)).toBe(true);
            const last = operations.get(1)!;
            act(() => { last.cancel(2, true); last.beginUndo(2); restore(1); last.finishUndo(2); });
            expect(paints().map((node) => node.props.testID)).toEqual(['moe-completion-feedback-1']);
            expect(tree!.root.findByProps({ testID: 'sample-task-1' }).findByType(Text).props.children).toBe(titles[1]);
            act(() => { vi.advanceTimersByTime(particleMs - 180); });
            expect(paints()).toHaveLength(0);
        } finally { nativeTiming.mockClear(); }
    },
);

it('clips expanding row content to the animated cell height so it cannot cover its neighbor', () => {
    mount();
    expect(StyleSheet.flatten(cellPaint().props.style)).toMatchObject({ overflow: 'hidden' });
});

it('uses a short immediate layout transition for checklist expansion', () => {
    mount();
    const animation = cellPaint().props.layout({
        ...layoutValues,
        targetHeight: 300,
    }).animations.height;
    expect(animation.config.duration).toBe(180);
    expect(animation.config.easing(0.1)).toBeGreaterThan(0);
});

it('hides the real unfocused intermediate row until both original Undo writes settle', async () => {
    mount(); geometry(); const old = transition as UndoVisual;
    act(() => { old.arm(30, appearance); tree!.update(layout({ row: false })); });
    let statusDone!: () => void; let focusDone!: () => void;
    const statusWrite = new Promise<void>((resolve) => { statusDone = resolve; });
    const focusWrite = new Promise<void>((resolve) => { focusDone = resolve; });
    const undo = vi.fn(async () => {
        tree!.update(layout({ focused: false })); // original moveTask notification
        await statusWrite;
        tree!.update(layout({ focused: true })); // original focus update notification
        await focusWrite;
    });
    let pending!: ReturnType<typeof settleStoreAction>;
    act(() => {
        old.cancel(30, true); old.beginUndo(30);
        pending = settleStoreAction(undo).then((outcome) => { old.finishUndo(30); return outcome; });
    });
    expect(undo).toHaveBeenCalledOnce(); expect(paints()).toHaveLength(0);
    expect(tree!.root.findAllByProps({ testID: 'restore-star-state' }).at(-1)!.props.children).toBe('hollow');
    expect(rowPaint().props.style).toEqual({ opacity: 0 });
    expect(rowPaint().props.pointerEvents).toBe('none');
    expect(cellPaint().props.layout(layoutValues).animations.originY).toBe(180);
    await act(async () => { statusDone(); await Promise.resolve(); });
    expect(rowPaint().props.style).toEqual({ opacity: 0 });
    await act(async () => { focusDone(); await pending; });
    expect(rowPaint().props.style).toBeUndefined();
    expect(cellPaint().props.layout(layoutValues).animations.originY).toBe(180);
    expect(tree!.root.findAllByProps({ testID: 'restore-star-state' }).at(-1)!.props.children).toBe('filled');
    expect(feedbackActive).toBe(false); expect(vi.getTimerCount()).toBe(0);
});

it('failed Undo clears its gate and exposes the actual partial result without inventing a star', async () => {
    mount(); geometry(); const old = transition as UndoVisual;
    act(() => { old.arm(31, appearance); tree!.update(layout({ row: false })); });
    let fail!: (error: Error) => void;
    const focusWrite = new Promise<void>((_, reject) => { fail = reject; });
    let pending!: ReturnType<typeof settleStoreAction>;
    act(() => {
        old.cancel(31, true); old.beginUndo(31);
        pending = settleStoreAction(() => { tree!.update(layout({ focused: false })); return focusWrite; })
            .then((outcome) => { old.finishUndo(31); return outcome; });
    });
    expect(rowPaint().props.style).toEqual({ opacity: 0 });
    await act(async () => { fail(new Error('focus persistence failed')); await pending; });
    expect((await pending).ok).toBe(false);
    expect(rowPaint().props.style).toBeUndefined();
    expect(cellPaint().props.layout(layoutValues).animations.originY).toBe(180);
    expect(tree!.root.findAllByProps({ testID: 'restore-star-state' }).at(-1)!.props.children).toBe('hollow');
    expect(feedbackActive).toBe(false); expect(vi.getTimerCount()).toBe(0);
});

it.each(['lively', 'maximal'])('%s completion moves neighbors immediately and quick Undo snaps in-flight cells', (motion) => {
    state.motion = motion;
    act(() => { tree = create(<MoeCompletionFeedbackHost scopeKey="group"><Row />
        <MoeCompletionCell style={undefined} item={{ type: 'section' }}><Text>Today header</Text></MoeCompletionCell>
        <MoeCompletionCell style={undefined} item={{ type: 'task', task: { id: 'neighbor' } }}><Text>Neighbor</Text></MoeCompletionCell>
    </MoeCompletionFeedbackHost>); });
    act(() => { tree!.root.findAllByProps({ testID: 'moe-completion-feedback-host' }).at(-1)!.props.onLayout(); });
    act(() => transition.arm(45));
    const cells = tree!.root.findAllByType(MoeCompletionCell).map((cell) => cell.findAllByType('View' as unknown as React.ElementType)[0]);
    const oldAnimations = cells.map((cell) => cell.props.layout(layoutValues).animations.originY);
    expect(oldAnimations).toHaveLength(3);
    oldAnimations.forEach((animation) => {
        expect(animation.config.duration).toBe(180);
        expect(animation.config.easing(0.1)).toBeGreaterThan(0);
    });
    act(() => { transition.cancel(45, true); transition.beginUndo(45); });
    // An already-moving neighbor snaps to its final coordinates as soon as Undo starts.
    oldAnimations.forEach((animation) => expect(animation.config.easing(0.1)).toBe(1));
    cells.forEach((cell) => {
        expect(cell.props.layout(layoutValues).animations.originY).toBe(180);
        expect(cell.props.pointerEvents).toBeUndefined();
        expect(cell.props.importantForAccessibility).toBeUndefined();
    });
    act(() => { transition.finishUndo(45); });
    cells.forEach((cell) => expect(cell.props.layout(layoutValues).animations.originY).toBe(180));
    act(() => { vi.advanceTimersByTime(341); });
    cells.forEach((cell) => {
        const fresh = cell.props.layout(layoutValues).animations.originY;
        expect(fresh.config.duration).toBe(180);
        expect(fresh.config.easing(0.1)).toBeGreaterThan(0);
        expect(fresh.config.easing(0.8)).toBeGreaterThan(0);
        expect(fresh.config.easing(0.8)).toBeLessThan(1);
    });
    oldAnimations.forEach((animation) => expect(animation.config.easing(0.8)).toBe(1));
    expect(vi.getTimerCount()).toBe(0);
});
