import { expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

test('Git ignores signing keys and local environments while keeping public examples and certificates visible', () => {
    const privateFiles = [
        'stable.jks', 'keys/stable.p12', 'stable.keystore', 'key.pem',
        'keys/privkey.pem', '.env', '.env.stable', 'apps/mobile/.env.production.local',
    ];
    const publicFiles = [
        '.env.example', 'apps/cloud/.env.example', 'docker/.env.https.example',
        'keys/release.crt', 'cert.pem', 'keys/release.cert.pem', 'keys/release.pub.pem',
        'apps/mobile/keys/release.cert.pem',
    ];
    const result = spawnSync('git', ['check-ignore', '--no-index', '--stdin'], {
        cwd: resolve(import.meta.dir, '../..'),
        input: [...privateFiles, ...publicFiles].join('\n') + '\n',
        encoding: 'utf8',
    });
    expect(result.status).toBe(0);
    expect(result.stdout.trimEnd().split(/\r?\n/)).toEqual(privateFiles);
});
