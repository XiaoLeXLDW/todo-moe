#!/usr/bin/env node
import { appendFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { assertSha, github } from './upstream.mjs';

const branch = 'moe/upstream-sync';
const required = ['check', 'dev-apk / build'];

export async function inspectPrChecks(repository, number, expectedHead, get = github) {
    assertSha(expectedHead);
    if (!/^[\w.-]+\/[\w.-]+$/.test(repository) || !Number.isSafeInteger(number) || number < 1) {
        throw new Error('Expected a repository and an exact PR number.');
    }
    const root = `repos/${repository}`;
    const readPr = () => get(`${root}/pulls/${number}`);
    const pr = await readPr();
    const matches = pull => pull.number === number && pull.state === 'open'
        && pull.base?.repo?.full_name === repository && pull.base.ref === 'main'
        && pull.head?.repo?.full_name === repository && pull.head.ref === branch && pull.head.sha === expectedHead;
    if (!matches(pr)) return { status: 'moved', detail: `PR #${number} no longer points from ${branch}@${expectedHead} to main (head ${pr.head?.sha}).` };
    const merge = pr.merge_commit_sha && assertSha(pr.merge_commit_sha);
    const shas = [...new Set([expectedHead, merge].filter(Boolean))];
    const pages = await Promise.all(shas.map(async sha => {
        const [runs, checks, statuses] = await Promise.all([
            get(`${root}/actions/workflows/moe-check.yml/runs?event=pull_request&head_sha=${sha}&per_page=100`),
            get(`${root}/commits/${sha}/check-runs?filter=latest&per_page=100`),
            get(`${root}/commits/${sha}/status?per_page=100`),
        ]);
        if (runs.total_count !== runs.workflow_runs.length || checks.total_count !== checks.check_runs.length
            || statuses.total_count !== statuses.statuses.length) {
            throw new Error(`Incomplete check or workflow history for ${sha}. Inspect the PR before continuing.`);
        }
        return { sha, runs: runs.workflow_runs, checks: checks.check_runs.filter(check => check.head_sha === sha), statuses: statuses.statuses };
    }));

    const checks = pages.flatMap(page => page.checks);
    const associated = pull => pull.number === number && pull.head?.ref === branch && pull.head.sha === expectedHead
        && pull.base?.ref === 'main' && pull.base.sha === pr.base.sha;
    const eligible = pages.flatMap(page => page.runs).filter(run => run.event === 'pull_request'
        && run.path === '.github/workflows/moe-check.yml' && run.head_branch === branch && shas.includes(run.head_sha)
        && run.repository?.full_name === repository && run.head_repository?.full_name === repository
        && Date.parse(run.created_at) >= Date.parse(pr.created_at)
        && (!run.pull_requests?.length || run.pull_requests.some(associated)));
    const run = eligible.sort((a, b) => b.id - a.id)[0];
    if (!run) return { status: 'missing', detail: `No moe-check pull_request run attributable to PR #${number} at ${expectedHead}.` };
    const result = (status, detail, sha) => ({ status, detail, runId: run.id, sha });
    if (['action_required', 'waiting'].includes(run.status) || run.conclusion === 'action_required') {
        return result('approval-required', 'A maintainer must review the pending run on GitHub.');
    }
    if (!run.pull_requests?.some(associated) && !checks.some(check => check.app?.slug === 'github-actions'
        && check.check_suite?.id === run.check_suite_id && check.pull_requests?.some(associated))) {
        return result('missing', `GitHub has not associated run ${run.id} with the current PR #${number} and base.`);
    }
    if (run.status !== 'completed') return result('running', `Workflow is ${run.status}.`);
    if (run.conclusion !== 'success') return result('failed', `Workflow concluded ${run.conclusion}.`);

    // GitHub uses the test merge commit's checks when it has a status.
    const mergePage = pages.find(page => page.sha === merge);
    const { sha, checks: commitChecks, statuses } = mergePage?.checks.length || mergePage?.statuses.length ? mergePage : pages[0];
    const suite = commitChecks.filter(check => check.check_suite?.id === run.check_suite_id && check.app?.slug === 'github-actions');
    for (const name of required) {
        const matching = suite.filter(check => check.name === name);
        if (matching.length !== 1) return result('missing', `Expected one "${name}" check from this run on ${sha}, found ${matching.length}.`, sha);
        const [check] = matching;
        if (check.status !== 'completed') return result('running', `"${name}" is ${check.status}.`, sha);
        if (check.conclusion !== 'success') return result('failed', `"${name}" concluded ${check.conclusion}.`, sha);
        const status = statuses.find(entry => entry.context === name);
        if (status && status.state !== 'success') {
            return result(status.state === 'pending' ? 'running' : 'failed', `Commit status "${name}" is ${status.state}.`, sha);
        }
    }
    const current = await readPr();
    if (!matches(current) || current.base.sha !== pr.base.sha || current.merge_commit_sha !== pr.merge_commit_sha) {
        return result('moved', 'PR head, base or test merge changed while reading the required checks.', sha);
    }
    return result('passed', `Both required checks succeeded on ${sha}.`, sha);
}

export async function waitForPrChecks(inspect, { now = Date.now, pause = delay, log = console.log,
    pollMs = 60_000, registrationMs = 120_000, timeoutMs = 120 * 60_000 } = {}) {
    const deadline = now() + timeoutMs;
    let firstMissing;
    let lastMessage;
    while (true) {
        const outcome = await inspect();
        const message = `${outcome.status}: ${outcome.detail}`;
        if (message !== lastMessage) log(message);
        lastMessage = message;
        if (!['missing', 'running'].includes(outcome.status)) return outcome;
        const time = now();
        firstMissing = outcome.status === 'missing' ? firstMissing ?? time : undefined;
        const until = firstMissing === undefined ? deadline : Math.min(deadline, firstMissing + registrationMs);
        if (time >= until) return outcome;
        await pause(Math.min(pollMs, until - time));
    }
}

async function main() {
    const { GITHUB_REPOSITORY: repository, PR_NUMBER, MERGE_SHA, GITHUB_STEP_SUMMARY } = process.env;
    const number = Number(PR_NUMBER);
    const outcome = await waitForPrChecks(() => inspectPrChecks(repository, number, MERGE_SHA));
    const runLink = outcome.runId ? ` [Workflow run](https://github.com/${repository}/actions/runs/${outcome.runId})` : '';
    const message = `[PR #${number}](https://github.com/${repository}/pull/${number}) at \`${MERGE_SHA}\` — **${outcome.status}**. ${outcome.detail}${runLink}`;
    if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, message + '\n');
    if (outcome.status !== 'passed') throw new Error(`${outcome.status}: ${outcome.detail} Inspect the PR Checks tab, then re-run verification.`);
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
