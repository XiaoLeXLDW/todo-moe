#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { request as httpsRequest } from 'node:https';
import { basename, extname, join, resolve, sep } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { releaseTag, validateReleaseRequest } from './release-policy.mjs';

const REPOSITORY = 'XiaoLeXLDW/todo-moe';
const PACKAGE = 'io.github.xiaolexldw.todomoe';
const INTENT_MARKER = '<!-- todo-moe-publish-intent:v1:';
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const validHash = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const normalizeBody = (value) => String(value ?? '').replaceAll('\r\n', '\n').replace(/\n+$/, '');
class PendingReadback extends Error {}
const serverError = (error) => error.httpStatus >= 500 && error.httpStatus < 600;

async function isDuplicateAssetName(response) {
    let body = '';
    response.setEncoding('utf8');
    try {
        for await (const chunk of response) {
            if (body.length + chunk.length > 65536) return false;
            body += chunk;
        }
        const { errors } = JSON.parse(body);
        return Array.isArray(errors) && errors.length > 0 && errors.every((error) =>
            error?.resource === 'ReleaseAsset' && error.field === 'name' && error.code === 'already_exists');
    } catch {
        return false;
    }
}

// A release upload is non-idempotent. Send the verified bytes on one fresh
// connection to the verified release ID, then resolve uncertainty only by GET.
async function postReleaseAssetOnce(releaseId, asset, { uploadRequest = httpsRequest, uploadToken = process.env.GH_TOKEN }) {
    if (!uploadToken) throw new Error('GH_TOKEN is required for release asset uploads.');
    const url = new URL(`https://uploads.github.com/repos/${REPOSITORY}/releases/${releaseId}/assets`);
    url.searchParams.set('name', asset.name);
    const mediaTypes = { '.json': 'application/json', '.md': 'text/markdown; charset=utf-8', '.apk': 'application/vnd.android.package-archive' };
    const response = await new Promise((resolve) => {
        const req = uploadRequest(url, {
            method: 'POST', agent: false, signal: AbortSignal.timeout(180_000),
            headers: {
                Accept: 'application/vnd.github+json', Authorization: `Bearer ${uploadToken}`,
                'User-Agent': 'Todo-Moe-release', 'X-GitHub-Api-Version': '2022-11-28',
                'Content-Length': asset.size, 'Content-Type': mediaTypes[extname(asset.name)] ?? 'application/octet-stream',
            },
        }, resolve);
        req.once('error', () => resolve(null));
        req.end(asset.bytes);
    });
    if (!response) return 'No HTTP response to upload';
    const status = response.statusCode;
    try {
        if (status === 201) return;
        if (status >= 500 && status < 600) return `HTTP ${status}`;
        if (status === 422 && await isDuplicateAssetName(response)) return 'HTTP 422 (asset name already exists)';
        throw new Error(`Upload of ${asset.name} refused (HTTP ${status}).`);
    } finally {
        response.destroy();
    }
}

/** No shell: tokens are argument-array entries; API bodies go through stdin. */
export async function runGh(args, options = {}) {
    try {
        return execFileSync('gh', args, {
            cwd: options.cwd,
            input: options.input,
            encoding: options.binary ? undefined : 'utf8',
            maxBuffer: options.maxBuffer ?? 256 * 1024 * 1024,
            timeout: options.timeout ?? 180_000,
            env: { ...process.env, GH_HOST: 'github.com', GH_PROMPT_DISABLED: '1', GH_DEBUG: '' },
            stdio: ['pipe', 'pipe', 'pipe'],
        });
    } catch (original) {
        const message = original.stderr?.toString() || original.message;
        const error = new Error(`GitHub operation failed: ${message}`);
        error.httpStatus = Number(message.match(/\bHTTP (\d{3})\b/i)?.[1]) || undefined;
        throw error;
    }
}

