import { expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parse } from 'yaml';

type Step = {
    id?: string;
    uses?: string;
    run?: string;
    if?: string;
    with?: Record<string, string | boolean>;
    env?: Record<string, string>;
    'working-directory'?: string;
};

function steps(workflow: string, job: string): Step[] {
    const source = readFileSync(new URL(`../../.github/workflows/${workflow}.yml`, import.meta.url), 'utf8');
    return parse(source).jobs[job].steps;
}

function fixtureDirectory(prefix: string) {
    const root = resolve(import.meta.dir, '../../build/moe/android-workflow-fixtures');
    mkdirSync(root, { recursive: true });
    return mkdtempSync(join(root, prefix));
}

function runBash(command: string, cwd: string, env: Record<string, string> = {}) {
    const git = Bun.which('git');
    const gitBash = git && resolve(dirname(git), '../bin/bash.exe');
    const shell = process.platform === 'win32' && gitBash && existsSync(gitBash) ? gitBash : 'bash';
    return spawnSync(shell, ['-e', '-c', command], { cwd, env: { ...process.env, TMPDIR: '.', ...env }, encoding: 'utf8' });
}

test('the standalone APK build gates upload on every native release unit-test suite', () => {
    const build = steps('moe-build-android', 'build');
    const buildIndex = build.findIndex(step => step.run?.includes('node scripts/moe/build-android.mjs'));
    const uploadIndex = build.findIndex(step => step.uses?.startsWith('actions/upload-artifact@'));
    expect(buildIndex).toBeGreaterThanOrEqual(0);
    expect(uploadIndex).toBeGreaterThan(buildIndex);
    const beforeUpload = build.slice(buildIndex + 1, uploadIndex);
    for (const module of ['android-widget', 'moe-glass', 'context-automation', 'attachment-file-installer', 'sync-file-lock']) {
        const task = `:${module}:testReleaseUnitTest`;
        const unitTests = beforeUpload.find(step => step.run?.split(/\s+/).includes(task));
        expect(unitTests, task).toBeDefined();
        expect(unitTests?.['working-directory']).toBe('apps/mobile/android');
        expect(unitTests?.if).toBeUndefined();
    }
});

test('every APK selected for upload passes the ELF checker, including split APKs', () => {
    const build = steps('moe-build-android', 'build');
    const buildIndex = build.findIndex(step => step.run?.includes('node scripts/moe/build-android.mjs'));
    const uploadIndex = build.findIndex(step => step.uses?.startsWith('actions/upload-artifact@'));
    const gate = build.slice(buildIndex + 1, uploadIndex).find(step => step.run?.includes('check-android-16kb-page-size.sh'));
    expect(gate?.run).toBeDefined();
    expect(gate?.if).toBeUndefined();
    expect(gate?.env?.CHANNEL).toBe('${{ inputs.channel }}');
    const fixture = fixtureDirectory('apk-');
    try {
        const command = gate!.run!;
        const env = { CHANNEL: 'development' };
        expect(runBash(command, fixture, env).status).not.toBe(0);
        mkdirSync(join(fixture, 'scripts/ci'), { recursive: true });
        writeFileSync(join(fixture, 'scripts/ci/check-android-16kb-page-size.sh'), 'echo "$1"\ntest -s "$1"\n');
        const apkDir = 'build/moe/development-5-0123456789ab';
        mkdirSync(join(fixture, apkDir), { recursive: true });
        const first = `${apkDir}/arm64.apk`;
        const last = `${apkDir}/x86_64.apk`;
        writeFileSync(join(fixture, first), '');
        writeFileSync(join(fixture, last), 'aligned fixture');
        expect(runBash(command, fixture, env).status).not.toBe(0);
        writeFileSync(join(fixture, first), 'aligned fixture');
        const success = runBash(command, fixture, env);
        expect(success.status, success.stderr).toBe(0);
        expect(success.stdout.trim().split(/\r?\n/)).toEqual([first, last]);
    } finally {
        rmSync(fixture, { recursive: true, force: true });
    }
}, 30000);

test('Dev and Stable use the Node 24 download action and preserve the signing and review directories', () => {
    const download = (workflow: string, job: string) => steps(workflow, job)
        .find(step => step.uses?.startsWith('actions/download-artifact@'));
    const build = steps('moe-build-android', 'build');
    const upload = build.find(step => step.uses?.startsWith('actions/upload-artifact@'))!;
    const dev = download('moe-build-android', 'build');
    const sign = download('moe-release-android', 'sign');
    const release = download('moe-release-android', 'release');
    const prepare = download('moe-publish-existing', 'prepare');
    const publish = download('moe-publish-existing', 'publish');
    for (const step of [sign, release, prepare, publish, dev]) {
        // actions/download-artifact v8.0.2 declares runs.using: node24.
        expect(step?.uses).toBe('actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333');
    }
    expect(sign?.with).toMatchObject({ name: '${{ needs.unsigned.outputs.artifact }}', path: 'unsigned' });
    expect(release?.with).toMatchObject({ name: 'todo-moe-signed-stable', path: 'signed' });
    expect(prepare?.with).toMatchObject({ 'merge-multiple': true, path: 'review/signed' });
    expect(publish?.with).toMatchObject({ 'merge-multiple': true, path: 'reviewed' });
    expect(dev?.if).toBe("inputs.channel == 'development'");
    expect(upload.id).toBeTruthy();
    expect(dev?.with?.['artifact-ids']).toBe('${{ steps.' + upload.id + '.outputs.artifact-id }}');
});

test.each(['missing manager', 'wrong revision'])('a corrupt SDK download stops before unzip with a %s in the cache', cache => {
    const script = readFileSync(new URL('../ci/setup-android-sdk.sh', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
    const fixture = fixtureDirectory('sdk-');
    try {
        mkdirSync(join(fixture, 'sdk/cmdline-tools/16.0'), { recursive: true });
        writeFileSync(join(fixture, 'sdk/cmdline-tools/16.0/keep'), 'existing SDK');
        if (cache === 'wrong revision') {
            mkdirSync(join(fixture, 'sdk/cmdline-tools/16.0/bin'));
            writeFileSync(join(fixture, 'sdk/cmdline-tools/16.0/source.properties'), 'Pkg.Revision=16.0.1\n');
            writeFileSync(join(fixture, 'sdk/cmdline-tools/16.0/bin/sdkmanager'), '#!/bin/sh\ntouch ran-wrong-sdk\n', { mode: 0o755 });
        }
        const command = [
            'curl() { echo "damaged download" > "${@: -1}"; }',
            'unzip() { touch extraction-started; return 29; }',
            script,
        ].join('\n');
        const result = runBash(command, fixture, {
            ANDROID_SDK_ROOT: 'sdk',
            ANDROID_CMDLINE_TOOLS_VERSION: '12266719',
            ANDROID_CMDLINE_TOOLS_SHORT_VERSION: '16.0',
            GITHUB_ENV: '',
            GITHUB_PATH: '',
        });
        expect(result.status).not.toBe(0);
        expect(existsSync(join(fixture, 'ran-wrong-sdk'))).toBe(false);
        expect(existsSync(join(fixture, 'extraction-started'))).toBe(false);
        expect(readFileSync(join(fixture, 'sdk/cmdline-tools/16.0/keep'), 'utf8')).toBe('existing SDK');
        expect(result.stdout + result.stderr).toMatch(/checksum|sha256sum/i);
    } finally {
        rmSync(fixture, { recursive: true, force: true });
    }
}, 30000);
