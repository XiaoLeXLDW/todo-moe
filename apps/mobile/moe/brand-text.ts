import Constants from 'expo-constants';
import brand from './brand/config.json';

type BrandConfig = { name?: string; android?: { package?: string }; extra?: { todoMoe?: { channel?: string } } };

export function resolveMobileAppName(config?: BrandConfig | null): string {
  const dev = config?.extra?.todoMoe?.channel === 'development' || config?.android?.package?.endsWith('.dev');
  const expected = dev ? `${brand.name} Dev` : brand.name;
  // Ignore a stale upstream Expo config while keeping the actual fork variant.
  return config?.name === brand.name || config?.name === `${brand.name} Dev` ? config.name : expected;
}
export const getMobileAppName = () => resolveMobileAppName(Constants.expoConfig);

/** Only application self-references. Provider names, backup formats, attribution
 * and task content must never pass through a global name replacement. */
export const MOBILE_APP_NAME_KEYS = new Set([
  'app.name', 'onboarding.title', 'onboarding.startFreshTitle', 'sandbox.description',
  'settings.gtdDesc', 'settings.cloudTokenHint', 'settings.analyticsHeartbeatDesc',
  'appLock.title', 'appLock.description', 'appLock.prompt', 'appLock.enablePrompt', 'appLock.cancelled',
  'settings.mobile.appLockDesc', 'settings.automationCaptureDesc', 'storage.recoveryRequired', 'persistence.failureMessage',
  'quickAdd.audioQueued', 'obsidian.bringIntoMindwtr', 'obsidian.bringIntoMindwtrSuccess',
  'obsidian.bringIntoMindwtrAlreadyExists', 'obsidian.bringIntoMindwtrFailed',
  'taskEdit.suppressMindwtrRemindersViewValue', 'review.calendarTasks',
  'settings.calendarMobile.mindwtrCalendarColorDesc', 'settings.calendarMobile.calendarColorSavedMessage',
  'digest.morningBody', 'digest.eveningBody', 'digest.weeklyReviewBody',
  'share.readFailed', 'shortcuts.missingTitle', 'persistence.failureMessage',
  'settings.notificationsDisabledMessage', 'settings.exactAlarmsDesc', 'settings.automationCaptureDesc',
  'settings.pomodoroAlertPermissionDesc', 'settings.webdavHint', 'settings.cloudBaseUrlHint',
  'settings.aiMobile.aiAssistantPrivacyPromptForProvider', 'settings.aiMobile.toUseAiAssistantYourTaskTextAndOptionalNotes',
  'settings.syncMobile.onlyClearTheseIfYouNoLongerWantMindwtrTo',
  'settings.syncServerUnreachable', 'settings.calendarMobile.localIcsFilesAreReadOnly', 'settings.calendarSystemDeniedHint',
  'settings.syncEncryptionErrorBackendIncompatible', 'settings.syncEncryptionErrorTransitionIncomplete',
  'settings.syncEncryptionStateUnavailable', 'settings.syncActivationRequeuedBody',
  'settings.sync.folderPermissionDenied', 'settings.sync.incompleteAfterSwitch', 'settings.sync.remoteWriteDeferred',
  'settings.syncRemoteCleanupDeferred', 'settings.syncFileAttachmentTooLarge', 'settings.syncFileGenerationCorrupt',
  'settings.syncFileLockBusy', 'settings.syncFileLockActivationBusy', 'settings.syncFileLockCleanupDeferred',
  'settings.syncFileLockUnavailable', 'settings.syncEncryptionCleanupDeferred', 'settings.syncEncryptionFileCleanupDeferred',
  'settings.backupDiagnostics.unknownSize', 'settings.importDiagnostics.cannotRead',
  'settings.backupMobile.importedTasksStayInInboxSoYouCanProcessThem', 'settings.backupMobile.tasksWillStayOutsideProjects',
  'settings.syncMobile.importDgtGtdJsonOrZipExportsIntoMindwtrAreas', 'settings.syncMobile.importTicktickCsvOrZipBackupsIntoMindwtrAreas',
  'settings.syncMobile.importOmnifocusCsvJsonOrZipExportsIntoMindwtrProjects', 'settings.syncMobile.importTodoistCsvOrZipExportsIntoMindwtrProjects',
  'settings.syncMobile.importMindwtrCsvFileIntoMindwtrAreasProjectsAndTasks',
]);

export function brandMobileText(key: string, text: string, appName = getMobileAppName()): string {
  if (!MOBILE_APP_NAME_KEYS.has(key)) return text;
  if (key === 'app.name') return appName;
  if (key === 'settings.cloudTokenHint') return text.replace(/Mindwtr(?! Cloud)/g, appName);
  if (key === 'settings.syncMobile.importMindwtrCsvFileIntoMindwtrAreasProjectsAndTasks') {
    // The Spanish catalog puts the format's provider after CSV.
    const format = ['Mindwtr CSV', 'CSV genérico de Mindwtr'].find(label => text.includes(label));
    if (!format) return text;
    return text.split(format).map(part => part.replaceAll('Mindwtr', appName)).join(format);
  }
  return text.split('Mindwtr').join(appName);
}

/** Reminder scheduling reads translations before the React language provider exists. */
export function brandMobileTranslations<T extends Record<string, string>>(translations: T, appName = getMobileAppName()): T {
  const output = { ...translations };
  for (const key of MOBILE_APP_NAME_KEYS) {
    if (typeof output[key] === 'string') output[key as keyof T] = brandMobileText(key, output[key], appName) as T[keyof T];
  }
  return output;
}
