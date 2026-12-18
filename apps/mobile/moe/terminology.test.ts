import { describe, expect, it } from 'vitest';
import { zhHans } from '../../../packages/core/src/i18n/locales/zh-Hans';
import { zhHant } from '../../../packages/core/src/i18n/locales/zh-Hant';
import { en } from '../../../packages/core/src/i18n/locales/en';
import { adaptMobileEntityTerminology } from './terminology';

describe('Chinese mobile entity terminology', () => {
  it.each([
    ['status.inbox', '收件箱'], ['inbox.processButton', '整理收件箱'],
    ['projects.addPlaceholder', '添加新清单...'], ['projects.empty', '还没有清单'],
    ['projects.areaFilter', '文件夹筛选'], ['projects.allAreas', '所有文件夹'],
    ['projects.emptyHintFiltered', '可切换文件夹筛选或在此文件夹创建清单。'],
    ['projects.projectName', '清单名称'], ['areas.namePlaceholder', '文件夹名称'],
    ['projects.editArea', '编辑文件夹'], ['projects.noArea', '无文件夹'],
    ['taskEdit.projectLabel', '清单'], ['taskEdit.noProjectOption', '无清单'],
    ['taskEdit.areaLabel', '文件夹'], ['taskEdit.noAreaOption', '无文件夹'],
    ['taskEdit.sectionLabel', '分组'], ['taskEdit.noSectionOption', '无分组'],
    ['projects.addSection', '添加分组'], ['projects.sectionPlaceholder', '分组标题'],
    ['projects.moveSectionUp', '上移分组'], ['agenda.expandOtherSections', '展开各分组'],
    ['focus.group.project', '清单'], ['focus.group.area', '文件夹'],
  ])('adapts the visible create/empty/filter/editor/accessible label %s', (key, expected) => {
    expect(adaptMobileEntityTerminology(key, zhHans[key], 'zh-Hans')).toBe(expected);
  });

  it.each([['zh-Hans', zhHans], ['zh-Hant', zhHant]] as const)('covers current entity-editor labels in %s without mutating core translations', (language, translations) => {
    const original = JSON.stringify(translations);
    const keys = Object.keys(translations).filter((key) => /^(projects|areas|sections)\./.test(key));
    for (const key of keys) {
      const display = adaptMobileEntityTerminology(key, translations[key], language);
      expect(display, `${language}: ${key}`).not.toMatch(/项目|項目|專案|领域|領域|区域|區域|分区|分區|分节|分節/);
    }
    expect(JSON.stringify(translations)).toBe(original);
    expect(adaptMobileEntityTerminology('projects.areaFilter', translations['projects.areaFilter'], language)).toContain(language === 'zh-Hant' ? '文件夾' : '文件夹');
  });

  it('preserves English and every other non-Chinese locale', () => {
    for (const key of ['projects.addPlaceholder', 'projects.empty', 'projects.areaFilter', 'taskEdit.sectionLabel', 'taskEdit.checklist', 'taskEdit.addItem']) {
      expect(adaptMobileEntityTerminology(key, en[key], 'en')).toBe(en[key]);
      expect(adaptMobileEntityTerminology(key, '用户项目与领域', 'de')).toBe('用户项目与领域');
    }
  });

  it.each([['zh', zhHans], ['zh-Hans', zhHans], ['zh-Hant', zhHant]] as const)('distinguishes checklist controls, hints and import counts from Projects in %s', (language, translations) => {
    const item = language === 'zh-Hant' ? '檢查項' : '检查项';
    const project = language === 'zh-Hant' ? '清單' : '清单';
    const translate = (key: string) => adaptMobileEntityTerminology(key, translations[key], language);
    expect(translate('taskEdit.checklist')).toBe(item);
    expect(translate('taskEdit.projectLabel')).toBe(project);
    expect(translate('nav.projects')).toBe(project);
    const keys = Object.keys(translations).filter(key => /checklist/i.test(key));
    for (const key of [...keys, 'taskEdit.tab.list', 'taskEdit.addItem', 'taskEdit.itemNamePlaceholder', 'taskEdit.shoppingListPrompt']) {
      const text = translate(key);
      expect(text, key).toContain(item);
      expect(text, key).not.toContain(project);
      expect(text.match(/{{\w+}}/g)).toEqual(translations[key].match(/{{\w+}}/g));
    }
    expect(translate('settings.backupMobile.ticktickProjectsWillBeCreated')).toContain(`TickTick ${project}`);
    const title = '清单项 · 清單子項 · 项目';
    expect(adaptMobileEntityTerminology('task.title', title, language)).toBe(title);
  });

  it('preserves user values, placeholders, provider names, import formats and generic item meanings', () => {
    const userTitle = '项目预算、领域研究与分区方案';
    for (const key of ['task.title', 'projects.userTypedTitle', userTitle]) {
      expect(adaptMobileEntityTerminology(key, userTitle, 'zh-Hans')).toBe(userTitle);
    }
    const label = adaptMobileEntityTerminology('task.aria.openProject', zhHans['task.aria.openProject'], 'zh-Hans');
    expect(label.replace('{{name}}', userTitle)).toBe(`打开清单${userTitle}`);
    expect(adaptMobileEntityTerminology('projects.title', '项目 {{项目}} {{name}}', 'zh-Hans')).toBe('清单 {{项目}} {{name}}');
    expect(adaptMobileEntityTerminology('settings.backupMobile.importedTaskProjectSectionAreaCounts',
      zhHans['settings.backupMobile.importedTaskProjectSectionAreaCounts'], 'zh-Hans'))
      .toBe('已导入 {{taskCount}} 个任务、{{projectCount}} 个清单、{{sectionCount}} 个分组和 {{areaCount}} 个文件夹。');
    for (const key of ['settings.syncBackendGroupAdvancedDesc', 'settings.importMindwtrCsvDesc', 'starter.projectNotes', 'markdown.toolbar.bulletList']) {
      expect(adaptMobileEntityTerminology(key, zhHans[key], 'zh-Hans'), key).toBe(zhHans[key]);
    }
    expect(adaptMobileEntityTerminology('about.source', 'Mindwtr 项目 https://github.com/dongdongbh/Mindwtr', 'zh-Hans')).toBe('Mindwtr 项目 https://github.com/dongdongbh/Mindwtr');
    expect(adaptMobileEntityTerminology('search.switchedToAllAreas', zhHans['search.switchedToAllAreas'], 'zh-Hans')).toBe('已切换到「所有文件夹」以显示所选内容。');
  });

  it.each([['zh-Hans', zhHans], ['zh-Hant', zhHant]] as const)('keeps counts, lists, tasks and Trash distinct in %s', (language, catalog) => {
    const tr = (key: string) => adaptMobileEntityTerminology(key, catalog[key], language);
    for (const key of Object.keys(catalog).filter(key => /^(settings\.(backupMobile|backupDiagnostics|importDiagnostics)|trash|review)\./.test(key))) {
      expect(tr(key).match(/{{\w+}}/g), key).toEqual(catalog[key].match(/{{\w+}}/g));
      expect(tr(key), key).not.toMatch(/项目|項目|專案|领域|領域|收集箱|垃圾桶|清单项|清單項/);
    }
    expect(tr('quickAdd.placeholder')).toContain(language === 'zh-Hant' ? '+清單' : '+清单');
    expect(tr('sandbox.confirmDescription')).toContain(language === 'zh-Hant' ? '清單' : '清单');
    expect(tr('starter.processInbox.check1')).toContain(language === 'zh-Hant' ? '收件匣' : '收件箱');
    expect(tr('review.summaryInboxCount')).toContain(language === 'zh-Hant' ? '任務' : '任务');
    expect(tr('nav.trash')).toBe(tr('trash.title'));
    expect(tr('someday.empty')).toContain(language === 'zh-Hant' ? '任務' : '任务');
    expect(tr('task.deleteConfirmBody')).toContain(tr('nav.trash'));
    expect(tr('projects.deleted')).toContain(tr('nav.trash'));
    expect(tr('settings.exportCsvDesc')).toContain('Mindwtr CSV');
  });
});
