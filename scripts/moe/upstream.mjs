#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const upstreamRepository = 'dongdongbh/Mindwtr';
export function selectStableRelease(releases) {
    return releases.filter(release => !release.draft && !release.prerelease && /^v?\d+\.\d+\.\d+$/.test(release.tag_name))
        .sort((a, b) => {
            const left = a.tag_name.replace(/^v/, '').split('.').map(Number);
            const right = b.tag_name.replace(/^v/, '').split('.').map(Number);
            return right[0] - left[0] || right[1] - left[1] || right[2] - left[2];
        })[0] ?? null;
}
export function assertSha(sha) { if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error('Expected a full lowercase commit SHA.'); return sha; }
function execute(command, args, cwd, allowFailure = false) {
    const result = spawnSync(command, args, { cwd, encoding:'utf8' });
    if (!allowFailure && (result.error || result.status !== 0)) throw new Error(`${command} ${args.join(' ')} failed: ${result.stderr || result.error}`);
    return result;
}
function git(cwd, ...args) {
    return execute('git', args, cwd).stdout.trim();
}
function isAncestor(root, ancestor, descendant) {
    const result = execute('git', ['merge-base', '--is-ancestor', ancestor, descendant], root, true);
    if (result.status === 0) return true;
    if (result.status === 1) return false;
    throw new Error(`Could not compare ${ancestor} with ${descendant}: ${result.stderr}`);
}
export function mergePreservingHistory(worktree, targets) {
    for(const target of targets) {
        const merge=execute('git',['-c','user.name=Todo Moe upstream sync','-c','user.email=41898282+github-actions[bot]@users.noreply.github.com','merge','--no-ff','--no-edit',target],worktree,true);
        if(merge.status!==0) {
            const conflicts=execute('git',['diff','--name-only','--diff-filter=U'],worktree).stdout.trim().split('\n').filter(Boolean);
            const failure=merge.stderr.trim()||merge.stdout.trim();
            execute('git',['merge','--abort'],worktree,true);
            return {status:conflicts.length?'conflict':'merge-failed',conflicts,failure};
        }
    }
    return {status:'merged',conflicts:[]};
}
export async function github(path) {
    const response = await fetch(`https://api.github.com/${path}`, { headers: { Accept:'application/vnd.github+json', ...(process.env.GH_TOKEN ? { Authorization:`Bearer ${process.env.GH_TOKEN}` } : {}), 'X-GitHub-Api-Version':'2022-11-28' } });
    if (!response.ok) throw new Error(`GitHub ${path}: HTTP ${response.status}`);
    return response.json();
}
async function listUpstream(endpoint) {
    const items = [];
    for (let page = 1; page <= 10; page++) {
        const batch = await github(`repos/${upstreamRepository}/${endpoint}?per_page=100&page=${page}`);
        items.push(...batch);
        if (batch.length < 100) return items;
    }
    throw new Error(`Upstream ${endpoint} exceeded the pagination limit.`);
}
async function releaseCommit(tag) {
    const repo = `repos/${upstreamRepository}`;
    const ref = await github(`${repo}/git/ref/tags/${encodeURIComponent(tag)}`);
    if (ref.ref !== `refs/tags/${tag}`) throw new Error(`Expected the exact Git ref for ${tag}.`);
    let object = ref.object;
    const visited = new Set();
    while (object.type === 'tag') {
        const sha = assertSha(object.sha);
        if (visited.has(sha)) throw new Error(`Repeated tag object ${sha} while resolving ${tag}.`);
        visited.add(sha);
        const annotated = await github(`${repo}/git/tags/${sha}`);
        if (annotated.sha !== sha) throw new Error(`Git tag object identity changed while resolving ${tag}.`);
        object = annotated.object;
    }
    if (object.type !== 'commit') throw new Error(`Release tag ${tag} points to a ${object.type} instead of a commit.`);
    return assertSha(object.sha);
}
async function resolveTarget(target) {
    const line = /^(\d+\.\d+)\.x$/.exec(target);
    const pinnedSha = /^[0-9a-f]{40}$/.test(target);
    if (target && !line && !pinnedSha && !/^v?\d+\.\d+\.\d+$/.test(target)) {
        throw new Error('Target must be a stable release tag, full lowercase commit SHA or version line such as 1.3.x.');
    }
    let releases = await listUpstream('releases');
    if (pinnedSha) {
        const tags = await listUpstream('tags');
        const matching = new Set(tags.filter(tag => tag.commit.sha === target).map(tag => tag.name));
        releases = releases.filter(release => matching.has(release.tag_name));
    } else if (line) {
        releases = releases.filter(release => release.tag_name.replace(/^v/, '').startsWith(`${line[1]}.`));
    } else if (target) {
        releases = releases.filter(release => release.tag_name === target);
    }
    const release = selectStableRelease(releases);
    if (!release) throw new Error(`No published stable upstream release matches ${target || 'the release list'}.`);
    const sha = await releaseCommit(release.tag_name);
    if (pinnedSha && sha !== target) throw new Error('Upstream tag no longer points to the requested SHA.');
    return { release, sha };
}
const brandFile = 'apps/mobile/moe/brand/config.json';

