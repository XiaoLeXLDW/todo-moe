import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { inspectPrChecks, waitForPrChecks } from './upstream-pr-checks.mjs';

const workflow = parse(readFileSync(new URL('../../.github/workflows/moe-sync-upstream.yml', import.meta.url), 'utf8'));

test('the apply workflow reports PR checks from a read-only job even when the dispatch SHA passes', () => {
    const verification = Object.values(workflow.jobs).find((job: any) => job.needs === 'prepare') as any;
    expect(verification.permissions).toEqual({ actions: 'read', checks: 'read', contents: 'read', 'pull-requests': 'read', statuses: 'read' });
    const step = verification.steps.find((step: any) => step.run?.includes('upstream-pr-checks.mjs'));
    expect(step.env.PR_NUMBER).toBe('${{ needs.prepare.outputs.pr }}');
    expect(step.env.MERGE_SHA).toBe('${{ needs.prepare.outputs.sha }}');
});

const repo = 'XiaoLeXLDW/todo-moe';
const head = 'a'.repeat(40);
const base = 'b'.repeat(40);
const merge = 'c'.repeat(40);
const stale = 'd'.repeat(40);
const branch = 'moe/upstream-sync';

function githubFixture() {
    const pr = {
        number: 7, state: 'open', created_at: '2026-01-01T00:00:00Z', merge_commit_sha: merge,
        head: { ref: branch, sha: head, repo: { full_name: repo } },
        base: { ref: 'main', sha: base, repo: { full_name: repo } },
    };
    const run = {
        id: 12, path: '.github/workflows/moe-check.yml', head_sha: head, head_branch: branch, event: 'pull_request',
        head_repository: { full_name: repo }, repository: { full_name: repo }, created_at: '2026-01-02T00:00:00Z',
        status: 'completed', conclusion: 'success', check_suite_id: 30, pull_requests: [structuredClone(pr)],
    };
    const workflowRuns = [run];
    const checks = ['check', 'dev-apk / build'].map(name => ({
        name, head_sha: head, status: 'completed', conclusion: 'success', app: { slug: 'github-actions' },
        check_suite: { id: 30 }, pull_requests: [structuredClone(pr)],
    }));
    const statuses = new Map<string, { context: string; state: string }[]>();
    let reads = 0;
    const get = async (path: string) => {
        const url = new URL(path, 'https://api.github.com/');
        const prefix = `/repos/${repo}/`;
        expect(url.pathname.startsWith(prefix)).toBe(true);
        const endpoint = url.pathname.slice(prefix.length);
        if (endpoint === 'pulls/7') { reads++; return structuredClone(pr); }
        if (endpoint === 'actions/workflows/moe-check.yml/runs') {
            expect(url.searchParams.get('event')).toBe('pull_request');
            const runs = workflowRuns.filter(item => item.head_sha === url.searchParams.get('head_sha'));
            return { total_count: runs.length, workflow_runs: runs };
        }
        for (const sha of [head, merge, stale]) {
            if (endpoint === `commits/${sha}/check-runs`) {
                const found = checks.filter(check => check.head_sha === sha);
                return { total_count: found.length, check_runs: structuredClone(found) };
            }
            if (endpoint === `commits/${sha}/status`) {
                const found = statuses.get(sha) ?? [];
                return { total_count: found.length, statuses: found };
            }
        }
        throw new Error('Unexpected read ' + path);
    };
    return { pr, run, workflowRuns, checks, statuses, get, reads: () => reads, inspect: () => inspectPrChecks(repo, 7, head, get) };
}

test('both required GitHub Actions checks must belong to the same PR workflow run and current commit', async () => {
    for (const sha of [head, merge]) {
        const f = githubFixture();
        for (const check of f.checks) check.head_sha = sha;
        expect(await f.inspect()).toMatchObject({ status: 'passed', sha, runId: 12 });
        expect(f.reads()).toBe(2);
    }
    for (const change of [
        (f: ReturnType<typeof githubFixture>) => { f.run.event = 'workflow_dispatch'; },
        (f: ReturnType<typeof githubFixture>) => { f.run.path = '.github/workflows/moe-sync-upstream.yml'; },
        (f: ReturnType<typeof githubFixture>) => { f.run.head_sha = stale; },
        (f: ReturnType<typeof githubFixture>) => { f.run.pull_requests[0].number = 9; },
        (f: ReturnType<typeof githubFixture>) => { f.run.pull_requests[0].base.sha = stale; },
        (f: ReturnType<typeof githubFixture>) => { f.run.created_at = '2025-12-31T00:00:00Z'; },
        (f: ReturnType<typeof githubFixture>) => { f.checks[1].app.slug = 'other-app'; },
        (f: ReturnType<typeof githubFixture>) => { f.checks[1].check_suite.id = 29; },
        (f: ReturnType<typeof githubFixture>) => { f.checks[1].head_sha = merge; },
        (f: ReturnType<typeof githubFixture>) => { f.checks[1].head_sha = stale; },
    ]) {
        const f = githubFixture();
        change(f);
        expect((await f.inspect()).status).toBe('missing');
    }
});

