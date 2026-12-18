import { useCallback, useEffect, useState } from 'react';
import { workspaceSessionStorage as AsyncStorage } from '@/lib/workspace-session-storage';

// Which Inbox-processing presentation this device uses. Deliberately NOT the
// synced `settings.gtd.inboxProcessing.defaultMode`: that one stays desktop-only
// because screen size, not preference, decides how many decisions fit at once —
// same reasoning as the calendar's per-device week-day count.
export const INBOX_PROCESSING_MODE_STORAGE_KEY = 'mindwtr:view:inboxProcessingMode:v1';

export const INBOX_PROCESSING_MODES = ['guided', 'quick'] as const;
export type InboxProcessingMode = typeof INBOX_PROCESSING_MODES[number];

export const DEFAULT_INBOX_PROCESSING_MODE: InboxProcessingMode = 'guided';

export function readInboxProcessingMode(raw: string | null): InboxProcessingMode {
  return INBOX_PROCESSING_MODES.includes(raw as InboxProcessingMode)
    ? raw as InboxProcessingMode
    : DEFAULT_INBOX_PROCESSING_MODE;
}

// Inbox and both review screens can stay mounted together. Keep their
// preloaded selection in step without touching synced GTD settings.
const listeners = new Set<(mode: InboxProcessingMode) => void>();

export function useInboxProcessingMode(visible: boolean): [InboxProcessingMode | null, (mode: InboxProcessingMode) => void] {
  const [mode, setMode] = useState<InboxProcessingMode | null>(null);

  useEffect(() => {
    let active = true;
    const restore = (raw: string | null) => {
      if (active) setMode(current => current ?? readInboxProcessingMode(raw));
    };
    listeners.add(setMode);
    void AsyncStorage.getItem(INBOX_PROCESSING_MODE_STORAGE_KEY).then(restore, () => restore(null));
    return () => {
      active = false;
      listeners.delete(setMode);
    };
  }, []);

  // A stalled storage read must not block processing indefinitely. Do not
  // race a slow background preload or change an already visible decision tree.
  useEffect(() => {
    if (!visible || mode !== null) return;
    const timer = setTimeout(() => setMode(current => current ?? DEFAULT_INBOX_PROCESSING_MODE), 500);
    return () => clearTimeout(timer);
  }, [mode, visible]);

  const selectMode = useCallback((next: InboxProcessingMode) => {
    listeners.forEach(apply => apply(next));
    void AsyncStorage.setItem(INBOX_PROCESSING_MODE_STORAGE_KEY, next).catch(() => undefined);
  }, []);

  return [mode, selectMode];
}
