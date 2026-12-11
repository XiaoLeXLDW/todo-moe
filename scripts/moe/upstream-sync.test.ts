import { afterAll, beforeAll, expect, test } from 'bun:test';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parse } from 'yaml';

const workflow = parse(readFileSync(new URL('../../.github/workflows/moe-sync-upstream.yml', import.meta.url), 'utf8'));

test('scheduled and unapproved manual runs can only discover with read permissions', () => {
    const jobs = Object.values(workflow.jobs).filter((job: any) => !job.needs) as any[];
    function active(event: string, apply: boolean, ref = 'refs/heads/main') {
        return jobs.filter(job => new Function('github', 'inputs', 'vars', `return (${job.if})`)(
            { repository: 'XiaoLeXLDW/todo-moe', event_name: event, ref }, { apply }, { MOE_UPSTREAM_SYNC_ENABLED: 'true' },
        ));
    }
    for (const event of ['schedule', 'workflow_dispatch']) {
        const discovery = active(event, false);
        expect(discovery).toHaveLength(1);
        expect(discovery[0].permissions ?? workflow.permissions).toEqual({ contents: 'read' });
        expect(discovery[0].steps.some((step: any) => step.run?.includes('upstream.mjs discover'))).toBe(true);
    }
    const writableJobs = (selection: any[]) => selection.filter(job => job.permissions?.contents === 'write');
    expect(writableJobs(active('schedule', true))).toHaveLength(0);
    expect(writableJobs(active('workflow_dispatch', true, 'refs/heads/other'))).toHaveLength(0);
    expect(writableJobs(active('workflow_dispatch', true))).toHaveLength(1);
    expect(workflow.on.workflow_dispatch.inputs.apply.default).toBe(false);
});

const fixtureRoot = resolve(import.meta.dir, '../../build/moe/upstream-sync-fixtures');
let sandbox: string;
let fork: string;
let shas: Record<string, string>;

