import React from 'react';
import { ContextsView } from '@/components/views/contexts-view';
import { openContextsScreen } from '@/lib/task-meta-navigation';

export default function ContextsScreen() {
  return <ContextsView onFocusToken={openContextsScreen} />;
}
