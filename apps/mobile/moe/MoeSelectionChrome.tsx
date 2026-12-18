import React, { createContext, useContext, useId, useLayoutEffect, useState } from 'react';

type DockOwners = ReadonlyMap<string, string>;
const DockOwnersContext = createContext<DockOwners>(new Map());
const SetOwnersContext = createContext<React.Dispatch<React.SetStateAction<DockOwners>> | null>(null);
export const MoeSelectionRouteContext = createContext<string | null>(null);

export function MoeSelectionChromeProvider({ children }: React.PropsWithChildren) {
  const [owners, setOwners] = useState<DockOwners>(() => new Map());
  return (
    <SetOwnersContext.Provider value={setOwners}>
      <DockOwnersContext.Provider value={owners}>{children}</DockOwnersContext.Provider>
    </SetOwnersContext.Provider>
  );
}

// Keep each dock tied to its tab, including when a mounted route is offscreen.
// A nested modal can release its own registration without revealing another dock's tab bar.
export function useRegisterSelectionDock() {
  const id = useId();
  const route = useContext(MoeSelectionRouteContext);
  const setOwners = useContext(SetOwnersContext);
  useLayoutEffect(() => {
    if (!route || !setOwners) return;
    setOwners(previous => new Map(previous).set(id, route));
    return () => setOwners(previous => {
      const next = new Map(previous);
      next.delete(id);
      return next;
    });
  }, [id, route, setOwners]);
}

export function useTabHasSelection(routeKey?: string) {
  const owners = useContext(DockOwnersContext);
  return Array.from(owners.values()).includes(routeKey ?? '');
}
