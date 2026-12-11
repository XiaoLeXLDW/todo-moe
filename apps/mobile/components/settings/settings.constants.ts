import { WHISPER_MODELS as CORE_WHISPER_MODELS, WHISPER_MODEL_BASE_URL, type WhisperModelDescriptor } from '@mindwtr/core/whisper-models';
import { canUseJalaliCalendar, LOCALES } from '@mindwtr/core';

import type { Language } from '@/contexts/language-context';

export type SettingsScreen =
    | 'main'
    | 'appearance'
    | 'motion'
    | 'tasks'
    | 'general'
    | 'notifications'
    | 'ai'
    | 'calendar'
    | 'advanced'
    | 'gtd'
    | 'gtd-archive'
    | 'gtd-capture'
    | 'gtd-inbox'
    | 'gtd-pomodoro'
    | 'gtd-review'
    | 'gtd-time-estimates'
    | 'gtd-task-editor'
    | 'manage'
    | 'sync'
    | 'data'
    | 'about';

export const SETTINGS_SCREEN_SET: Record<SettingsScreen, true> = {
    main: true,
    appearance: true,
    motion: true,
    tasks: true,
    general: true,
    notifications: true,
    ai: true,
    calendar: true,
    advanced: true,
    gtd: true,
    'gtd-archive': true,
    'gtd-capture': true,
    'gtd-inbox': true,
    'gtd-pomodoro': true,
    'gtd-review': true,
    'gtd-time-estimates': true,
    'gtd-task-editor': true,
    manage: true,
    sync: true,
    data: true,
    about: true,
};

// Only index controls reachable from these seven rows in the mobile settings menu.
export type SettingsMenuRowId = 'sync' | 'data' | 'appearance' | 'motion' | 'tasks' | 'general' | 'about';

type SearchLabel = string | readonly [chinese: string, english: string];
type SearchSection = { parent?: SearchLabel; section?: SearchLabel; labels: SearchLabel[]; aliases?: readonly [string, string] };

export type SettingsSearchAvailability = {
    systemLocale?: string;
    notificationPermission?: { granted: boolean | null } | null;
    exactAlarms?: boolean;
    persistentCapture?: boolean;
};

const taskBehaviorTitle = ['任务行为', 'Task behavior'] as const;

