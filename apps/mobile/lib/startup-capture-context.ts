import {
  AREA_FILTER_ALL, AREA_FILTER_NONE, areaFilterSelectionToValue, buildQuickAddParseOptions,
  getDefaultTaskAreaMode, getPendingInitialStoreLoad, resolveAreaFilterSelection, resolveDefaultNewTaskAreaId,
  useTaskStore, type AppData, type Area,
} from '@mindwtr/core';

export function getHydratedCaptureArea(settings: AppData['settings'], areas: Area[]) {
  if (getDefaultTaskAreaMode(settings) !== 'active') return resolveDefaultNewTaskAreaId(settings, areas) ?? null;
  const value = areaFilterSelectionToValue(resolveAreaFilterSelection(settings.filters, areas));
  return value === AREA_FILTER_ALL || value === AREA_FILTER_NONE ? null : value;
}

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
