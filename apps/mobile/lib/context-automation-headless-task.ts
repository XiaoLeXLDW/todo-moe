import { AppRegistry, Platform } from 'react-native';

import {
  parseContextAutomationUrl,
  type ContextAutomationAction,
  type ContextAutomationPayload,
} from './context-automation';

export const CONTEXT_AUTOMATION_HEADLESS_TASK_NAME = 'MindwtrContextAutomation';

type ContextAutomationHeadlessTaskData = {
  action?: unknown;
  context?: unknown;
  url?: unknown;
  eventId?: unknown;
  redelivered?: boolean;
};

const normalizeAction = (value: unknown): ContextAutomationAction | null => {
  const normalized = String(value ?? '').trim().toLowerCase();
  if (normalized === 'activate' || normalized === 'active' || normalized === 'on') return 'activate';
  if (normalized === 'deactivate' || normalized === 'inactive' || normalized === 'off') return 'deactivate';
  return null;
};

const normalizeText = (value: unknown): string | null => {
  const normalized = String(value ?? '').trim();
  return normalized ? normalized : null;
};

export const parseContextAutomationHeadlessTaskData = (
  data: ContextAutomationHeadlessTaskData | null | undefined
): ContextAutomationPayload | null => {
  if (!data) return null;
  const eventId = normalizeText(data.eventId);

  const url = normalizeText(data.url);
  if (url) {
    const payload = parseContextAutomationUrl(url);
    if (payload) return eventId ? { ...payload, eventId } : payload;
  }

  const action = normalizeAction(data.action);
  const context = normalizeText(data.context);
  if (!action || !context) return null;

  return eventId ? { action, context, eventId } : { action, context };
};

export async function runContextAutomationHeadlessTask(data: ContextAutomationHeadlessTaskData): Promise<void> {
  if (Platform.OS !== 'android') return;

  const payload = parseContextAutomationHeadlessTaskData(data);
  if (!payload) return;

  const [
    { getPendingInitialStoreLoad, getStorageAdapter, isSandboxMode, isWorkspaceTransitionActive, noopStorage, setStorageAdapter, useTaskStore },
    {
      defaultContextAutomationText,
      handleContextAutomationPayload,
      wasContextAutomationRecentlyHandled,
    },
    { mobileStorage, quiesceMobileStorage },
    { getMobileWorkspaceBootstrap },
  ] = await Promise.all([
    import('@mindwtr/core'),
    import('./context-automation-handler'),
    import('./storage-adapter'),
    import('./sandbox-workspace'),
  ]);

  const broadcast = payload.eventId ? (await import('@/modules/context-automation')).default : null;
  // Android has already admitted this event. A recovered delivery may have
  // entered the JS throttle before its previous attempt was interrupted.
  if (!(payload.eventId && data.redelivered) && wasContextAutomationRecentlyHandled(payload)) {
    if (payload.eventId) await broadcast?.finishEvent(payload.eventId);
    return;
  }

  const bootstrap = getMobileWorkspaceBootstrap();
  if (bootstrap) await bootstrap;
  if (isSandboxMode() || isWorkspaceTransitionActive()) return;
  // Only a new headless JS runtime owns an unconfigured store. In particular,
  // an Android delivery is also allowed while the foreground root is running.
  if (getStorageAdapter() === noopStorage) setStorageAdapter(mobileStorage);
  const personal = () => getStorageAdapter() === mobileStorage && !isSandboxMode() && !isWorkspaceTransitionActive();
  if (!personal()) return;
  try {
    const initialLoad = getPendingInitialStoreLoad();
    if (initialLoad) {
      await initialLoad;
    } else {
      let applied = false;
      await useTaskStore.getState().fetchData({ silent: true, isResultStillRelevant: personal, onApplied: () => { applied = true; } });
      if (!applied) return;
    }
    if (!personal()) return;
    await handleContextAutomationPayload(payload, defaultContextAutomationText);
    if (payload.eventId) await broadcast?.finishEvent(payload.eventId);
  } finally {
    // Headless task: the RN instance (and its Hermes runtime) is torn down as soon
    // as this resolves, so nothing may still be resolving inside op-sqlite.
    if (!getMobileWorkspaceBootstrap() && personal()) await quiesceMobileStorage();
  }
}

AppRegistry.registerHeadlessTask(CONTEXT_AUTOMATION_HEADLESS_TASK_NAME, () => runContextAutomationHeadlessTask);
