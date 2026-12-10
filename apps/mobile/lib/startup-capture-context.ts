import { buildQuickAddParseOptions, getPendingInitialStoreLoad, useTaskStore } from '@mindwtr/core';

// A form opened on a preview keeps its draft and picker choices. Resolve typed
// +Project names and people against the real library before creating anything.
export const getPendingCaptureContext = () => getPendingInitialStoreLoad()?.then(() => {
  const state = useTaskStore.getState();
  return {
    projects: state.projects,
    areas: state.areas,
    settings: state.settings,
    parseOptions: buildQuickAddParseOptions(state.settings, state),
  };
});

export type StartupCaptureContext = Awaited<ReturnType<typeof getPendingCaptureContext>>;
