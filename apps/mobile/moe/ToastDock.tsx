import React, { createContext, useContext, useId, useLayoutEffect, useState } from 'react';
import { NavigationContext } from '@react-navigation/core';

// A native Modal has a different coordinate system from the underlying tabs.
// Scope measurements to that window and drop retained routes on blur.
type Measurements = ReadonlyMap<string, number>;
const Update = createContext<React.Dispatch<React.SetStateAction<Measurements>> | null>(null);
const Clearance = createContext(0);

export function ToastDockProvider({ children }: React.PropsWithChildren) {
  const [sizes, update] = useState<Measurements>(() => new Map());
  return (
    <Update.Provider value={update}>
      <Clearance.Provider value={Math.max(0, ...sizes.values())}>{children}</Clearance.Provider>
    </Update.Provider>
  );
}

export const useToastDockHeight = () => useContext(Clearance);

export function useToastDock(height: number) {
  const id = useId();
  const update = useContext(Update);
  const navigation = useContext(NavigationContext);
  useLayoutEffect(() => {
    if (!update || height <= 0) return;
    const show = () => update(old => new Map(old).set(id, height));
    const hide = () => update(old => {
      if (!old.has(id)) return old;
      const next = new Map(old);
      next.delete(id);
      return next;
    });
    if (navigation?.isFocused() !== false) show();
    const focus = navigation?.addListener('focus', show);
    const blur = navigation?.addListener('blur', hide);
    return () => { focus?.(); blur?.(); hide(); };
  }, [height, id, navigation, update]);
}
