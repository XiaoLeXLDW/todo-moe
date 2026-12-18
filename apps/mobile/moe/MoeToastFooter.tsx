import React, { useState } from 'react';
import { View, type ViewProps } from 'react-native';
import { useToastDock } from './ToastDock';

// Measure the real actions, including wrapped labels. Only pass an offset for
// space *outside* the footer and inside the same native toast viewport.
export function MoeToastFooter({ offset = 0, active = true, ...props }:
  Omit<ViewProps, 'onLayout'> & { offset?: number; active?: boolean }) {
  const [height, setHeight] = useState(0);
  useToastDock(active ? height + offset : 0);
  return <View {...props} onLayout={event => setHeight(event.nativeEvent.layout.height)} />;
}
