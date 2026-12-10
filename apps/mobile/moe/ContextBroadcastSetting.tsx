import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { SettingToggleRow } from '@/components/settings/setting-row';
import { useSettingsLocalization } from '@/components/settings/settings.hooks';
import { styles } from '@/components/settings/settings.styles';
import { useToast } from '@/contexts/toast-context';
import { useThemeColors } from '@/hooks/use-theme-colors';
import contextBroadcasts from '@/modules/context-automation';

export function ContextBroadcastSetting() {
  const { isChineseLanguage } = useSettingsLocalization();
  const { showToast } = useToast();
  const tc = useThemeColors();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [updating, setUpdating] = useState(false);
  const pending = useRef(false);
  const error = isChineseLanguage ? '无法读取或更改上下文广播设置。' : 'Could not read or change context broadcast settings.';

  useEffect(() => {
    if (!contextBroadcasts) return;
    let active = true;
    void contextBroadcasts.getEnabled()
      .then(value => { if (active) setEnabled(value); })
      .catch(() => { if (active) showToast({ message: error, tone: 'error' }); });
    return () => { active = false; };
  }, [error, showToast]);

  if (!contextBroadcasts) return null;

  const change = async (allow: boolean) => {
    if (!contextBroadcasts || enabled === null || pending.current) return;
    pending.current = true;
    setUpdating(true);
    try {
      setEnabled(await contextBroadcasts.setEnabled(allow));
    } catch {
      showToast({ message: error, tone: 'error' });
    } finally {
      pending.current = false;
      setUpdating(false);
    }
  };

  return <View style={[styles.settingCard, { backgroundColor: tc.cardBg, marginTop: 12 }]}>
    <SettingToggleRow
      label={isChineseLanguage ? '第三方上下文广播' : 'Third-party context broadcasts'}
      description={isChineseLanguage
        ? '开启后，本机应用可以触发含匹配任务标题的上下文通知。升级后，如需继续使用原有广播规则，请在此开启。'
        : 'Allow apps on this device to trigger context notifications with matching task titles. After upgrading, enable this to resume existing broadcast rules.'}
      value={enabled === true}
      disabled={enabled === null || updating}
      onChange={allow => { void change(allow); }}
      switchTestID="android-context-broadcast-switch"
    />
  </View>;
}
