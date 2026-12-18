import React, { createContext, useContext, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from 'react';
import { Platform, StyleSheet, View, type ModalProps } from 'react-native';
import { NavigationContext } from '@react-navigation/core';
import { addHardwareBackPressListener } from '@/lib/hardware-back';

type Sheet = { id: string; node: ReactNode; close?: () => void; focused: boolean };

function createStack(update: React.Dispatch<React.SetStateAction<Sheet[]>>) {
  let open = false;
  const listeners = new Set<() => void>();
  return {
    update,
    getSnapshot: () => open,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    setOpen(next: boolean) {
      if (open === next) return;
      open = next;
      listeners.forEach(listener => listener());
    },
  };
}

const Stack = createContext<ReturnType<typeof createStack> | null>(null);
export const usePageSheetStack = () => useContext(Stack)?.update ?? null;
const PageForeground = createContext(true);
export const usePageForeground = () => useContext(PageForeground);
const noSubscribe = () => () => {};
const closed = () => false;

export function useHasOpenPageSheet(): boolean {
  const stack = useContext(Stack);
  return useSyncExternalStore(stack?.subscribe ?? noSubscribe, stack?.getSnapshot ?? closed, closed);
}

/** One stable stack per Android window. Only the bar subscribes to visibility.
 * Updating an entry must not promote it above a picker. */
export function MoePageSheetHost({ children, nativeBack }: {
  children: ReactNode;
  nativeBack?: RefObject<(() => boolean) | null>;
}) {
  const [sheets, update] = useState<Sheet[]>([]);
  const [stack] = useState(() => createStack(update));
  const current = sheets.filter(sheet => sheet.focused).at(-1);
  const top = useRef(current);
  useLayoutEffect(() => {
    top.current = current;
    stack.setOpen(!!current);
  }, [current, stack]);
  useLayoutEffect(() => {
    if (!current?.id) return;
    const back = () => {
      if (!top.current) return false;
      // Consume repeated Back while an exiting sheet still covers its owner.
      top.current.close?.();
      return true;
    };
    if (nativeBack) {
      // Android routes Back to a Dialog's onRequestClose instead of BackHandler.
      nativeBack.current = back;
      return () => { nativeBack.current = null; };
    }
    const subscription = addHardwareBackPressListener(back);
    return () => subscription.remove();
  }, [current?.id, nativeBack]);

  if (Platform.OS !== 'android') return <>{children}</>;
  return (
    <Stack.Provider value={stack}>
      <View collapsable={false} style={{ flex: 1 }} pointerEvents={current ? 'none' : 'auto'}
        importantForAccessibility={current ? 'no-hide-descendants' : 'auto'}>
        {children}
      </View>
      {sheets.map(sheet => (
        <View key={sheet.id} nativeID="moe-glass-foreground-overlay" collapsable={false}
          style={[StyleSheet.absoluteFillObject, !sheet.focused && { display: 'none' }]}
          pointerEvents={current === sheet ? 'auto' : 'none'} accessibilityViewIsModal
          importantForAccessibility={current === sheet ? 'yes' : 'no-hide-descendants'}>
          <PageForeground.Provider value={current === sheet}>
            {sheet.node}
          </PageForeground.Provider>
        </View>
      ))}
    </Stack.Provider>
  );
}

function PageRoute({ id, navigation, children }: {
  id: string;
  navigation: React.ContextType<typeof NavigationContext>;
  children: ReactNode;
}) {
  const update = usePageSheetStack();
  useLayoutEffect(() => {
    if (!update || !navigation) return;
    // Follow the originating route while its React subtree is frozen. Only
    // presented pages own navigation listeners.
    const setFocused = (focused: boolean) => update(old => old.map(sheet =>
      sheet.id === id && sheet.focused !== focused ? { ...sheet, focused } : sheet));
    const blur = navigation.addListener('blur', () => setFocused(false));
    const focus = navigation.addListener('focus', () => setFocused(true));
    return () => { blur?.(); focus?.(); };
  }, [id, navigation, update]);
  return <NavigationContext.Provider value={navigation}>{children}</NavigationContext.Provider>;
}

// Imperative openers can put a complete page directly in the window in the
// tap handler. Declarative callers use the same ordering and focus tracking.
export function usePageSheetEntry() {
  const update = usePageSheetStack();
  const navigation = useContext(NavigationContext);
  const id = useId();
  const back = useRef<(() => void) | undefined>(undefined);
  const dismiss = React.useCallback(() => {
    update?.(old => old.some(sheet => sheet.id === id) ? old.filter(sheet => sheet.id !== id) : old);
  }, [id, update]);
  // A Suspense freeze disconnects layout effects without unmounting the
  // owner. Only a real unmount should release an open draft.
  React.useEffect(() => dismiss, [dismiss]);
  return useMemo(() => {
    if (!update) return null;
    const requestClose = () => back.current?.();
    return {
      back,
      dismiss,
      present(children: ReactNode, close = requestClose) {
        const node = <PageRoute id={id} navigation={navigation}>{children}</PageRoute>;
        const next = { id, node, close, focused: navigation?.isFocused() ?? true };
        update(old => old.some(sheet => sheet.id === id)
          ? old.map(sheet => sheet.id === id ? next : sheet)
          : [...old, next]);
      },
    };
  }, [dismiss, id, navigation, update]);
}

export type PageSheetEntry = NonNullable<ReturnType<typeof usePageSheetEntry>>;

export function MoePageSheetPortal({ children, close, onShow }: {
  children: ReactNode;
  close?: () => void;
  onShow?: ModalProps['onShow'];
}) {
  const entry = usePageSheetEntry();
  const shown = useRef(false);
  useLayoutEffect(() => {
    entry?.present((
      <View style={{ flex: 1 }} onLayout={onShow && (event => {
        if (shown.current) return;
        shown.current = true;
        onShow(event);
      })}>
        {children}
      </View>
    ), close);
  }, [children, close, entry, onShow]);
  return null;
}
