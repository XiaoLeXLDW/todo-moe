import { describe, expect, it, vi } from 'vitest';
import { getMobileRecoveryText, resolveMobileRecoveryMessage } from './recovery-text';

vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: { todoMoe: { channel: 'development' } } } } }));

describe('local recovery messages', () => {
  it('uses the active variant and distinct Simplified and Traditional Chinese for recovery and draft conflicts', () => {
    for (const language of ['en', 'zh', 'zh-Hant']) {
      const text = getMobileRecoveryText(language);
      expect(resolveMobileRecoveryMessage({ code: 'storage.recoveryRequired' }, language)).toBe(text.recoveryRequired);
      expect(text.recoveryRequired).toContain('Todo Moe Dev');
      expect(resolveMobileRecoveryMessage({ code: 'STARTUP_EDIT_CONFLICT' }, language)).toBe(text.conflict);
    }
    expect(getMobileRecoveryText('zh-Hant').retry).toBe('重試');
    expect(getMobileRecoveryText('zh-Hans').retry).toBe('重试');
    expect(getMobileRecoveryText('zh-Hans').banner).toContain('点此重试');
    expect(getMobileRecoveryText('zh-Hant').viewRecovery).toContain('驗證身分');
    expect(getMobileRecoveryText('en').viewRecovery).toContain('Verify your identity');
    expect(resolveMobileRecoveryMessage('user-entered task', 'zh-Hant')).toBeUndefined();
  });
});
