import { useSheetDismissGesture } from '../../moe/useSheetDismissGesture';

/** Own DOWN on the non-interactive header only. Inputs, pickers and the
 * keyboard-constrained scroll area must keep their native gestures. */
export function useQuickCaptureDismissGesture(options: {
  enabled: boolean; presented: boolean; reduced: boolean; onDismiss: () => boolean | void;
}) {
  return useSheetDismissGesture({ ...options, claimHeader: true });
}
