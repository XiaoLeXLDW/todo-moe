import { expect, test } from 'bun:test';
import desktop from '../../apps/desktop/package.json';
import mobile from '../../apps/mobile/package.json';

test('the mobile CI lint command gives newly covered directories a zero-warning budget', () => {
    const commands = mobile.scripts.lint.split('&&').map(command => command.trim().split(/\s+/));
    for (const [directory, maximum] of Object.entries({ app: 78, components: 78, moe: 0, lib: 0, hooks: 0, contexts: 0 })) {
        const args = commands.find(command => command.includes(directory)) ?? [];
        const limit = args.indexOf('--max-warnings');
        expect(limit).toBeGreaterThan(0);
        expect(args[limit + 1]).toMatch(/^\d+$/);
        expect(Number(args[limit + 1])).toBeLessThanOrEqual(maximum);
    }
});

test('desktop lint resolves its CLI without a platform-specific node_modules/.bin path', () => {
    expect(desktop.scripts.lint).not.toMatch(/node_modules[/\\]\.bin[/\\]/);
});