function verifyCandidateHistory(root, candidate, base, target) {
    // Every side parent must already belong to the allowed history. Only the
    // candidate's first-parent spine can contain the sync script's own commits.
    const allowed = sha => sha === target || sha === base || isAncestor(root, sha, target) || isAncestor(root, sha, base);
    const spine = git(root, 'log', '--first-parent', '--format=%H %T %P', candidate, '--not', base, target);
    for (const line of spine.split('\n').filter(Boolean)) {
        const [commit, tree, parent, ...sides] = line.split(' ');
        if (sides.length === 1) {
            const [side] = sides;
            if (!allowed(side)) {
                throw new Error(`Candidate merge ${commit} includes parent ${side} outside main ${base} and target ${target}.`);
            }
            const merged = execute('git', ['merge-tree', '--write-tree', parent, side], root, true);
            if (merged.status === 0 && merged.stdout.trim() === tree) continue;
            throw new Error(`Cannot reproduce the merge tree for candidate commit ${commit}. Inspect the existing branch.`);
        }
        if (parent && !sides.length) {
            const diff = git(root, 'diff-tree', '-r', '--raw', '--no-renames', parent, commit).split('\t');
            if (diff.length === 2 && diff[1] === brandFile && /^:100644 100644 [0-9a-f]+ [0-9a-f]+ M$/.test(diff[0])) {
                const before = JSON.parse(git(root, 'show', `${parent}:${brandFile}`));
                const contents = git(root, 'show', `${commit}:${brandFile}`);
                const { upstreamSha, upstreamRef, upstreamVersion } = JSON.parse(contents);
                if (/^v?\d+\.\d+\.\d+$/.test(upstreamRef) && upstreamVersion === upstreamRef.replace(/^v/, '')
                    && isAncestor(root, assertSha(upstreamSha), parent)
                    && allowed(upstreamSha)
                    && contents === JSON.stringify({ ...before, upstreamVersion, upstreamSha, upstreamRef }, null, 2)) continue;
            }
        }
        throw new Error(`Cannot prove candidate commit ${commit} belongs to main ${base} or target ${target}. Inspect the existing branch.`);
    }
}
function prepareCandidate(root, report) {
    const { baseSha, upstreamSha, tag } = report;
    if (git(root, 'status', '--porcelain')) throw new Error('Prepare requires a clean checkout.');
    git(root, 'fetch', '--no-tags', `https://github.com/${upstreamRepository}.git`, `refs/tags/${tag}`);
    if (git(root, 'rev-parse', 'FETCH_HEAD^{commit}') !== upstreamSha) {
        throw new Error('Upstream tag moved between discovery and fetch.');
    }
    if (isAncestor(root, upstreamSha, baseSha)) {
        report.status = 'no-update';
        return;
    }

    const candidateRef = `refs/heads/${report.branch}`;
    const existing = execute('git', ['ls-remote', '--exit-code', '--heads', 'origin', candidateRef], root, true);
    if (existing.status !== 0 && existing.status !== 2) throw new Error(`Could not inspect sync branch: ${existing.stderr}`);
    const upstreamVersion = tag.replace(/^v/, '');
    let start = baseSha;
    if (existing.status === 0) {
        git(root, 'fetch', '--no-tags', 'origin', candidateRef);
        start = assertSha(git(root, 'rev-parse', 'FETCH_HEAD^{commit}'));
        const brand = JSON.parse(git(root, 'show', `${start}:${brandFile}`));
        const recorded = assertSha(brand.upstreamSha);
        if (!isAncestor(root, recorded, upstreamSha) && !isAncestor(root, recorded, baseSha)) {
            throw new Error(`Candidate records upstream ${recorded}, outside the selected history for ${tag} (${upstreamSha}).`);
        }
        verifyCandidateHistory(root, start, baseSha, upstreamSha);
        if (recorded === upstreamSha && brand.upstreamRef === tag && brand.upstreamVersion === upstreamVersion
            && isAncestor(root, upstreamSha, start) && isAncestor(root, baseSha, start)) {
            report.status = 'candidate-ready';
            report.mergeSha = start;
            return;
        }
    }

    const worktree = join(root, 'build/upstream', `${tag}-${Date.now()}`);
    mkdirSync(dirname(worktree), { recursive: true });
    git(root, 'worktree', 'add', '--detach', worktree, start);
    report.worktree = worktree;
    Object.assign(report, mergePreservingHistory(worktree, [baseSha, upstreamSha]));
    if (report.status !== 'merged') return;

    const brandPath = join(worktree, brandFile);
    const original = readFileSync(brandPath, 'utf8');
    const updated = JSON.stringify({ ...JSON.parse(original), upstreamVersion, upstreamSha, upstreamRef: tag }, null, 2) + '\n';
    if (updated !== original) {
        writeFileSync(brandPath, updated);
        git(worktree, 'add', brandFile);
        git(worktree, '-c', 'user.name=Todo Moe upstream sync', '-c', 'user.email=41898282+github-actions[bot]@users.noreply.github.com',
            'commit', '-m', `chore(moe): record upstream ${tag}`);
    }
    report.status = 'prepared';
    report.mergeSha = assertSha(git(worktree, 'rev-parse', 'HEAD'));
}