export async function inspectApprovedSource(repoDirectory, sha, versionRecord) {
    const git = (...args) => execFileSync('git', args, { cwd: repoDirectory, encoding: 'utf8' });
    const head = git('rev-parse', 'HEAD').trim();
    git('merge-base', '--is-ancestor', sha, 'origin/main');
    git('diff', '--quiet');
    git('diff', '--cached', '--quiet');
    const brand = JSON.parse(git('show', `${sha}:apps/mobile/moe/brand/config.json`));
    const recordTree = git('ls-tree', '-z', sha, '--', versionRecord);
    if (!/^100(?:644|755) blob [a-f0-9]{40}\t[^\0]+\0$/.test(recordTree)) throw new Error('Version record must be an ordinary blob at the approved SHA.');
    const record = execFileSync('git', ['show', `${sha}:${versionRecord}`], { cwd: repoDirectory });
    const license = execFileSync('git', ['show', `${sha}:LICENSE`], { cwd: repoDirectory });
    return { head, reachable: true, version: brand.version, packageName: brand.androidPackage, recordSha256: hash(record), licenseSha256: hash(license), licenseBytes: license.length };
}

function loadSignedFiles(options) {
    const { approvedSha, versionCode, repository, ref, tag } = options;
    if (repository !== REPOSITORY || ref !== 'refs/heads/main' || !/^[a-f0-9]{40}$/.test(approvedSha ?? '')) throw new Error('Publication requires the fork main workflow and a full approved SHA.');
    if (typeof options.publish !== 'boolean') throw new Error('Publish must be an explicit boolean.');
    if (options.preview !== undefined && typeof options.preview !== 'boolean') throw new Error('Preview must be boolean.');
    if (options.signedRunId !== undefined && !/^[1-9]\d*$/.test(String(options.signedRunId))) throw new Error('Invalid signed run ID.');
    const directory = realpathSync(options.directory);
    function read(name) {
        const path = join(directory, name);
        if (basename(name) !== name || /[\\/:\0]/.test(name) || !lstatSync(path).isFile() || lstatSync(path).isSymbolicLink()) throw new Error('Expected a regular signed artifact file.');
        return { name, path, bytes: readFileSync(path) };
    }
    const manifestFile = read('release-manifest.json');
    const manifest = JSON.parse(manifestFile.bytes.toString('utf8'));
    if (manifest.sourceSha !== approvedSha || manifest.dirty !== false || manifest.channel !== 'stable' || manifest.androidPackage !== PACKAGE || manifest.versionCode !== versionCode || !validHash(manifest.certificateSha256) || !validHash(manifest.unsignedSha256)) throw new Error('Signed manifest does not match the approved stable identity.');
    const expectedTag = releaseTag(manifest.version, versionCode);
    if ((tag !== undefined && tag !== expectedTag) || !Array.isArray(manifest.artifacts) || manifest.artifacts.length !== 1) throw new Error('Tag or signed APK set differs from the requested release.');
    const apk = manifest.artifacts[0];
    if (apk.file !== `todo-moe-${manifest.version}-stable-vc${versionCode}.apk` || !validHash(apk.sha256) || !Number.isSafeInteger(apk.bytes) || apk.bytes <= 0) throw new Error('Invalid signed APK descriptor.');
    const apkFile = read(apk.file);
    if (apkFile.bytes.length !== apk.bytes || hash(apkFile.bytes) !== apk.sha256) throw new Error('Local signed APK size/hash mismatch.');
    const localApks = readdirSync(directory).filter((name) => name.toLowerCase().endsWith('.apk'));
    if (localApks.length !== 1 || localApks[0] !== apk.file) throw new Error('Unexpected local APK.');
    const notes = manifest.releaseNotes;
    if (!notes || notes.file !== 'RELEASE-NOTES.md' || !validHash(notes.sha256) || !validHash(notes.versionRecordSha256) || typeof notes.versionRecord !== 'string' || notes.versionRecord.length > 240 || !notes.versionRecord.startsWith('docs/todo-moe/docs/versions/') || !notes.versionRecord.endsWith('.md') || /[\\:#?<>"|\u0000-\u001f\u007f]/u.test(notes.versionRecord) || notes.versionRecord.split('/').some((part) => !part || part === '.' || part === '..')) throw new Error('Signed manifest requires verified releaseNotes and a repository-relative version record.');
    const notesFile = read(notes.file);
    if (hash(notesFile.bytes) !== notes.sha256) throw new Error('Local release notes hash mismatch.');
    const sumsFile = read('SHA256SUMS');
    if (sumsFile.bytes.toString('utf8').trim() !== `${apk.sha256}  ${apk.file}`) throw new Error('SHA256SUMS does not describe exactly the signed APK.');
    const assets = [manifestFile, notesFile, sumsFile, apkFile].map((file) => ({ ...file, size: file.bytes.length, sha256: hash(file.bytes) }));
    const notesBody = normalizeBody(notesFile.bytes.toString('utf8'));
    if (notesBody.includes(INTENT_MARKER)) throw new Error('Release notes contain a reserved publication marker.');
    const intent = hash(JSON.stringify({ tag: expectedTag, sourceSha: approvedSha, assets: assets.map(({ name, size, sha256 }) => ({ name, size, sha256 })).sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0) }));
    return { directory, manifest, assets, tag: expectedTag, title: `Todo Moe ${expectedTag}`, body: `${notesBody}\n\n${INTENT_MARKER}${intent} -->\n`, intent };
}

/** Restore only an exact same-artifact draft. Existing published releases are
 * read-only: either all immutable data matches and this is a no-op, or fail. */
export async function publishRelease(options, dependencies = {}) {
    const local = loadSignedFiles(options);
    const runner = dependencies.gh ?? runGh;
    let readDeadline;
    const gh = (args, configuration) => {
        if ((options.preview || readDeadline !== undefined) && !(args[0] === 'api' && args[1] === '--method' && args[2] === 'GET')) throw new Error('Read-only GitHub verification forbids writes.');
        if (readDeadline !== undefined) {
            const remaining = readDeadline - Date.now();
            if (remaining <= 0) throw new PendingReadback('Readback time limit reached.');
            return runner(args, { ...configuration, timeout: remaining });
        }
        return runner(args, configuration);
    };
    // One observation can include several paginated or binary GETs. The whole
    // observation and its retries share a wall-clock budget, including gh time.
    async function readBack(observe) {
        readDeadline = Date.now() + 60_000;
        try {
            for (let attempt = 0; ; attempt++) {
                try { return await observe(); }
                catch (error) {
                    if (!(error instanceof PendingReadback) && !serverError(error)) throw error;
                    const delay = 1000 * 2 ** attempt;
                    if (attempt >= 5 || Date.now() + delay >= readDeadline) {
                        throw new Error(`GitHub readback did not converge after ${attempt + 1} observation(s): ${error.message}`);
                    }
                    await (dependencies.sleep ?? sleep)(delay);
                }
            }
        } finally {
            readDeadline = undefined;
        }
    }
    // A server error may arrive after the write committed. Reconcile by GET
    // only; a failed observation must never replay the original mutation.
    async function writeOnce(write, confirm) {
        try { await write(); return true; }
        catch (error) {
            if (!serverError(error)) throw error;
            try { await readBack(confirm); }
            catch (readError) { throw new Error(`GitHub write returned HTTP ${error.httpStatus}. ${readError.message}`); }
            return false;
        }
    }
    const source = await (dependencies.inspectSource ?? inspectApprovedSource)(options.repoDirectory, options.approvedSha, local.manifest.releaseNotes.versionRecord);
    if (source.head !== options.approvedSha || source.reachable !== true || source.version !== local.manifest.version || source.packageName !== PACKAGE || source.recordSha256 !== local.manifest.releaseNotes.versionRecordSha256) throw new Error('Approved commit/version record is not the verified main source.');
    if (options.reviewPlan !== undefined) {
        const plan = options.reviewPlan;
        if (!plan || plan.preview !== true || plan.intent !== local.intent || plan.sourceSha !== options.approvedSha || plan.versionCode !== options.versionCode || plan.repository !== options.repository || plan.publish !== options.publish || plan.signedRunId !== (options.signedRunId === undefined ? null : String(options.signedRunId))) throw new Error('Reviewed plan differs from the requested signed run, inputs or immutable artifact.');
    }
    const base = `repos/${REPOSITORY}`;
    let changed = false;
    async function api(method, endpoint, body) {
        const args = ['api', '--method', method, `${base}/${endpoint}`, '-H', 'Accept: application/vnd.github+json', '-H', 'X-GitHub-Api-Version: 2022-11-28'];
        if (body !== undefined) args.push('--input', '-');
        return JSON.parse(String(await gh(args, { cwd: options.repoDirectory, input: body === undefined ? undefined : JSON.stringify(body) })));
    }
    async function optional(endpoint) {
        try { return await api('GET', endpoint); } catch (error) { if (error.httpStatus === 404) return null; throw error; }
    }
    async function all(endpoint) {
        const values = [];
        for (let page = 1; page <= 10; page++) {
            const batch = await api('GET', `${endpoint}?per_page=100&page=${page}`);
            if (!Array.isArray(batch)) throw new Error('Unexpected paginated GitHub response.');
            values.push(...batch);
            if (batch.length < 100) return values;
        }
        throw new Error('GitHub pagination limit exceeded.');
    }
    async function tagSha() {
        const tag = await optional(`git/ref/tags/${encodeURIComponent(local.tag)}`);
        if (!tag) return null;
        let object = tag.object;
        for (let depth = 0; object?.type === 'tag' && depth < 8; depth++) object = (await api('GET', `git/tags/${object.sha}`)).object;
        if (object?.type !== 'commit' || !/^[a-f0-9]{40}$/.test(object.sha)) throw new Error('Invalid or excessive annotated tag chain.');
        return object.sha;
    }
    async function getRelease() {
        const tagged = await optional(`releases/tags/${encodeURIComponent(local.tag)}`);
        if (tagged) return tagged;
        // GitHub's tag endpoint can omit drafts; the authenticated release list
        // includes them. Keep the exact-tag and immutable-content checks below.
        const matching = (await all('releases')).filter((item) => item.tag_name === local.tag);
        if (matching.length > 1) throw new Error('Multiple releases use the requested tag_name.');
        return matching[0] ?? null;
    }
    let releaseId;
    function assertRelease(release) {
        const fields = [];
        if (!Number.isSafeInteger(release.id) || release.id <= 0 || (releaseId !== undefined && release.id !== releaseId)) fields.push('id');
        if (release.tag_name !== local.tag) fields.push('tag_name');
        if (release.prerelease !== false) fields.push('prerelease');
        if (typeof release.draft !== 'boolean') fields.push('draft');
        if (release.name !== local.title) fields.push('name');
        const body = normalizeBody(release.body);
        if (body !== normalizeBody(local.body)) fields.push(`body.sha256 expected ${hash(normalizeBody(local.body))}, got ${hash(body)}`);
        if (fields.length) throw new Error(`Release belongs to a different immutable artifact set. Mismatched fields: ${fields.join(', ')}`);
        releaseId = release.id;
    }
    async function verifyAssets(release, requireAll) {
        assertRelease(release);
        const assets = await all(`releases/${release.id}/assets`);
        const expected = new Map(local.assets.map((asset) => [asset.name, asset]));
        // A post-release legal supplement may accompany the original signed set.
        // Accept only the exact LICENSE bytes from the approved source commit;
        // this does not alter the four-file intent or allow arbitrary extra assets.
        if (validHash(source.licenseSha256) && Number.isSafeInteger(source.licenseBytes) && source.licenseBytes > 0) {
            expected.set('LICENSE-AGPL-3.0.txt', { name: 'LICENSE-AGPL-3.0.txt', size: source.licenseBytes, sha256: source.licenseSha256 });
        }
        const seen = new Set();
        const pending = [];
        for (const asset of assets) {
            const file = expected.get(asset.name);
            if (!file || seen.has(asset.name)) throw new Error(`Unexpected or duplicate remote asset: ${asset.name}`);
            seen.add(asset.name);
            if (!Number.isSafeInteger(asset.id) || asset.id <= 0) throw new Error(`Invalid remote asset id: ${asset.name}`);
            const digest = typeof asset.digest === 'string' ? asset.digest.match(/^sha256:([a-f0-9]{64})$/i)?.[1]?.toLowerCase() : null;
            if (digest && digest !== file.sha256) throw new Error(`Remote asset hash mismatch: ${asset.name} digest expected ${file.sha256}, got ${digest}`);
            const metadata = `${asset.name} state=${asset.state}, size=${asset.size}, expected uploaded/${file.size}`;
            if (asset.state === 'starter' || asset.state === 'open') {
                pending.push(metadata);
                continue;
            }
            if (asset.state !== 'uploaded' || !Number.isSafeInteger(asset.size) || asset.size < 0) throw new Error(`Remote asset metadata mismatch: ${metadata}`);
            if (!digest) {
                const bytes = Buffer.from(await gh(['api', '--method', 'GET', `${base}/releases/assets/${asset.id}`, '-H', 'Accept: application/octet-stream'], { cwd: options.repoDirectory, binary: true, maxBuffer: file.size + 65536 }));
                const actual = hash(bytes);
                if (bytes.length !== file.size || actual !== file.sha256) throw new Error(`Remote asset download hash mismatch: ${asset.name} expected ${file.sha256}, got ${actual} (${bytes.length} bytes)`);
            }
            // GitHub can update the listing after the uploaded bytes are ready.
            if (asset.size !== file.size) pending.push(metadata);
        }
        if (pending.length) throw new PendingReadback(`Pending remote assets: ${pending.join(', ')}`);
        const missing = local.assets.filter((asset) => !seen.has(asset.name));
        if (requireAll && missing.length) throw new PendingReadback(`Remote release is incomplete: ${missing.map((asset) => asset.name).join(', ')}`);
        return missing;
    }
    async function verifyTag() {
        const sha = await tagSha();
        if (!sha) throw new PendingReadback(`Tag ${local.tag} is not visible.`);
        if (sha !== options.approvedSha) throw new Error(`Release tag conflicts with the approved SHA: expected ${options.approvedSha}, got ${sha}`);
    }
    async function verifiedRelease(requireAll = false) {
        await verifyTag();
        const release = await getRelease();
        if (!release) throw new PendingReadback(`Release ${local.tag} is not visible in the tag lookup or release list.`);
        try {
            const missing = await verifyAssets(release, requireAll || release.draft === false);
            return { release, missing };
        } catch (error) {
            if (error.httpStatus === 404) throw new PendingReadback(`Release ${release.id} asset listing or content is not visible (HTTP 404).`);
            throw error;
        }
    }
    async function assertNoNewerPublished() {
        const newer = (await all('releases')).some((item) => !item.draft && !item.prerelease && item.tag_name !== local.tag && /^moe-v\d+\.\d+\.\d+-vc\d+$/.test(item.tag_name) && Number(item.tag_name.match(/-vc(\d+)$/)[1]) >= options.versionCode);
        if (newer) throw new Error('A newer/equal versionCode is already published; keep this recovered candidate as draft.');
    }
    function previewPlan(mode, missing) {
        return {
            preview: true, changed: false, mode, repository: options.repository,
            tag: local.tag, sourceSha: options.approvedSha, version: local.manifest.version,
            versionCode: options.versionCode, androidPackage: PACKAGE, channel: 'stable',
            certificateSha256: local.manifest.certificateSha256, signedRunId: options.signedRunId === undefined ? null : String(options.signedRunId),
            publish: options.publish, willPublish: options.publish && mode !== 'already-published', intent: local.intent,
            assets: local.assets.map(({ name, size, sha256 }) => ({ name, size, sha256 })),
            missing: missing.map(({ name }) => name),
        };
    }

    let sawTag = false;
    const release = await readBack(async () => {
        const existingSha = await tagSha();
        if (existingSha && existingSha !== options.approvedSha) throw new Error(`Existing tag conflicts with the approved SHA: expected ${options.approvedSha}, got ${existingSha}`);
        if (existingSha) sawTag = true;
        const found = await getRelease();
        if (found) assertRelease(found);
        if (sawTag && !found) throw new PendingReadback('Orphan tag has no verifiable draft; refusing to reuse its reserved versionCode.');
        if (releaseId !== undefined && !existingSha) throw new PendingReadback(`Existing release ${releaseId} has no visible matching Git tag.`);
        return found;
    });
    if (!release) {
        const releases = await readBack(() => all('releases'));
        const tags = await readBack(() => all('tags'));
        validateReleaseRequest({ sha: options.approvedSha, version: local.manifest.version, versionCode: options.versionCode, repository: options.repository, ref: options.ref, releases, tags });
        if (options.preview) return previewPlan('create-draft', local.assets);
        // An ambiguous ref creation by itself proves no artifact intent. Only
        // resume it when the matching release can already be verified as well.
        const createdTag = await writeOnce(() => api('POST', 'git/refs', { ref: `refs/tags/${local.tag}`, sha: options.approvedSha }), () => verifiedRelease());
        changed = true;
        if (createdTag) await createDraft();
    }

    async function createDraft() {
        await readBack(verifyTag);
        const staging = mkdtempSync(join(local.directory, '.publish-notes-'));
        try {
            // Preserve the signed notes asset verbatim; only the release body
            // gets an immutable artifact-set commitment for partial-upload retry.
            const notesFile = join(staging, 'RELEASE-NOTES.md');
            writeFileSync(notesFile, local.body);
            await writeOnce(() => gh(['release', 'create', local.tag, '--repo', REPOSITORY, '--verify-tag', '--target', options.approvedSha, '--title', local.title, '--notes-file', notesFile, '--draft'], { cwd: options.repoDirectory }), () => verifiedRelease());
        } finally {
            if (!staging.startsWith(local.directory + sep)) throw new Error('Invalid temporary release-notes directory.');
            rmSync(staging, { recursive: true, force: true });
        }
    }

    let current = await readBack(() => verifiedRelease());
    if (options.preview) {
        if (current.release.draft && options.publish) await readBack(assertNoNewerPublished);
        return previewPlan(current.release.draft ? 'resume-draft' : 'already-published', current.missing);
    }
    if (!current.release.draft) return { status: 'already-published', changed, tag: local.tag, intent: local.intent };
    for (const asset of local.assets) {
        current = await readBack(() => verifiedRelease());
        if (!current.release.draft) return { status: 'already-published', changed, tag: local.tag, intent: local.intent };
        if (!current.missing.some((missing) => missing.name === asset.name)) continue;
        const uploadStatus = await postReleaseAssetOnce(current.release.id, asset, dependencies);
        await readBack(async () => {
            const state = await verifiedRelease();
            if (state.missing.some(({ name }) => name === asset.name)) throw new PendingReadback(`${uploadStatus ? uploadStatus + '. ' : ''}Uploaded asset is not visible: ${asset.name}`);
        });
        changed = true;
    }
    current = await readBack(() => verifiedRelease(true));
    if (!current.release.draft) return { status: 'already-published', changed, tag: local.tag, intent: local.intent };
    if (!options.publish) return { status: 'draft-ready', changed, tag: local.tag, intent: local.intent };
    // A recovered older draft must not become latest after a newer stable release.
    await readBack(assertNoNewerPublished);
    current = await readBack(() => verifiedRelease(true));
    if (!current.release.draft) return { status: 'already-published', changed, tag: local.tag, intent: local.intent };
    let editError;
    try {
        await gh(['release', 'edit', local.tag, '--repo', REPOSITORY, '--draft=false', '--latest'], { cwd: options.repoDirectory });
    } catch (error) {
        editError = error;
    }
    // A successful CLI response alone does not prove publication or asset integrity.
    await readBack(async () => {
        const { release } = await verifiedRelease(true);
        if (release.draft) {
            if (editError && !serverError(editError)) throw editError;
            throw new PendingReadback(`Publication readback is still draft (draft=true)${editError ? ` after HTTP ${editError.httpStatus}` : ''}.`);
        }
    });
    return { status: 'published', changed: true, tag: local.tag, intent: local.intent };
}

export function parsePublishArgs(args) {
    const preview = args.includes('--preview');
    const reviewIndex = args.indexOf('--review-plan');
    const reviewFile = reviewIndex < 0 ? undefined : args[reviewIndex + 1];
    if (reviewIndex >= 0 && (!reviewFile || reviewFile.startsWith('--'))) throw new Error('--review-plan requires a JSON file.');
    const positions = args.filter((arg, index) => arg !== '--preview' && (reviewIndex < 0 || (index !== reviewIndex && index !== reviewIndex + 1)));
    if (positions.length > 1 || positions.some((arg) => arg.startsWith('--'))) throw new Error('Usage: publish-release.mjs [signed-directory] [--preview] [--review-plan file]');
    return { preview, reviewFile, directory: positions[0] || 'signed' };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const { preview, reviewFile, directory } = parsePublishArgs(process.argv.slice(2));
    const publish = process.env.PUBLISH ?? 'false';
    if (!['true', 'false'].includes(publish)) throw new Error('PUBLISH must be true or false.');
    publishRelease({
        directory: resolve(directory), repoDirectory: process.cwd(), preview,
        repository: process.env.GITHUB_REPOSITORY, ref: process.env.GITHUB_REF,
        approvedSha: process.env.MOE_APPROVED_SHA, versionCode: Number(process.env.MOE_VERSION_CODE),
        tag: process.env.TAG, publish: publish === 'true',
        signedRunId: process.env.MOE_SIGNED_RUN_ID,
        reviewPlan: reviewFile === undefined ? undefined : JSON.parse(readFileSync(resolve(reviewFile), 'utf8')),
    }).then((result) => console.log(JSON.stringify(result, null, 2))).catch((error) => { console.error(error.message); process.exitCode = 1; });
}
