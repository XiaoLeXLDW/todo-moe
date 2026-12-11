import type { AppData } from '@mindwtr/core';
import { mobileStorage } from './storage-adapter';

/** Capture the source generation before a queued or multi-step document operation. */
export function captureMobileStorageReadGuard() {
  const generation = mobileStorage.getRecoveryState?.().generation;
  return (source?: AppData) => {
    const state = mobileStorage.getRecoveryState?.();
    if (state?.readOnly || state?.generation !== generation || (source && mobileStorage.isReadOnlySnapshot?.(source))) {
      throw Object.assign(new Error('Local storage is recovering. Reload before retrying.'), { code: 'storage.recoveryRequired' });
    }
  };
}
