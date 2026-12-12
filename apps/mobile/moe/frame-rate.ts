import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';

type FrameRateModule = { requestMotionFrames?: (durationMs: number) => Promise<void> };
let native: FrameRateModule | null = null;
try {
  if (Platform.OS === 'android' && Number(Platform.Version) >= 34) {
    native = requireOptionalNativeModule<FrameRateModule>('MoeGlass');
  }
} catch { /* Unsupported runtime. */ }

/** One bounded hint per interaction. Never put a bridge call in a frame loop. */
export function requestMotionFrames(durationMs: number) {
  if (durationMs <= 0 || !Number.isFinite(durationMs)) return;
  try {
    void native?.requestMotionFrames?.(Math.ceil(durationMs)).catch(() => {});
  } catch { /* An unavailable display hint must not block an action. */ }
}
