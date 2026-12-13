import React, { createContext, useContext, useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Platform, StyleSheet, View, type ModalProps } from 'react-native';
import { NavigationContext } from '@react-navigation/core';
import { addHardwareBackPressListener } from '@/lib/hardware-back';

type Sheet = { id: string; node: ReactNode; close?: () => void; focused: boolean };
const Stack = createContext<React.Dispatch<React.SetStateAction<Sheet[]>> | null>(null);
export const usePageSheetStack = () => useContext(Stack);

/** One stack per Android window. Its stable dispatch is the only value the
 * route tree subscribes to. Updating an entry must not promote it above a picker. */
export function MoePageSheetHost({ children, nativeBack }: {
  children: ReactNode;
  nativeBack?: RefObject<(() => boolean) | null>;
}) {
  const [sheets, update] = useState<Sheet[]>([]);
  const current = sheets.filter(sheet => sheet.focused).at(-1);
  const top = useRef(current);
  useLayoutEffect(() => { top.current = current; }, [current]);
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
    <Stack.Provider value={update}>
      <View collapsable={false} style={{ flex: 1 }} pointerEvents={current ? 'none' : 'auto'}
        importantForAccessibility={current ? 'no-hide-descendants' : 'auto'}>
        {children}
      </View>
      {sheets.map(sheet => (
        <View key={sheet.id} collapsable={false} style={[StyleSheet.absoluteFillObject, !sheet.focused && { display: 'none' }]}
          pointerEvents={current === sheet ? 'auto' : 'none'} accessibilityViewIsModal
          importantForAccessibility={current === sheet ? 'yes' : 'no-hide-descendants'}>
          {sheet.node}
        </View>
      ))}
    </Stack.Provider>
  );
}

export function MoePageSheetPortal({ children, close, onShow }: {
  children: ReactNode;
  close?: () => void;
  onShow?: ModalProps['onShow'];
}) {
  const update = usePageSheetStack();
  const navigation = useContext(NavigationContext);
  const id = useId();
  const shown = useRef(false);
  useLayoutEffect(() => {
    if (!update) return;
    const node = (
      <NavigationContext.Provider value={navigation}>
        <View style={{ flex: 1 }} onLayout={onShow && (event => {
          if (shown.current) return;
          shown.current = true;
          onShow(event);
        })}>
          {children}
        </View>
      </NavigationContext.Provider>
    );
    const entry = { id, node, close, focused: navigation?.isFocused() ?? true };
    update(old => old.some(sheet => sheet.id === id)
      ? old.map(sheet => sheet.id === id ? entry : sheet)
      : [...old, entry]);
  }, [children, close, id, navigation, onShow, update]);
  useLayoutEffect(() => {
    if (!update) return;
    // Native-stack may retain a route after navigation. Never display its
    // editor over another screen, or lose the draft while the route is frozen.
    const setFocused = (focused: boolean) => update(old => old.map(sheet =>
      sheet.id === id ? { ...sheet, focused } : sheet));
    const blur = navigation?.addListener('blur', () => setFocused(false));
    const focus = navigation?.addListener('focus', () => setFocused(true));
    return () => { blur?.(); focus?.(); };
  }, [id, navigation, update]);
  useLayoutEffect(() => () => update?.(old => old.filter(sheet => sheet.id !== id)), [id, update]);
  return null;
}
