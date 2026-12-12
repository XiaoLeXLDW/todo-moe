import React from 'react';
import { MoeSelectionRouteContext } from './MoeSelectionChrome';

// A frozen tab can be visible before JS receives focus. Keep its native content
// at rest on every frame and let the tab bar lens indicate the change.
export function MoeTabScene({ route, children }: React.PropsWithChildren<{ route: { key: string } }>) {
  return <MoeSelectionRouteContext.Provider value={route.key}>{children}</MoeSelectionRouteContext.Provider>;
}
