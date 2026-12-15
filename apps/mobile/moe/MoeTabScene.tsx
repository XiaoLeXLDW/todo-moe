import React from 'react';
import { useIsFocused } from '@react-navigation/native';
import { MoeSelectionRouteContext } from './MoeSelectionChrome';
import { TabActive } from './use-tab-task-store';

// React Navigation calls screenLayout as a plain function. Subscribe to
// focus inside the route's own provider, never in the navigator's render.
function TabActivity({ children }: React.PropsWithChildren) {
  return <TabActive.Provider value={useIsFocused()}>{children}</TabActive.Provider>;
}

export function MoeTabScene({ route, children }: React.PropsWithChildren<{ route: { key: string } }>) {
  return (
    <MoeSelectionRouteContext.Provider value={route.key}>
      <TabActivity>{children}</TabActivity>
    </MoeSelectionRouteContext.Provider>
  );
}
