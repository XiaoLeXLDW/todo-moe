import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { zhHans } from '../../../packages/core/src/i18n/locales/zh-Hans';
import { en } from '../../../packages/core/src/i18n/locales/en';
import { LanguageProvider, useLanguage } from '../contexts/language-context';
import { mobileUiTranslation } from './ui-text';

vi.mock('@mindwtr/core', () => ({
  // The core catalog's runtime key is zh; zh-Hans is its source filename.
  getSystemDefaultLanguage: () => 'zh',
  loadStoredLanguage: async () => 'zh',
  saveStoredLanguage: async () => {},
  loadTranslations: async (language: string) => language === 'zh' ? zhHans : en,
}));
vi.mock('../lib/workspace-session-storage', () => ({ workspaceSessionStorage: {} }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { name: 'Todo Moe Dev' } } }));
vi.mock('../lib/app-log', () => ({ logError: vi.fn() }));
vi.mock('../lib/startup-profiler', () => ({
  markStartupPhase: vi.fn(),
  measureStartupPhase: async (_name: string, action: () => Promise<unknown>) => action(),
}));

let tree: ReactTestRenderer | undefined;
afterEach(() => { if (tree) act(() => tree?.unmount()); tree = undefined; });

describe('mobile language provider entity labels', () => {
  it('resolves the device-reported labels before interpolating user text, while English stays upstream', async () => {
    let language!: ReturnType<typeof useLanguage>;
    function Probe() { language = useLanguage(); return null; }
    await act(async () => { tree = create(<LanguageProvider><Probe /></LanguageProvider>); });
    expect(language.isReady).toBe(true);
    expect(language.t('projects.addPlaceholder')).toBe('添加新清单...');
    expect(language.t('settings.gtdDesc')).toContain('Todo Moe Dev');
    expect(language.t('settings.cloudTokenHint')).toContain('Todo Moe Dev');
    expect(language.t('settings.syncMobile.restoreBackup')).toBe('从备份恢复');
    expect(language.t('settings.syncMobile.replaceLocalDataFromABackupJsonFile')).toContain('完整替换本机数据');
    expect(language.t('mobile.backup.title')).toBe('备份与恢复');
    expect(language.t('mobile.empty.showAll')).toBe('查看全部文件夹');
    expect(language.t('mobile.empty.clear')).toBe('清除筛选');
    expect(language.t('filters.active')).toBe('当前筛选条件');
    expect(language.t('areas.newHint')).toContain('清单');
    expect(language.t('people.newHint')).toContain('委派');
    expect(language.t('savedFilters.deleteTitle')).toContain('删除');
    expect(language.t('savedFilters.namePlaceholder')).toBe('筛选名称');
    expect(language.t('mobile.search.queryOnly')).toContain('不会保存');
    expect(language.t('mobile.section.deleteFailed')).toContain('分组');
    expect(language.t('projects.empty')).toBe('还没有清单');
    expect(language.t('projects.areaFilter')).toBe('文件夹筛选');
    expect(language.t('projects.allAreas')).toBe('所有文件夹');
    expect(language.t('taskEdit.sectionLabel')).toBe('分组');
    expect(language.t('sandbox.description')).toBe('使用虚构的任务和清单体验 Todo Moe Dev。你的个人数据会单独保存。');
    expect(language.t('settings.gettingStartedContentDesc')).toBe('创建或恢复引导式“快速上手”清单和示例收件箱任务。');
    expect(zhHans['settings.gettingStartedContentDesc']).toBe('创建或恢复引导式“快速上手”项目和示例收集箱项目。');
    expect(zhHans['sandbox.description']).toBe('使用虚构的任务和项目体验 Mindwtr。你的个人数据会单独保存。');
    expect(language.t('settings.syncMobile.importFromMindwtrCsv')).toBe(zhHans['settings.syncMobile.importFromMindwtrCsv']);
    expect(language.t('settings.importDataDesc')).toBe(zhHans['settings.importDataDesc']);

    for (const key of ['agenda.emptyStart', 'inbox.emptyAddHintVoice', 'trash.restoreToInbox', 'review.inboxStepDesc']) {
      expect(language.t(key), key).toContain('收件箱');
    }
    expect(language.t('settings.backupMobile.backupPreviewCounts')).toBe('包含 {{taskCount}} 个任务和 {{projectCount}} 个清单。');
    expect(language.t('settings.syncMobile.importTicktickCsvOrZipBackupsIntoMindwtrAreas'))
      .toBe('将 TickTick 的 CSV 或 ZIP 备份导入为 Todo Moe Dev 的文件夹、清单和任务。');
    expect(language.t('settings.syncMobile.importMindwtrCsvFileIntoMindwtrAreasProjectsAndTasks'))
      .toBe('将通用的 Mindwtr CSV 文件导入为 Todo Moe Dev 的文件夹、清单、分组和任务。');
    expect(language.t('share.readFailed')).toContain('文件');
    expect(language.t('settings.calendarMobile.mindwtrCalendarColorDesc')).toBe('适用于 Todo Moe Dev 创建的日历；共享账户日历仍保留自己的颜色。');
    expect(language.t('settings.calendarMobile.calendarColorSavedMessage')).toBe('Todo Moe Dev 创建日历时将使用此颜色。');
    expect(language.t('settings.calendarMobile.mindwtrCalendarColor')).toBe(zhHans['settings.calendarMobile.mindwtrCalendarColor']);
    const literal = 'Mindwtr 收集箱项目';
    expect(language.t('task.aria.openProject').replace('{{name}}', literal)).toBe(`打开清单${literal}`);
    expect(language.t(literal)).toBe(literal);

    const userTitle = '项目预算、领域研究与分区方案';
    expect(language.t('task.aria.openProject').replace('{{name}}', userTitle)).toBe(`打开清单${userTitle}`);
    expect(language.t(userTitle)).toBe(userTitle);
    expect(language.t('settings.syncBackendGroupAdvancedDesc')).toBe(zhHans['settings.syncBackendGroupAdvancedDesc']);
    expect(zhHans['projects.addPlaceholder']).toBe('添加新项目...');

    await act(async () => { await language.setLanguage('en'); });
    expect(language.language).toBe('en');
    expect(language.t('projects.addPlaceholder')).toBe(en['projects.addPlaceholder']);
    expect(language.t('taskEdit.sectionLabel')).toBe(en['taskEdit.sectionLabel']);
    expect(language.t('settings.gettingStartedContentDesc')).toBe(en['settings.gettingStartedContentDesc']);
    expect(language.t(userTitle)).toBe(userTitle);
  });

  it.each(['zh', 'zh-Hans', 'zh-Hant', 'en'])('only advertises Android providers on Android in %s', language => {
    const keys = ['settings.menuDesc.sync', 'settings.deviceCalendarsDesc', 'settings.syncSetupGuideDesc',
      'settings.importSetupGuideDesc', 'settings.syncMobile.scheduledBackgroundSyncIsAvailableForWebdavSelfHostedCloud',
      'onboarding.syncDesc', 'onboarding.importDescMobile'];
    for (const key of keys) {
      expect(mobileUiTranslation(key, language, false)).toBeUndefined();
      expect(mobileUiTranslation(key, language, true), key).toBeTruthy();
      expect(mobileUiTranslation(key, language, true), key).not.toMatch(/Apple|iCloud|CloudKit|Dropbox/);
    }
    expect(mobileUiTranslation('onboarding.importDescMobile', language, true)).toContain('Mindwtr CSV');
    expect(mobileUiTranslation('mobile.import.counts', language)).toContain('{{skipped}}');
    expect(mobileUiTranslation('constructor', language)).toBeUndefined();
  });

  it('shows recovery and conflict text in the selected language and uses the installed brand', async () => {
    let language!: ReturnType<typeof useLanguage>;
    function Probe() { language = useLanguage(); return null; }
    await act(async () => { tree = create(<LanguageProvider><Probe /></LanguageProvider>); });
    expect(language.t('storage.recoveryBanner')).toContain('重试');
    expect(language.t('storage.editConflict')).toContain('保存');
    await act(async () => { await language.setLanguage('zh-Hant'); });
    expect(language.t('storage.recoveryBanner')).toContain('重試');
    expect(language.t('storage.editConflict')).toContain('儲存');
    expect(language.t('storage.recoveryRequired')).toContain('Todo Moe Dev');
    await act(async () => { await language.setLanguage('en'); });
    expect(language.t('persistence.failureMessage')).toContain('Todo Moe Dev');
  });
});
