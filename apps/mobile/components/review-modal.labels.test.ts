import { describe, expect, it, vi } from 'vitest';

import { getReviewLabels } from './review-modal.labels';
import { brandMobileText } from '@/moe/brand-text';
import { zhHans } from '../../../packages/core/src/i18n/locales/zh-Hans';

vi.mock('expo-constants', () => ({ default: { expoConfig: { name: 'Todo Moe Dev' } } }));

describe('review modal labels', () => {
    it.each(['Todo Moe', 'Todo Moe Dev'])('uses the installed %s name in the upcoming task column', (appName) => {
        const labels = getReviewLabels((key) => brandMobileText(key, zhHans[key] ?? key, appName));
        expect(labels.calendarTasks).toBe(`${appName} 任务（未来 7 天）`);
    });
    it('uses typed i18n keys instead of the old Chinese-only table', () => {
        const translations: Record<string, string> = {
            'nav.calendar': '日曆',
            'nav.inbox': '收件匣',
            'review.aiStep': 'AI 洞察',
            'review.waitingStep': '等待中',
        };

        const labels = getReviewLabels((key) => translations[key] ?? key);

        expect(labels.calendar).toBe('日曆');
        expect(labels.inbox).toBe('收件匣');
        expect(labels.ai).toBe('AI 洞察');
        expect(labels.waiting).toBe('等待中');
    });

    it('routes every modal label through a typed i18n key', () => {
        const keys: string[] = [];
        const labels = getReviewLabels((key) => {
            keys.push(key);
            return `translated:${key}`;
        });

        expect(Object.values(labels).every((label) => label.startsWith('translated:'))).toBe(true);
        expect(keys).toEqual(expect.arrayContaining([
            'review.inboxGuide',
            'review.calendarEmpty',
            'review.calendarTasks',
            'review.calendarTasksEmpty',
            'review.addTaskPlaceholder',
            'review.next',
            'review.activeTasks',
            'review.moreItems',
        ]));
    });

    it('falls back to English defaults when a typed translation is missing', () => {
        const labels = getReviewLabels((key) => key);

        expect(labels.calendarTasks).toBe('App tasks (next 7 days)');
        expect(labels.moreItems).toBe('more items');
    });
});