const mobileSettings: Record<SettingsMenuRowId, SearchSection[]> = {
    sync: [
        { section: 'settings.syncBackend', labels: [
            'settings.syncBackendWebdav', 'settings.syncFolderLocation', 'settings.webdavUrl', 'settings.webdavUsername',
            'settings.webdavPassword', 'settings.cloudUrl', 'settings.cloudToken', 'settings.syncEncryption',
        ] },
        { labels: ['settings.syncNow', 'settings.syncHistory', 'settings.syncMobile.backgroundSync', 'settings.recoverySnapshots', 'settings.syncPreferences'] },
    ],
    data: [
        { section: 'settings.backup', labels: ['settings.exportBackup', 'settings.exportCsv', 'settings.exportTaskNotes',
            'settings.syncMobile.restoreBackup', 'settings.mergeBackup'] },
        { section: 'settings.importData', labels: ['settings.syncMobile.importFromTodoist', 'settings.syncMobile.importFromTicktick',
            'settings.syncMobile.importFromDgtGtd', 'settings.syncMobile.importFromOmnifocus', 'settings.syncMobile.importFromMindwtrCsv'] },
        { labels: ['settings.gettingStartedContentAction', 'sandbox.open'] },
        { section: 'settings.diagnostics', labels: ['settings.debugLogging', 'settings.logFile'] },
    ],
    appearance: [
        { section: ['明暗模式', 'Appearance mode'], labels: [['跟随系统', 'System'], ['浅色', 'Light'], ['深色', 'Dark']] },
        { section: ['配色来源', 'Color source'], labels: [['系统动态色', 'System colors'], ['自定义颜色', 'Custom color']],
            aliases: ['莫奈 壁纸', 'Monet wallpaper'] },
        { section: ['自定义颜色', 'Custom color'], labels: [['选择主色', 'Choose an accent'], ['主色 HEX', 'Accent HEX'],
            ['色相', 'Hue'], ['色阶', 'Tone'], ['配色预览', 'Color preview'], ['应用颜色', 'Apply color']] },
        { section: ['玻璃效果', 'Glass'], labels: [['关闭', 'Off'], ['柔和', 'Soft'], ['晶体', 'Crystal']] },
    ],
    motion: [
        { section: ['动画强度', 'Motion'], labels: [['简洁', 'Reduced'], ['标准', 'Standard'], ['增强', 'Enhanced'], ['夸张', 'Maximal']],
            aliases: ['减少动态', 'animation'] },
        { section: ['触感反馈', 'Haptics'], labels: [['关闭', 'Off'], ['跟随系统', 'System'], ['清脆', 'Crisp'], ['清脆·强', 'Crisp strong']] },
        { labels: [['触感试听', 'Haptic audition'], ['清单完成庆祝', 'Celebrate completed lists'],
            ['清单下一步提示', 'Suggest the next action'], ['动画演示', 'Motion preview']] },
    ],
    tasks: [
        { section: taskBehaviorTitle, labels: ['settings.features', 'settings.focusTaskLimit', 'settings.defaultProjectFlowMode',
            'settings.defaultScheduleTime', 'settings.timeEstimatePresets', 'settings.autoArchive', 'settings.taskEditorLayout'] },
        { section: 'settings.gtdMobile.pomodoroSettings', labels: ['settings.featurePomodoro', 'settings.pomodoroCustomPreset',
            'settings.pomodoroLinkTask', 'settings.pomodoroAutoStartBreaks', 'settings.pomodoroAutoStartFocus', 'settings.pomodoroCompletionAlert'] },
        { parent: taskBehaviorTitle, section: 'settings.captureSettings', labels: ['settings.captureDefault', 'settings.defaultArea', 'settings.captureSaveAudio', 'settings.quickAddAutoClean',
            'settings.naturalLanguageDates', 'settings.markdownEditorAssist', 'settings.automationCapture'] },
        { section: 'settings.inboxProcessing', labels: ['settings.inboxTwoMinuteEnabled',
            'settings.inboxProjectFirst', 'settings.inboxContextStepEnabled', 'settings.inboxScheduleEnabled'] },
        { labels: ['settings.weeklyReviewConfig', 'settings.weeklyReviewIncludeContextsStep', 'settings.dailyReviewConfig',
            'settings.dailyReviewIncludeFocusStep'] },
        { section: ['文件夹、标签与情境', 'Folders, tags & contexts'], labels: ['areas.manage', 'contexts.title', 'tags.title',
            'people.title', 'viewSections.somedaySections', 'settings.unassignedAreaColor'] },
        { section: ['提醒与通知', 'Reminders & notifications'], labels: ['settings.notificationsEnable', 'settings.startDateNotifications',
            'settings.dueDateNotifications', 'settings.systemNotificationPermission', 'settings.openSystemNotificationSettings',
            'settings.exactAlarmPermission', 'settings.sendTestNotification', 'settings.persistentCaptureLabel', 'settings.weeklyReview',
            'settings.weeklyReviewDay', 'settings.weeklyReviewTime', 'settings.dailyDigest', 'settings.dailyDigestMorning', 'settings.dailyDigestEvening'] },
    ],
    general: [
        { labels: ['settings.theme', 'settings.language', 'settings.weekStart', 'settings.dateFormat', 'settings.timeFormat',
            'settings.calendarSystem', 'settings.mobile.showTaskAge', 'settings.mobile.appLock', 'settings.appSearchLabel', 'settings.privacy'] },
        { section: 'settings.ai', labels: ['settings.aiEnable', 'settings.aiProvider', 'settings.aiMobile.localCustomOpenaiCompatible',
            'settings.aiModel', 'settings.aiApiKey', 'settings.aiBaseUrl', 'settings.aiCopilotModel', 'settings.aiReasoning',
            'settings.aiExtraBodyParams', 'settings.aiAdvanced', 'settings.aiRequestTimeout',
            'settings.speechTitle', 'settings.speechEnable', 'settings.speechProvider', 'settings.aiMobile.localWhisper', 'settings.speechModel',
            'settings.speechOfflineModel', 'settings.speechLanguage', 'settings.speechMode', 'settings.speechFieldStrategy'] },
        { section: 'settings.calendar', labels: ['settings.calendarMobile.icsSubscriptions', 'settings.externalCalendars', 'settings.deviceCalendars',
            'settings.calendarMobile.pushTasksToCalendar', 'settings.calendarMobile.syncTarget'] },
        { labels: [['工具与集成', 'Tools & integrations']] },
    ],
    about: [
        { labels: [['下载与更新', 'Download & updates'], ['使用帮助', 'Help'], ['反馈问题', 'Report a problem'],
            ['源代码', 'Source code'], ['隐私说明', 'Privacy information'], ['开源许可与致谢', 'Open-source licenses & credits'],
            ['构建信息', 'Build information']] },
    ],
};

export type SettingsMenuMatch = { title: string; path: string };

