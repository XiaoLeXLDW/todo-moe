import { brandMobileText } from './brand-text';

const messages = {
  en: {
    title: 'Local data recovery', detail: 'Your library is still recovering. Retry to load your data and apply waiting changes.',
    banner: 'Local data is not ready. Changes are waiting. Tap to retry.', retry: 'Retry', later: 'Later',
    conflict: 'This item changed while you were editing. Review the latest version before saving again.',
    recoveryRequired: 'Local data is recovering. Reload Mindwtr before retrying.',
    viewRecovery: 'Verify your identity to view available local data',
  },
  zh: {
    title: '正在恢复本机数据', detail: '资料库仍在恢复中。重试可重新载入数据并应用等待中的修改。',
    banner: '本机数据尚未就绪，修改正在等待。点此重试。', retry: '重试', later: '稍后',
    conflict: '编辑期间这条记录已更改。请核对最新内容后再保存。',
    recoveryRequired: '本机数据正在恢复，请重新载入 Mindwtr 后重试。',
    viewRecovery: '验证身份并查看可用的本机数据',
  },
  'zh-Hant': {
    title: '正在復原本機資料', detail: '資料庫仍在復原中。重試可重新載入資料並套用等候中的修改。',
    banner: '本機資料尚未就緒，修改正在等候。點此重試。', retry: '重試', later: '稍後',
    conflict: '編輯期間這筆記錄已變更。請核對最新內容後再儲存。',
    recoveryRequired: '本機資料正在復原，請重新載入 Mindwtr 後重試。',
    viewRecovery: '驗證身分並查看可用的本機資料',
  },
};

function recoveryLocale(language: string) {
  return /^zh-(Hant|TW|HK|MO)/i.test(language) ? 'zh-Hant' : /^zh/i.test(language) ? 'zh' : 'en';
}

const translationKeys: Record<string, keyof typeof messages.en> = {
  'storage.recoveryTitle': 'title', 'storage.recoveryDetail': 'detail', 'storage.recoveryBanner': 'banner',
  'storage.recoveryRequired': 'recoveryRequired', 'storage.editConflict': 'conflict', 'storage.viewRecovery': 'viewRecovery',
};

export function mobileRecoveryTranslation(key: string, language: string): string | undefined {
  const field = Object.prototype.hasOwnProperty.call(translationKeys, key) ? translationKeys[key] : undefined;
  return field && messages[recoveryLocale(language)][field];
}

export function getMobileRecoveryText(language: string) {
  const locale = recoveryLocale(language);
  const text = messages[locale];
  return { ...text, recoveryRequired: brandMobileText('storage.recoveryRequired', text.recoveryRequired) };
}

export function getMobileRecoveryErrorKey(error: unknown) {
  const code = typeof error === 'object' && error && 'code' in error ? error.code : error;
  if (code === 'storage.recoveryRequired') return 'storage.recoveryRequired';
  if (code === 'STARTUP_EDIT_CONFLICT') return 'storage.editConflict';
  return undefined;
}

export function resolveMobileRecoveryMessage(error: unknown, language: string) {
  const key = getMobileRecoveryErrorKey(error);
  return key && brandMobileText(key, messages[recoveryLocale(language)][translationKeys[key]]);
}
