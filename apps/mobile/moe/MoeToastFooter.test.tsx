import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { expect, it } from 'vitest';
import { MoeToastFooter } from './MoeToastFooter';
import { ToastDockProvider, useToastDockHeight } from './ToastDock';

it('keeps measured actions clear of toasts in their own window, without adding the inset twice', () => {
  const heights = { root: 0, modal: 0 };
  function Read({ window }: { window: keyof typeof heights }) {
    heights[window] = useToastDockHeight();
    return null;
  }
  const scene = (active: boolean) => (
    <ToastDockProvider>
      <MoeToastFooter offset={96} />
      <Read window="root" />
      <ToastDockProvider>
        <MoeToastFooter active={active} offset={16} testID="footer" />
        <Read window="modal" />
      </ToastDockProvider>
    </ToastDockProvider>
  );
  let tree!: ReactTestRenderer;
  act(() => { tree = create(scene(true)); });
  const measure = (height: number) => act(() => {
    tree.root.find(node => node.props.testID === 'footer' && !!node.props.onLayout)
      .props.onLayout({ nativeEvent: { layout: { height } } });
  });
  measure(48);
  expect(heights).toEqual({ root: 96, modal: 64 });
  measure(72);
  expect(heights.modal).toBe(88);
  act(() => tree.update(scene(false)));
  expect(heights).toEqual({ root: 96, modal: 0 });
  act(() => tree.unmount());
});
