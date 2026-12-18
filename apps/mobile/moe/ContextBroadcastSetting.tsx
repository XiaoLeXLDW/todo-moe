import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { SettingRow, SettingToggleRow } from '@/components/settings/setting-row';
import { useSettingsLocalization } from '@/components/settings/settings.hooks';
import { styles } from '@/components/settings/settings.styles';
import { useToast } from '@/contexts/toast-context';
import { useThemeColors } from '@/hooks/use-theme-colors';
import contextBroadcasts from '@/modules/context-automation';

export function ContextBroadcastSetting() {
  const { isChineseLanguage } = useSettingsLocalization();
  const { showToast } = useToast();
  const tc = useThemeColors();
  const [enabled, setEnabled] = useState<boolean | 'loading' | 'unavailable'>('loading');
  const [updating, setUpdating] = useState(false);
  const pending = useRef(false);
  const label = isChineseLanguage ? '第三方上下文广播' : 'Third-party context broadcasts';
  const error = isChineseLanguage ? '无法读取或更改上下文广播设置。' : 'Could not read or change context broadcast settings.';

  useEffect(() => {
    if (!contextBroadcasts || enabled !== 'loading') return;
    let active = true;
    void contextBroadcasts.getEnabled()
      .then(value => { if (active) setEnabled(value); })
      .catch(() => { if (active) setEnabled('unavailable'); });
    return () => { active = false; };
  }, [enabled]);

  if (!contextBroadcasts) return null;

  const change = async (allow: boolean) => {
    if (!contextBroadcasts || typeof enabled !== 'boolean' || pending.current) return;
    pending.current = true;
    setUpdating(true);
    try {
      setEnabled(await contextBroadcasts.setEnabled(allow));
    } catch {
      // The component state may already have changed before native readback failed.
      setEnabled('loading');
      showToast({ message: error, tone: 'error' });
    } finally {
      pending.current = false;
      setUpdating(false);
    }
  };

  return <View style={[styles.settingCard, { backgroundColor: tc.cardBg, borderColor: tc.border, marginTop: 12 }]}>
    {typeof enabled === 'boolean' ? <SettingToggleRow
      label={label}
      description={isChineseLanguage
        ? '开启后，本机应用可以触发含匹配任务标题的上下文通知。升级后，如需继续使用原有广播规则，请在此开启。'
        : 'Allow apps on this device to trigger context notifications with matching task titles. After upgrading, enable this to resume existing broadcast rules.'}
      value={enabled}
      disabled={updating}
      onChange={allow => { void change(allow); }}
      switchTestID="android-context-broadcast-switch"
    /> : enabled === 'unavailable' ? <SettingRow
      label={label}
      description={isChineseLanguage ? '无法读取授权状态。点按重试。' : 'Could not read the permission. Tap to retry.'}
      accessibilityLabel={isChineseLanguage ? '重新读取上下文广播授权状态' : 'Retry reading context broadcast permission'}
      onPress={() => setEnabled('loading')}
    /> : <SettingRow
      label={label}
      description={isChineseLanguage ? '正在读取授权状态…' : 'Reading permission…'}
    />}
  </View>;
}
