import { describe, expect, it } from 'vitest';
import { getEnglishI18nValue } from '@mindwtr/core';
import { zhHans } from '../../../../packages/core/src/i18n/locales/zh-Hans';
import { adaptMobileEntityTerminology } from '@/moe/terminology';
import {
    buildSettingsMenuSearchText, findSettingsMenuMatch, settingsMenuMatchesQuery, type SettingsMenuRowId, type SettingsSearchAvailability,
} from './settings.constants';

const english = (key: string) => getEnglishI18nValue(key) ?? key;
const chinese = (key: string) => adaptMobileEntityTerminology(key, zhHans[key as keyof typeof zhHans] ?? key, 'zh');
const rows: SettingsMenuRowId[] = ['sync', 'data', 'appearance', 'motion', 'tasks', 'general', 'about'];

function visibleRows(query: string, lang = 'en', availability: SettingsSearchAvailability = { systemLocale: 'zh-CN', exactAlarms: true }) {
    const t = lang === 'zh' ? chinese : english;
    return rows.filter(id => settingsMenuMatchesQuery(buildSettingsMenuSearchText(id, '', undefined, t, lang, availability), query));
}

describe('mobile settings menu search', () => {
    it('only indexes debug logs in Dev', () => {
        const query = english('settings.debugLogging');
        expect(visibleRows(query)).toEqual([]);
        expect(visibleRows(query, 'en', { development: true })).toEqual(['data']);
    });

    it.each(['视频教程', '支持开发', '官方网站'])('omits the removed About destination %s', query => {
        expect(visibleRows(query, 'zh')).toEqual([]);
    });

    it.each([
        ['反馈问题', 'about'], ['晶体', 'appearance'], ['主色', 'appearance'], ['莫奈', 'appearance'], ['夸张', 'motion'],
        ['精确闹钟权限', 'tasks'], ['备份', 'data'], ['恢复', 'data'], ['快照', 'data'], ['恢复快照', 'data'],
        ['导入', 'data'], ['CSV', 'data'], ['导出', 'data'], ['礼花', 'motion'], ['高刷', 'motion'],
        ['120hz', 'motion'], ['液态玻璃', 'appearance'], ['深色', 'appearance'], ['检查项', 'tasks'],
        ['提醒', 'tasks'], ['通知', 'tasks'], ['锁', 'general'],
    ])('finds the Chinese control %s in its own row', (query, row) => {
        expect(visibleRows(query, 'zh')).toEqual([row]);
    });

    it.each([
        ['文件夹', 'manage'], ['清单', 'gtd'], ['检查项', 'gtd-task-editor'], ['提醒', 'notifications'],
        ['通知', 'notifications'], ['收件箱', 'gtd-inbox'], ['默认文件夹', 'gtd-capture'],
        ['回顾步骤', 'gtd-review'], ['番茄钟', 'gtd-pomodoro'], ['自动归档', 'gtd-archive'],
    ])('opens the exact task settings subpage for %s', (query, target) => {
        expect(findSettingsMenuMatch('tasks', '任务与提醒', chinese, query, 'zh-Hans')?.target).toBe(target);
    });

    it('keeps distinct folder and list settings searchable without hiding the task destination', () => {
        expect(visibleRows('文件夹', 'zh')).toEqual(['sync', 'tasks']);
        expect(visibleRows('清单', 'zh')).toEqual(['motion', 'tasks']);
        expect(findSettingsMenuMatch('tasks', '任务与提醒', chinese, '检查项', 'zh')?.path)
            .toBe('任务与提醒 → 任务行为 → 任务编辑布局');
        expect(findSettingsMenuMatch('data', '备份与恢复', chinese, '快照', 'zh')?.path).toBe('备份与恢复');
    });

    it('hides platform-only destinations on Android and on devices that lack system search', () => {
        for (const query of ['Apple', 'iCloud', 'CloudKit', 'iOS', 'macOS']) {
            expect(visibleRows(query, 'zh')).toEqual([]);
            expect(visibleRows(query, 'en')).toEqual([]);
        }
        expect(visibleRows('系统搜索', 'zh', { appSearch: false })).toEqual([]);
        expect(visibleRows('系统搜索', 'zh', { appSearch: true })).toEqual(['general']);
    });

    it.each([
        ['pomodoro', 'tasks'], ['todoist', 'data'], ['ticktick', 'data'], ['omnifocus', 'data'],
        ['areas', 'tasks'], ['openai-compatible', 'general'], ['local whisper', 'general'], ['clean up quick add', 'tasks'],
        ['editor typing help', 'tasks'], ['background sync', 'sync'], ['expose to system search', 'general'],
        ['report a problem', 'about'], ['crystal', 'appearance'],
    ])('keeps the mobile destination searchable for %s', (query, row) => {
        expect(visibleRows(query)).toEqual([row]);
    });

    it('indexes controls that the current language and system notification permission can expose', () => {
        const availability = { systemLocale: 'zh-CN', notificationPermission: { granted: false }, exactAlarms: true };
        expect(visibleRows('日历系统', 'zh', availability)).toEqual([]);
        expect(visibleRows('日历系统', 'zh', { ...availability, systemLocale: 'fa-IR' })).toEqual(['general']);
        expect(visibleRows('系统通知权限', 'zh', availability)).toEqual(['tasks']);
        expect(visibleRows('打开系统通知设置', 'zh', availability)).toEqual(['tasks']);
        expect(visibleRows('发送测试通知', 'zh', availability)).toEqual([]);
        expect(visibleRows('发送测试通知', 'zh', { ...availability, notificationPermission: { granted: true } })).toEqual(['tasks']);
        expect(visibleRows('打开系统通知设置', 'zh', { ...availability, notificationPermission: { granted: true } })).toEqual([]);
        expect(visibleRows('发送测试通知', 'zh', { ...availability, notificationPermission: { granted: null } })).toEqual([]);
        expect(visibleRows('精确闹钟权限', 'zh', { ...availability, exactAlarms: false })).toEqual([]);
        const persistentCapture = chinese('settings.persistentCaptureLabel');
        expect(visibleRows(persistentCapture, 'zh', { ...availability, persistentCapture: false })).toEqual([]);
        expect(visibleRows(persistentCapture, 'zh', { ...availability, persistentCapture: true })).toEqual(['tasks']);
    });

    it('resolves every indexed translation key and omits missing translations', () => {
        for (const id of rows) {
            buildSettingsMenuSearchText(id, '', undefined, key => {
                expect(getEnglishI18nValue(key), key).toBeTruthy();
                return key;
            });
            expect(buildSettingsMenuSearchText(id, '', undefined, key => key)).not.toContain('settings.');
        }
    });

    it('shows every row for a blank search and explains a nested control match', () => {
        expect(visibleRows('   ')).toEqual(rows);
        expect(findSettingsMenuMatch('tasks', 'Tasks & reminders', english, 'clean up quick add')).toEqual({
            title: 'Clean up quick add text', path: 'Tasks & reminders → Task behavior → Capture defaults', target: 'gtd-capture',
        });
        expect(findSettingsMenuMatch('appearance', '外观', chinese, '晶体', 'zh')).toEqual({ title: '晶体', path: '外观 → 玻璃效果' });
        expect(findSettingsMenuMatch('tasks', 'Tasks & reminders', english, '  ')).toBeNull();
    });
});
