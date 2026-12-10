import { describe, expect, it } from 'vitest';

import { redirectSystemPath } from '@/app/+native-intent';
import { parseShortcutCaptureUrl } from '@/lib/capture-deeplink';

describe('redirectSystemPath', () => {
    it('rewrites host-form open-feature links to the destination route', () => {
        expect(redirectSystemPath({ path: 'todomoe://open-feature?feature=inbox', initial: true })).toBe('/inbox');
        expect(redirectSystemPath({ path: 'todomoe://open-feature?feature=projects', initial: false })).toBe('/projects');
        expect(redirectSystemPath({ path: 'todomoe://open-feature?feature=review', initial: false })).toBe('/review-tab');
    });

    it('rewrites path-form open-feature links to the destination route', () => {
        expect(redirectSystemPath({ path: 'todomoe:///open-feature?feature=focus', initial: true })).toBe('/focus');
        expect(redirectSystemPath({ path: 'todomoe:///open-feature?feature=calendar', initial: false })).toBe('/calendar');
    });

    it('falls back to inbox for unknown or missing features', () => {
        expect(redirectSystemPath({ path: 'todomoe://open-feature?feature=nonsense', initial: false })).toBe('/inbox');
        expect(redirectSystemPath({ path: 'todomoe://open-feature', initial: false })).toBe('/inbox');
    });

    it('rewrites entity-open links to inbox so there is no Unmatched Route flash (#1017)', () => {
        expect(redirectSystemPath({ path: 'todomoe://open?task=abc-123', initial: true })).toBe('/inbox');
        expect(redirectSystemPath({ path: 'todomoe:///open?project=proj-1', initial: false })).toBe('/inbox');
        expect(redirectSystemPath({ path: 'todomoe://open?area=area-1', initial: false })).toBe('/inbox');
    });

    it('routes widget and system quick capture links through the reliable root modal', () => {
        expect(redirectSystemPath({ path: 'todomoe:///capture-quick?mode=text', initial: true }))
            .toBe('/capture-modal?origin=system');
        expect(redirectSystemPath({ path: 'todomoe://capture-quick?mode=text', initial: false }))
            .toBe('/capture-modal?origin=system');
        expect(redirectSystemPath({ path: 'todomoe://capture-quick', initial: true }))
            .toBe('/capture-modal?origin=system');
    });

    it.each([true, false])('keeps shortcut links off the blank capture tab (initial=%s)', (initial) => {
        for (const path of [
            'todomoe://capture?title=Buy%20milk',
            'todomoe:///capture?title=Buy%20milk&requestId=first',
            'todomoe://capture',
        ]) {
            expect(redirectSystemPath({ path, initial })).toBe('/inbox');
        }
    });

    it('opens the inbox on cold capture and preserves the encoded title for confirmation', () => {
        const path = 'todomoe:///capture?title=%E6%94%B6%E4%BB%B6%E7%AE%B1&note=50%25%20%GG';
        expect(redirectSystemPath({ path, initial: true })).toBe('/inbox');
        expect(parseShortcutCaptureUrl(path)).toMatchObject({ title: '收件箱', note: '50% %GG' });
    });

    it('leaves unrelated links and internal capture navigation untouched', () => {
        expect(redirectSystemPath({ path: '/capture', initial: false })).toBe('/capture');
        expect(redirectSystemPath({ path: 'https://example.com/capture?title=Buy', initial: false }))
            .toBe('https://example.com/capture?title=Buy');
        expect(redirectSystemPath({ path: '/inbox', initial: true })).toBe('/inbox');
        expect(redirectSystemPath({ path: 'not a url', initial: false })).toBe('not a url');
    });
});