function rowEntries(id: SettingsMenuRowId, rowTitle: string, t: (key: string) => string, language: string, availability: SettingsSearchAvailability) {
    const isVisible = (label: SearchLabel) => {
        switch (label) {
            case 'settings.calendarSystem':
                return canUseJalaliCalendar({ language, systemLocale: availability.systemLocale });
            case 'settings.systemNotificationPermission':
                return Boolean(availability.notificationPermission);
            case 'settings.openSystemNotificationSettings':
                return Boolean(availability.notificationPermission && availability.notificationPermission.granted !== true);
            case 'settings.sendTestNotification':
                return availability.notificationPermission?.granted === true;
            case 'settings.exactAlarmPermission':
                return availability.exactAlarms === true;
            case 'settings.persistentCaptureLabel':
                return availability.persistentCapture === true;
            default:
                return true;
        }
    };
    const translate = (label: SearchLabel) => {
        if (typeof label !== 'string') return label[language.startsWith('zh') ? 0 : 1];
        const value = t(label);
        return value !== label ? value : '';
    };
    return mobileSettings[id].flatMap(({ parent, section, labels, aliases }) => {
        const heading = section && translate(section);
        const parentPath = parent ? `${rowTitle} → ${translate(parent)}` : rowTitle;
        const path = heading ? `${parentPath} → ${heading}` : parentPath;
        const entries = labels.filter(isVisible).map(translate).filter(Boolean).map(title => ({ title, path, aliases: '' }));
        return heading ? [{ title: heading, path: parentPath, aliases: aliases ? translate(aliases) : '' }, ...entries] : entries;
    });
}

export function buildSettingsMenuSearchText(
    id: SettingsMenuRowId, title: string, description: string | undefined, t: (key: string) => string, language = 'en',
    availability: SettingsSearchAvailability = {},
): string {
    return [title, description ?? '', ...rowEntries(id, title, t, language, availability).flatMap(entry => [entry.title, entry.aliases])].join(' ').toLowerCase();
}

export function findSettingsMenuMatch(
    id: SettingsMenuRowId, rowTitle: string, t: (key: string) => string, query: string, language = 'en',
    availability: SettingsSearchAvailability = {},
): SettingsMenuMatch | null {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    const matches = rowEntries(id, rowTitle, t, language, availability).filter(({ title, aliases }) =>
        title !== rowTitle && (title.toLowerCase().includes(q) || aliases.toLowerCase().includes(q)));
    const match = matches.find(({ title }) => title.toLowerCase().startsWith(q)) ?? matches[0];
    return match ? { title: match.title, path: match.path } : null;
}

export function settingsMenuMatchesQuery(searchText: string, query: string): boolean {
    return searchText.includes(query.trim().toLowerCase());
}

// 'en' plus every locale in the LOCALES table (@mindwtr/core, from i18n/i18n-locales.ts) —
// see that module's header comment for why English isn't a table entry.
export const LANGUAGES: { id: Language; native: string }[] = [
    { id: 'en', native: 'English' },
    ...Object.entries(LOCALES).map(([id, descriptor]) => ({ id: id as Language, native: descriptor.native })),
];

export { WHISPER_MODEL_BASE_URL };

// Mobile only offers the small models people can realistically download over
// a phone connection — the full catalogue (including whisper-large-v3-turbo,
// desktop-only) lives in core as the single source of truth for hashes and
// sizes. This subset is a product decision, not a data copy: the numbers
// themselves always come from @mindwtr/core/whisper-models.
const MOBILE_WHISPER_MODEL_IDS = new Set(['whisper-tiny', 'whisper-tiny.en', 'whisper-base', 'whisper-base.en']);
export const WHISPER_MODELS: WhisperModelDescriptor[] = CORE_WHISPER_MODELS
    .filter((model) => MOBILE_WHISPER_MODEL_IDS.has(model.id));
export const DEFAULT_WHISPER_MODEL = WHISPER_MODELS[0]?.id ?? 'whisper-tiny';

export const UPDATE_BADGE_AVAILABLE_KEY = 'mindwtr-update-available';
export const UPDATE_BADGE_LAST_CHECK_KEY = 'mindwtr-update-last-check';
export const UPDATE_BADGE_LATEST_KEY = 'mindwtr-update-latest';
export const UPDATE_BADGE_INTERVAL_MS = 1000 * 60 * 60 * 24;
export const AI_PROVIDER_CONSENT_KEY = 'mindwtr-ai-provider-consent-v1';

export const FOSS_LOCAL_LLM_MODEL_OPTIONS = ['llama3.2', 'qwen2.5', 'mistral', 'phi-4-mini'];
export const FOSS_LOCAL_LLM_COPILOT_OPTIONS = ['llama3.2', 'qwen2.5', 'mistral', 'phi-4-mini'];

export type MobileExtraConfig = {
    analyticsHeartbeatUrl?: string;
    analyticsHeartbeatChannel?: string;
    analyticsReleaseVersion?: string;
    feedbackEndpointUrl?: string;
    isFossBuild?: boolean | string;
    dropboxAppKey?: string;
    promptTestControlsEnabled?: boolean | string;
};

export type CloudProvider = 'selfhosted' | 'dropbox' | 'cloudkit';

export const isValidHttpUrl = (value: string): boolean => {
    if (!value.trim()) return false;
    try {
        const url = new URL(value);
        return url.protocol === 'http:' || url.protocol === 'https:';
    } catch {
        return false;
    }
};