function fixtureEnv() {
    const parent = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)));
    return { ...parent, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: join(sandbox, 'gitconfig'), GIT_ALLOW_PROTOCOL: 'file' };
}
function git(cwd: string, ...args: string[]) {
    return execFileSync('git', args, { cwd, env: fixtureEnv(), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

beforeAll(() => {
    mkdirSync(fixtureRoot, { recursive: true });
    sandbox = mkdtempSync(join(fixtureRoot, 'run-'));
    writeFileSync(join(sandbox, 'gitconfig'), '[user]\n  name = Moe test\n  email = test@example.invalid\n[core]\n  autocrlf = false\n');
    const upstream = join(sandbox, 'upstream');
    fork = join(sandbox, 'fork');
    git(sandbox, 'init', '-b', 'main', upstream);
    git(upstream, 'commit', '--allow-empty', '-m', 'common ancestor');
    const baseSha = git(upstream, 'rev-parse', 'HEAD');
    git(sandbox, 'clone', '--bare', upstream, 'origin.git');
    git(sandbox, 'clone', 'origin.git', fork);
    git(fork, 'config', `url.${pathToFileURL(upstream).href}.insteadOf`, 'https://github.com/dongdongbh/Mindwtr.git');
    mkdirSync(join(fork, 'scripts/moe'), { recursive: true });
    mkdirSync(join(fork, 'apps/mobile/moe/brand'), { recursive: true });
    writeFileSync(join(fork, '.gitignore'), '/build/\n');
    copyFileSync(new URL('./upstream.mjs', import.meta.url), join(fork, 'scripts/moe/upstream.mjs'));
    writeFileSync(join(fork, 'apps/mobile/moe/brand/config.json'), JSON.stringify({ upstreamSha: baseSha }));
    git(fork, 'add', '.');
    git(fork, 'commit', '-m', 'fork base');
    git(fork, 'push', 'origin', 'main');

    const stable = ['v1.3.8', 'v1.3.10', 'v1.4.0'];
    for (const tag of stable) {
        git(upstream, 'commit', '--allow-empty', '-m', tag);
        if (tag === 'v1.3.10') git(upstream, 'tag', tag);
        else if (tag === 'v1.4.0') {
            git(upstream, 'tag', '-a', 'release-object', '-m', 'release object');
            git(upstream, 'tag', '-a', tag, 'release-object', '-m', tag);
        } else git(upstream, 'tag', '-a', tag, '-m', tag);
    }
    const commits = git(upstream, 'rev-list', '--reverse', `${baseSha}..HEAD`).split('\n');
    shas = Object.fromEntries(stable.map((tag, i) => [tag, commits[i]]));
    for (const unpublished of ['v1.3.99', 'v2.0.0']) {
        git(upstream, 'tag', unpublished, baseSha);
        shas[unpublished] = baseSha;
    }
    shas['v0.0.1'] = git(upstream, 'rev-parse', 'HEAD^{tree}');
    git(upstream, 'tag', 'v0.0.1', shas['v0.0.1']);
    const objects: Record<string, object> = {};
    const refs = git(upstream, 'for-each-ref', '--format=%(refname:strip=2) %(objecttype) %(objectname) %(*objecttype) %(*objectname)', 'refs/tags');
    for (const line of refs.split('\n')) {
        const [tag, type, sha, targetType, targetSha] = line.split(' ');
        objects[`git/ref/tags/${tag}`] = { ref: `refs/tags/${tag}`, object: { type, sha } };
        if (type === 'tag') objects[`git/tags/${sha}`] = { tag, sha, object: { type: targetType, sha: targetSha } };
    }
    // Fake only the GitHub API. All merges and both Git remotes are real local repositories.
    writeFileSync(join(sandbox, 'github.mjs'), `
        const shas = ${JSON.stringify(shas)};
        const objects = ${JSON.stringify(objects)};
        globalThis.fetch = async url => {
            const { origin, pathname } = new URL(url);
            if (origin !== 'https://api.github.com') throw new Error('Unexpected origin: ' + origin);
            const endpoint = pathname.replace(/^\\/repos\\/dongdongbh\\/Mindwtr\\//, '');
            if (endpoint === 'releases') return Response.json(Object.keys(shas).map(tag_name => ({
                tag_name, draft: tag_name === 'v1.3.99', prerelease: tag_name === 'v2.0.0',
            })));
            if (endpoint === 'tags') return Response.json(Object.entries(shas).map(([name, sha]) => ({ name, commit: { sha } })));
            if (objects[endpoint]) return Response.json(objects[endpoint]);
            if (endpoint.startsWith('commits/tags/')) return Response.json({ message: 'No commit found for SHA: ' + endpoint.slice(8) }, { status: 422 });
            // An identically named branch must not supply the pinned tag's SHA.
            if (endpoint === 'commits/v1.3.8') return Response.json({ sha: shas['v1.4.0'] });
            if (endpoint.startsWith('commits/') && shas[endpoint.slice(8)]) return Response.json({ sha: shas[endpoint.slice(8)] });
            throw new Error('Unexpected GitHub endpoint: ' + endpoint);
        };
    `);
}, 60_000);

afterAll(() => {
    if (sandbox && resolve(sandbox).startsWith(fixtureRoot + sep)) rmSync(sandbox, { recursive: true, force: true });
});

function invoke(mode: string, target = '', cwd = fork) {
    return spawnSync('node', ['--import', pathToFileURL(join(sandbox, 'github.mjs')).href, 'scripts/moe/upstream.mjs', mode, target], {
        cwd, encoding: 'utf8', env: {
            ...fixtureEnv(), GITHUB_OUTPUT: '', GITHUB_STEP_SUMMARY: join(cwd, 'build/moe/summary.md'), GH_TOKEN: '',
        },
    });
}
function report(mode: string, target = '', cwd = fork) {
    const result = invoke(mode, target, cwd);
    if (result.status !== 0) throw new Error(result.stderr || String(result.error));
    return JSON.parse(result.stdout);
}

test('stable discovery can pin a version line, a tag or its exact commit', () => {
    const latest = report('discover');
    expect(latest.tag).toBe('v1.4.0');
    const summary = readFileSync(join(fork, 'build/moe/summary.md'), 'utf8');
    for (const field of [latest.checkedAt, latest.tag, latest.upstreamSha, latest.baseSha]) expect(summary).toContain(field);
    expect(report('discover', '1.3.x').tag).toBe('v1.3.10');
    expect(report('discover', 'v1.3.8').upstreamSha).toBe(shas['v1.3.8']);
    expect(report('discover', shas['v1.3.8']).tag).toBe('v1.3.8');
    for (const target of ['main', '1.2.x', 'v1.3.99', shas['v2.0.0'], '0'.repeat(40)]) {
        expect(invoke('prepare', target).status, target).toBe(1);
    }
}, 60_000);

test('GitHub refs resolve annotated, nested and lightweight release tags to the exact commit', () => {
    for (const tag of ['v1.3.8', 'v1.4.0', 'v1.3.10']) {
        expect(report('discover', tag).upstreamSha).toBe(shas[tag]);
        expect(report('discover', shas[tag]).tag).toBe(tag);
    }
    const treeTag = invoke('discover', 'v0.0.1');
    expect(treeTag.status).toBe(1);
    expect(treeTag.stderr).toContain('tree');
}, 60_000);

// Run the workflow's publication steps with real local git push and a fake gh CLI.
// The fake persists one PR between attempts, including an initial failed create.
function publish(candidate: ReturnType<typeof report>, failCreate = false, prHead = candidate.mergeSha) {
    const bash = process.platform === 'win32'
        ? resolve(git(fork, '--exec-path'), '../../../usr/bin/bash.exe') : 'bash';
    const fakeGh = `
        export PATH="$PATH:/usr/bin"
        gh() {
          case "$1 $2" in
            "pr list") if [ -f build/moe/test-pr ]; then cat build/moe/test-pr; fi ;;
            "pr create") echo create >> build/moe/test-actions
                         if [ "$FAIL_CREATE" = true ]; then echo 'create unavailable' >&2; return 1; fi
                         echo 7 > build/moe/test-pr
                         echo https://github.com/XiaoLeXLDW/todo-moe/pull/7 ;;
            "pr edit") test "$3" = 7 && echo edit >> build/moe/test-actions ;;
            "pr view") echo view >> build/moe/test-pr-reads
                       printf '7\\t%s\\n' "$FAKE_PR_HEAD" ;;
            *) echo 'Unexpected gh command' >&2; return 1 ;;
          esac
        }
    `;
    const steps = workflow.jobs.prepare.steps.filter((step: any) => /push origin|gh pr create/.test(step.run ?? ''));
    expect(steps.length).toBeGreaterThan(0);
    for (const step of steps) {
        const outputs = { status: candidate.status, sha: candidate.mergeSha, worktree: candidate.worktree, tag: candidate.tag };
        if (step.if && !new Function('steps', `return (${step.if})`)({ sync: { outputs } })) continue;
        const env = { ...fixtureEnv(), GH_TOKEN: '', FAIL_CREATE: String(failCreate) };
        const published = spawnSync(bash, ['-e', '-o', 'pipefail', '-c', fakeGh + '\n' + step.run], {
            cwd: fork, encoding: 'utf8', env: {
                ...env, SYNC_WORKTREE: candidate.worktree, UPSTREAM_TAG: candidate.tag, MERGE_SHA: candidate.mergeSha,
                FAKE_PR_HEAD: prHead, GITHUB_OUTPUT: join(fork, 'build/moe/test-outputs'),
            },
        });
        if (published.status !== 0) throw new Error(published.stderr || String(published.error));
    }
}

// Multi-repository workflows can take over a minute on Windows due to Git and Bash process startup.
const gitWorkflowTimeout = process.platform === 'win32' ? 180_000 : 60_000;

test('failed PR creation resumes the same pushed candidate and verifies its exact SHA until main contains it', () => {
    const prepared = report('prepare', 'v1.3.8');
    expect(prepared.status).toBe('prepared');
    expect(() => publish(prepared, true)).toThrow('create unavailable');
    expect(git(fork, 'ls-remote', 'origin', 'refs/heads/moe/upstream-sync').split('\t')[0]).toBe(prepared.mergeSha);
    const worktrees = git(fork, 'worktree', 'list', '--porcelain');
    const retry = report('prepare', shas['v1.3.8']);
    expect(retry.status).toBe('candidate-ready');
    expect(retry.mergeSha).toBe(prepared.mergeSha);
    expect(git(fork, 'worktree', 'list', '--porcelain')).toBe(worktrees);
    expect(() => publish(retry, false, 'f'.repeat(40))).toThrow('PR head moved');
    publish(retry);
    publish(retry);
    expect(readFileSync(join(fork, 'build/moe/test-actions'), 'utf8').trim().split(/\r?\n/)).toEqual(['create', 'create', 'edit', 'edit']);
    expect(readFileSync(join(fork, 'build/moe/test-pr-reads'), 'utf8').trim().split(/\r?\n/)).toHaveLength(3);
    expect(readFileSync(join(fork, 'build/moe/test-outputs'), 'utf8').trim().split(/\r?\n/)).toEqual(['number=7', 'number=7']);
    const verify = workflow.jobs['verify-pr-checks'];
    const shouldVerify = (status: string) => new Function('needs', `return (${verify.if})`)({ prepare: { outputs: { status } } });
    expect(shouldVerify(prepared.status)).toBe(true);
    expect(shouldVerify(retry.status)).toBe(true);

    git(fork, 'merge', '--ff-only', retry.mergeSha);
    const merged = report('prepare', 'v1.3.8');
    expect(merged.status).toBe('no-update');
    expect(shouldVerify(merged.status)).toBe(false);
}, gitWorkflowTimeout);

function isolatedFork(name: string) {
    const origin = join(sandbox, `${name}.git`);
    const checkout = join(sandbox, name);
    git(sandbox, 'clone', '--bare', '--single-branch', '--branch', 'main', join(sandbox, 'origin.git'), origin);
    git(sandbox, 'clone', origin, checkout);
    git(checkout, 'config', `url.${pathToFileURL(join(sandbox, 'upstream')).href}.insteadOf`, 'https://github.com/dongdongbh/Mindwtr.git');
    return checkout;
}

test('limiting the line refuses to relabel a newer pending candidate', () => {
    const pinnedFork = isolatedFork('pinned-fork');
    const newer = report('prepare', 'v1.4.0', pinnedFork);
    git(newer.worktree, 'push', 'origin', 'HEAD:refs/heads/moe/upstream-sync');
    const limited = invoke('prepare', '1.3.x', pinnedFork);
    expect(limited.status).toBe(1);
    expect(limited.stderr).toContain(shas['v1.4.0']);
    expect(git(pinnedFork, 'ls-remote', 'origin', 'refs/heads/moe/upstream-sync').split('\t')[0]).toBe(newer.mergeSha);
}, gitWorkflowTimeout);

test('a stale brand cannot hide newer upstream parents when reusing a candidate', () => {
    const checkout = isolatedFork('stale-brand');
    const allowed = report('prepare', '1.3.x', checkout);
    git(allowed.worktree, 'fetch', '--no-tags', join(sandbox, 'upstream'), 'refs/tags/v1.4.0');
    git(allowed.worktree, 'merge', '--no-edit', '--no-ff', shas['v1.4.0']);
    const hidden = git(allowed.worktree, 'rev-parse', 'HEAD');
    git(allowed.worktree, 'push', 'origin', 'HEAD:refs/heads/moe/upstream-sync');
    const brand = JSON.parse(git(allowed.worktree, 'show', 'HEAD:apps/mobile/moe/brand/config.json'));
    expect(brand.upstreamSha).toBe(shas['v1.3.10']);
    const worktrees = git(checkout, 'worktree', 'list', '--porcelain');
    for (const target of ['1.3.x', 'v1.3.10', shas['v1.3.10']]) {
        const limited = invoke('prepare', target, checkout);
        expect(limited.status).toBe(1);
        expect(limited.stderr).toContain(shas['v1.4.0']);
    }
    expect(git(checkout, 'ls-remote', 'origin', 'refs/heads/moe/upstream-sync').split('\t')[0]).toBe(hidden);
    expect(git(checkout, 'worktree', 'list', '--porcelain')).toBe(worktrees);
}, gitWorkflowTimeout);

test('unknown ordinary commits and modified merge trees leave the remote candidate intact', () => {
    const checkout = isolatedFork('manual-candidate');
    const ref = 'refs/heads/moe/upstream-sync';
    git(checkout, 'switch', '-c', 'manual');
    writeFileSync(join(checkout, 'manual.txt'), 'unverified source\n');
    git(checkout, 'add', 'manual.txt');
    git(checkout, 'commit', '-m', 'manual candidate content');
    const manual = git(checkout, 'rev-parse', 'HEAD');
    git(checkout, 'push', 'origin', `HEAD:${ref}`);
    git(checkout, 'switch', 'main');
    const ordinary = invoke('prepare', 'v1.3.8', checkout);
    expect(ordinary.status).toBe(1);
    expect(ordinary.stderr).toContain(`Cannot prove candidate commit ${manual}`);
    expect(git(checkout, 'ls-remote', 'origin', ref).split('\t')[0]).toBe(manual);

    // Real merge of these parents preserves manual.txt. Manufacture a different tree.
    const forged = git(checkout, 'commit-tree', 'main^{tree}', '-p', manual, '-p', shas['v1.3.8'], '-m', 'modified merge');
    git(checkout, 'push', 'origin', `${forged}:${ref}`);
    const alteredMerge = invoke('prepare', 'v1.3.8', checkout);
    expect(alteredMerge.status).toBe(1);
    expect(alteredMerge.stderr).toContain(`Cannot reproduce the merge tree for candidate commit ${forged}`);
    expect(git(checkout, 'ls-remote', 'origin', ref).split('\t')[0]).toBe(forged);
}, gitWorkflowTimeout);