async function main() {
    const args = process.argv.slice(2);
    const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
    const mode = args[0] || 'discover';
    if (!['discover', 'prepare'].includes(mode)) throw new Error('Use discover or prepare. Neither mode pushes or creates a PR.');
    if (args.length > 2) throw new Error('Pass at most one stable tag, full SHA or version line.');
    const target = args[1]?.trim() || (mode === 'prepare' ? '1.3.x' : '');
    const { release, sha } = await resolveTarget(target);
    const baseSha = git(root, 'rev-parse', 'HEAD');
    const report = {
        checkedAt: new Date().toISOString(), upstreamRepository, tag: release.tag_name, upstreamSha: sha, baseSha,
        status: 'discovered', mergeSha: '', branch: 'moe/upstream-sync', worktree: '', conflicts: [],
    };
    if (mode === 'prepare') prepareCandidate(root, report);
    else if (execute('git', ['cat-file', '-e', `${sha}^{commit}`], root, true).status === 0 && isAncestor(root, sha, baseSha)) {
        report.status = 'no-update';
    }
    if (report.mergeSha) {
        report.changedFiles = git(root, 'diff', '--name-only', baseSha, report.mergeSha).split('\n').filter(Boolean);
        report.reviewFlags = report.changedFiles.filter(file => /core|storage|sync|migration|permission|complete|alarm|workflow|brand|release/i.test(file));
    }
    mkdirSync(join(root,'build/moe'),{recursive:true});
    writeFileSync(join(root,'build/moe/upstream-report.json'),JSON.stringify(report,null,2)+'\n');
    if (process.env.GITHUB_STEP_SUMMARY) {
        appendFileSync(process.env.GITHUB_STEP_SUMMARY,
            `Stable release discovery at ${report.checkedAt}\n\n- Upstream ${report.tag} at \`${sha}\`\n- Base \`${baseSha}\`\n- Result ${report.status}\n`);
    }
    if(process.env.GITHUB_OUTPUT) for(const [key,value] of Object.entries({status:report.status,sha:report.mergeSha,tag:report.tag,worktree:report.worktree})) appendFileSync(process.env.GITHUB_OUTPUT,`${key}=${value}\n`);
    console.log(JSON.stringify(report,null,2));
    if(report.status==='conflict'||report.status==='merge-failed') process.exitCode=2;
}
if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) main().catch((error)=>{console.error(error.message);process.exitCode=1;});
