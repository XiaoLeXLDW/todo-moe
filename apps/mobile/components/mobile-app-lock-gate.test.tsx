import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { TouchableOpacity } from 'react-native';
import { afterEach, expect, it, vi } from 'vitest';
import { MobileAppLockGate } from './mobile-app-lock-gate';
import { authenticateWithDeviceLock } from '@/lib/mobile-app-lock';

vi.mock('@/contexts/language-context', () => ({ useLanguage: () => ({ t: (key: string) => key }) }));
vi.mock('@/hooks/use-theme-colors', () => ({ useThemeColors: () => ({}) }));
vi.mock('@/hooks/use-filled-button-colors', () => ({ useFilledButtonColors: () => ({}) }));
vi.mock('@/lib/mobile-app-lock', async (actual) => ({
  ...await actual<typeof import('@/lib/mobile-app-lock')>(),
  authenticateWithDeviceLock: vi.fn(),
}));
vi.mock('expo-local-authentication', () => ({}));
vi.mock('react-native-safe-area-context', () => ({ SafeAreaView: 'SafeAreaView' }));
vi.mock('lucide-react-native', () => ({ LockKeyhole: () => null }));

let tree: ReactTestRenderer;
afterEach(() => { if (tree) act(() => tree.unmount()); vi.clearAllMocks(); });

it('mounts private routes only after a trusted enabled policy and successful authentication', async () => {
  const PrivateRoutes = vi.fn(() => null);
  const gate = (policyReady: boolean, enabled: boolean) => (
    <MobileAppLockGate policyReady={policyReady} enabled={enabled}><PrivateRoutes /></MobileAppLockGate>
  );
  act(() => { tree = create(gate(false, false)); });
  expect(PrivateRoutes).not.toHaveBeenCalled();
  act(() => tree.update(gate(false, true)));
  expect(PrivateRoutes).not.toHaveBeenCalled();
  act(() => tree.update(gate(true, true)));
  vi.mocked(authenticateWithDeviceLock).mockResolvedValueOnce({ success: false, reason: 'cancelled' });
  await act(async () => { await tree.root.findByType(TouchableOpacity).props.onPress(); });
  expect(PrivateRoutes).not.toHaveBeenCalled();
  vi.mocked(authenticateWithDeviceLock).mockResolvedValueOnce({ success: true });
  await act(async () => { await tree.root.findByType(TouchableOpacity).props.onPress(); });
  expect(PrivateRoutes).toHaveBeenCalledTimes(1);
});

it('releases a confirmed unlocked workspace without requesting device authentication', () => {
  const PrivateRoutes = vi.fn(() => null);
  act(() => { tree = create(<MobileAppLockGate policyReady={false} enabled={false}><PrivateRoutes /></MobileAppLockGate>); });
  expect(PrivateRoutes).not.toHaveBeenCalled();
  act(() => tree.update(<MobileAppLockGate policyReady enabled={false}><PrivateRoutes /></MobileAppLockGate>));
  expect(PrivateRoutes).toHaveBeenCalledTimes(1);
  expect(authenticateWithDeviceLock).not.toHaveBeenCalled();
});

it('allows a read-only recovery view before policy loads only after explicit device verification', async () => {
  const PrivateRecoveryView = vi.fn(() => null);
  act(() => {
    tree = create(<MobileAppLockGate policyReady={false} enabled={false} verifyRecoveryView>
      <PrivateRecoveryView />
    </MobileAppLockGate>);
  });
  expect(PrivateRecoveryView).not.toHaveBeenCalled();
  vi.mocked(authenticateWithDeviceLock).mockResolvedValueOnce({ success: false, reason: 'cancelled' });
  await act(async () => { await tree.root.findByType(TouchableOpacity).props.onPress(); });
  expect(PrivateRecoveryView).not.toHaveBeenCalled();
  vi.mocked(authenticateWithDeviceLock).mockResolvedValueOnce({ success: true });
  await act(async () => { await tree.root.findByType(TouchableOpacity).props.onPress(); });
  expect(PrivateRecoveryView).toHaveBeenCalledTimes(1);
});
