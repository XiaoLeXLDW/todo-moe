import { describe, expect, it, vi } from 'vitest';
import { brandMobileText, brandMobileTranslations, getMobileAppName, resolveMobileAppName } from './brand-text';
import brand from './brand/config.json';
import { zhHans } from '../../../packages/core/src/i18n/locales/zh-Hans';
import { en } from '../../../packages/core/src/i18n/locales/en';
import { esOverrides } from '../../../packages/core/src/i18n/locales/es';

vi.mock('expo-constants', () => ({ default: { expoConfig: { name: 'Todo Moe Dev', android: { package: 'io.github.xiaolexldw.todomoe.dev' } } } }));

describe('mobile application name boundary', () => {
  it.each(['Todo Moe', 'Todo Moe Dev'])('keeps the Spanish source format and names %s as the import destination', (name) => {
    const key = 'settings.syncMobile.importMindwtrCsvFileIntoMindwtrAreasProjectsAndTasks';
    expect(brandMobileText(key, esOverrides[key], name))
      .toBe(`Importar un archivo CSV genérico de Mindwtr a áreas, proyectos, secciones y tareas de ${name}.`);
    const formatLabel = 'settings.syncMobile.importFromMindwtrCsv';
    expect(brandMobileText(formatLabel, esOverrides[formatLabel], name)).toBe('Importar desde Mindwtr CSV');
  });

  it.each(['Todo Moe', 'Todo Moe Dev'])('names the installed %s in real recovery and permission messages', (name) => {
    for (const catalog of [zhHans, en]) {
      for (const key of ['share.readFailed', 'settings.notificationsDisabledMessage', 'settings.automationCaptureDesc',
        'settings.pomodoroAlertPermissionDesc', 'settings.webdavHint', 'settings.cloudBaseUrlHint',
        'settings.aiMobile.aiAssistantPrivacyPromptForProvider', 'settings.aiMobile.toUseAiAssistantYourTaskTextAndOptionalNotes',
        'settings.syncMobile.onlyClearTheseIfYouNoLongerWantMindwtrTo',
        'settings.syncServerUnreachable', 'settings.calendarMobile.localIcsFilesAreReadOnly', 'settings.exactAlarmsDesc'] as const) {
        expect(brandMobileText(key, catalog[key], name), key).toContain(name);
        expect(brandMobileText(key, catalog[key], name), key).not.toContain('Mindwtr');
      }
    }
  });
  it('uses the installed Dev name and a configurable stable fallback', () => {
    expect(getMobileAppName()).toBe(`${brand.name} Dev`);
    expect(resolveMobileAppName(null)).toBe(brand.name);
    expect(resolveMobileAppName({ name: 'Todo Moe Dev', android: { package: brand.androidPackage } })).toBe(brand.name);
    expect(resolveMobileAppName({ name: 'Mindwtr', android: { package: 'io.github.xiaolexldw.todomoe.dev' } })).toBe(`${brand.name} Dev`);
  });
  it('brands onboarding and application-lock text in the original language', () => {
    expect(brandMobileText('onboarding.title', '欢迎使用 Mindwtr')).toBe('欢迎使用 Todo Moe Dev');
    expect(brandMobileText('onboarding.startFreshTitle', 'Start using Mindwtr')).toBe('Start using Todo Moe Dev');
    expect(brandMobileText('appLock.prompt', '解锁 Mindwtr')).toBe('解锁 Todo Moe Dev');
    expect(brandMobileText('settings.automationCaptureDesc', '下次打开 Mindwtr 时显示。')).toBe('下次打开 Todo Moe Dev 时显示。');
  });
  it('preserves backup formats, cloud providers, attribution, links and arbitrary task content', () => {
    const pairs = [
      ['onboarding.importDescMobile', 'Import a Mindwtr backup.'],
      ['settings.syncBackendGroupAdvancedDesc', 'Use your own Mindwtr Cloud endpoint.'],
      ['settings.calendarMobile.mindwtrCalendar', 'Mindwtr 日历'],
      ['settings.officialWebsite', 'Mindwtr'],
      ['about.source', 'https://github.com/dongdongbh/Mindwtr'],
      ['task.title', 'Review Mindwtr source code'],
    ];
    for (const [key, text] of pairs) expect(brandMobileText(key, text)).toBe(text);
  });
  it('brands reminder dictionaries without mutating the shared core translations', () => {
    const input = Object.freeze({ 'digest.morningBody': 'Open Mindwtr to plan your day.', 'settings.cloudTokenHint': 'Mindwtr Cloud', 'task.title': 'Mindwtr research' });
    const output = brandMobileTranslations(input, 'Todo Moe');
    expect(output['digest.morningBody']).toBe('Open Todo Moe to plan your day.');
    expect(output['settings.cloudTokenHint']).toBe('Mindwtr Cloud');
    expect(output['task.title']).toBe('Mindwtr research');
    expect(input['digest.morningBody']).toBe('Open Mindwtr to plan your day.');
  });
});