test('a current test merge with even one check or commit status takes precedence over a green head', async () => {
    const f = githubFixture();
    f.checks.push({ ...f.checks[0], head_sha: merge, conclusion: 'failure' });
    expect(await f.inspect()).toMatchObject({ status: 'failed', sha: merge });
    f.checks.pop();
    f.statuses.set(merge, [{ context: 'some other context', state: 'pending' }]);
    expect(await f.inspect()).toMatchObject({ status: 'missing', sha: merge });
    f.statuses.clear();
    f.statuses.set(head, [{ context: 'dev-apk / build', state: 'failure' }]);
    expect(await f.inspect()).toMatchObject({ status: 'failed', sha: head });
});

test('a run still waiting for approval can be reported before GitHub attaches jobs or the PR association', async () => {
    const f = githubFixture();
    f.run.conclusion = 'action_required';
    f.run.pull_requests = [];
    f.checks.length = 0;
    expect((await f.inspect()).status).toBe('approval-required');
    f.run.conclusion = 'success';
    expect((await f.inspect()).status).toBe('missing');
    const reopened = githubFixture();
    reopened.workflowRuns.push({ ...reopened.run, id: 13, check_suite_id: 31, pull_requests: [], conclusion: 'action_required' });
    expect(await reopened.inspect()).toMatchObject({ status: 'approval-required', runId: 13 });
});

test('approval, missing, running, failed and moved are reported independently', async () => {
    const f = githubFixture();
    f.run.conclusion = 'action_required';
    expect((await f.inspect()).status).toBe('approval-required');
    f.run.conclusion = 'failure';
    expect((await f.inspect()).status).toBe('failed');
    f.run.status = 'in_progress';
    f.run.conclusion = '';
    expect((await f.inspect()).status).toBe('running');
    f.run.status = 'completed';
    f.run.conclusion = 'success';
    f.checks[1].conclusion = 'skipped';
    expect((await f.inspect()).status).toBe('failed');
    f.checks.pop();
    expect(await f.inspect()).toMatchObject({ status: 'missing', detail: expect.stringContaining('dev-apk / build') });
    f.pr.head.sha = stale;
    expect((await f.inspect()).status).toBe('moved');
});

test('a PR head, base or test merge that moves during check lookup cannot pass', async () => {
    for (const field of ['head', 'base', 'merge'] as const) {
        const f = githubFixture();
        const get = (path: string) => {
            if (path.endsWith('/pulls/7') && f.reads() > 0) {
                if (field === 'merge') f.pr.merge_commit_sha = stale;
                else f.pr[field].sha = stale;
            }
            return f.get(path);
        };
        expect((await inspectPrChecks(repo, 7, head, get)).status).toBe('moved');
    }
});

test('read-only polling handles a late second check and stops on approval or its time limit', async () => {
    const f = githubFixture();
    const second = f.checks.pop()!;
    let elapsed = 0;
    const timing = { pollMs: 10, registrationMs: 20, timeoutMs: 30, now: () => elapsed,
        pause: async (ms: number) => { elapsed += ms; }, log: () => {} };
    expect((await waitForPrChecks(f.inspect, { ...timing, pause: async (ms: number) => {
        elapsed += ms; f.checks.push(second);
    } })).status).toBe('passed');
    expect(elapsed).toBe(10);
    f.run.conclusion = 'action_required';
    expect((await waitForPrChecks(f.inspect, timing)).status).toBe('approval-required');
    expect(elapsed).toBe(10);
    f.run.conclusion = 'success';
    f.checks.pop();
    expect((await waitForPrChecks(f.inspect, timing)).status).toBe('missing');
    expect(elapsed).toBe(30);
    f.run.status = 'in_progress';
    expect((await waitForPrChecks(f.inspect, timing)).status).toBe('running');
    expect(elapsed).toBe(60);
});
