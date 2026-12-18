import { afterEach, expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { notesDigest, readArtifactReleaseNotes, readSourceReleaseNotes, renderReleaseNotes, validateReleaseNotes, writeReleaseNotesInput } from './release-notes.mjs';

const base = resolve(import.meta.dir, '../../build/moe/release-notes-fixtures');
const created: string[] = [];
const path = 'docs/todo-moe/docs/versions/0.1.0-record.md';
const sourceNotes = () => ({ schemaVersion: 1, version: '0.1.0', changes: ['新增今日清单。'], versionRecord: path });
const record = '# 0.1.0\n\nVersion summary.\n';
const withRecord = () => ({ ...sourceNotes(), versionRecordContent: record, versionRecordSha256: notesDigest(record) });
const optionalLists = { knownIssues: [], supportedDevices: [], validation: [] };
const git = (root: string, args: string[], input?: string) => execFileSync('git', args, { cwd: root, encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'pipe'] }).trim();
function fixture() {
    mkdirSync(base, { recursive: true });
    const root = mkdtempSync(join(base, 'notes-')); created.push(root);
    mkdirSync(join(root, 'docs/todo-moe/release-notes'), { recursive: true });
    mkdirSync(join(root, 'docs/todo-moe/docs/versions'), { recursive: true });
    writeFileSync(join(root, 'docs/todo-moe/release-notes/0.1.0.json'), JSON.stringify(sourceNotes()));
    writeFileSync(join(root, path), record);
    git(root, ['init', '--quiet']);
    return root;
}
function commit(root: string, files: string[]) {
    git(root, ['add', '--', ...files]);
    git(root, ['-c', 'user.name=Notes fixture', '-c', 'user.email=fixture@localhost', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '--quiet', '-m', 'fixture']);
    return git(root, ['rev-parse', 'HEAD']);
}
afterEach(() => {
    for (const root of created.splice(0)) {
        const target = realpathSync(root);
        if (!target.startsWith(realpathSync(base) + sep)) throw new Error('Unsafe notes fixture cleanup');
        rmSync(target, { recursive: true, force: true });
    }
});

test('reads both notes and version record from the approved Git tree, not changed working files', () => {
    const root = fixture();
    const sha = commit(root, ['docs']);
    writeFileSync(join(root, path), 'Unapproved local record');
    writeFileSync(join(root, 'docs/todo-moe/release-notes/0.1.0.json'), JSON.stringify({ ...sourceNotes(), changes: ['Unapproved change'] }));
    const notes = readSourceReleaseNotes(root, '0.1.0', sha);
    expect(notes.changes).toEqual(sourceNotes().changes);
    expect(notes.versionRecordContent).toBe(record);
    expect(notes.versionRecordSha256).toBe(notesDigest(record));
});

test('rejects an untracked or symlink version record instead of following it', () => {
    const root = fixture();
    const missing = commit(root, ['docs/todo-moe/release-notes/0.1.0.json']);
    expect(() => readSourceReleaseNotes(root, '0.1.0', missing)).toThrow('regular file');
    const hash = git(root, ['hash-object', '-w', '--stdin'], '../../../../private.txt\n');
    git(root, ['update-index', '--add', '--cacheinfo', `120000,${hash},${path}`]);
    git(root, ['-c', 'user.name=Notes fixture', '-c', 'user.email=fixture@localhost', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '--quiet', '-m', 'symlink fixture']);
    expect(() => readSourceReleaseNotes(root, '0.1.0', git(root, ['rev-parse', 'HEAD']))).toThrow('regular file');
});

test('requires changes and a version record, defaults omitted lists and rejects malformed lists', () => {
    expect(validateReleaseNotes(sourceNotes(), '0.1.0')).toEqual({ ...sourceNotes(), ...optionalLists });
    for (const changes of [undefined, [], ['']]) expect(() => validateReleaseNotes({ ...sourceNotes(), changes }, '0.1.0')).toThrow('changes');
    for (const field of Object.keys(optionalLists)) {
        for (const value of [null, 'invalid', [' '], Array(21).fill('item')]) {
            expect(() => validateReleaseNotes({ ...sourceNotes(), [field]: value }, '0.1.0')).toThrow(field);
        }
    }
    expect(() => validateReleaseNotes(sourceNotes(), '0.2.0')).toThrow('version');
    for (const versionRecord of ['../secret.md', 'docs/todo-moe/docs/versions/../secret.md', 'docs/todo-moe/docs/versions/a\nb.md']) expect(() => validateReleaseNotes({ ...sourceNotes(), versionRecord }, '0.1.0')).toThrow('path');
});

test('binds the artifact input and the included version-record content separately', () => {
    const root = fixture();
    const identity = writeReleaseNotesInput(root, withRecord());
    const manifest = { version: '0.1.0', releaseNotes: identity };
    expect(readArtifactReleaseNotes(root, manifest)).toEqual({ ...withRecord(), ...optionalLists });
    const tampered = JSON.stringify({ ...withRecord(), changes: ['tampered'] });
    writeFileSync(join(root, identity.file), tampered);
    expect(() => readArtifactReleaseNotes(root, manifest)).toThrow('notes hash');
    const wrongRecord = JSON.stringify({ ...withRecord(), versionRecordContent: 'tampered record' });
    writeFileSync(join(root, identity.file), wrongRecord);
    expect(() => readArtifactReleaseNotes(root, { ...manifest, releaseNotes: { ...identity, sha256: notesDigest(wrongRecord) } })).toThrow('record content hash');
    expect(() => readArtifactReleaseNotes(root, { version: '0.1.0' })).toThrow('missing');
});

test('rejects oversized untrusted inputs before parsing', () => {
    const root = fixture(); const bytes = Buffer.alloc(256 * 1024 + 1, 32);
    writeFileSync(join(root, 'release-notes-input.json'), bytes);
    expect(() => readArtifactReleaseNotes(root, { version: '0.1.0', releaseNotes: { file: 'release-notes-input.json', sha256: notesDigest(bytes) } })).toThrow('bounded');
});

const manifest = { version: '0.1.0', versionCode: 1, sourceSha: 'a'.repeat(40), upstreamSha: 'b'.repeat(40) };
const artifact = { file: 'todo-moe-0.1.0-stable-vc1.apk', sha256: 'c'.repeat(64) };
const certificate = 'd'.repeat(64);

test('renders a short installation guide and exact signed identity for omitted or empty lists', () => {
    const expected = [
        '# Todo Moe 0.1.0', '',
        '## 更新内容', '', '- 新增今日清单。', '',
        '## 安装说明', '', '下载下方 `todo-moe-0.1.0-stable-vc1.apk` 直接覆盖安装即可（无需卸载旧版）。', '',
        '## 校验信息', '',
        '- 版本：`0.1.0` (`vc1`)',
        '- APK：`todo-moe-0.1.0-stable-vc1.apk`',
        `- SHA-256：\`${artifact.sha256}\``,
        `- 签名证书 SHA-256：\`${certificate}\``,
        `- 源码：<https://github.com/XiaoLeXLDW/todo-moe/commit/${manifest.sourceSha}>`, '',
    ].join('\n');
    for (const notes of [withRecord(), { ...withRecord(), ...optionalLists }]) {
        expect(renderReleaseNotes(notes, manifest, artifact, certificate)).toBe(expected);
    }
    expect(() => renderReleaseNotes(withRecord(), { ...manifest, sourceSha: 'main' }, artifact, certificate)).toThrow('immutable');
    expect(() => renderReleaseNotes({ ...withRecord(), versionRecordContent: 'tampered' }, manifest, artifact, certificate)).toThrow('record content hash');
});

test('renders only populated optional sections and keeps the version record out of the body', () => {
    const sections = { knownIssues: '已知问题', supportedDevices: '支持设备', validation: '测试结果' };
    for (const [field, title] of Object.entries(sections)) {
        const body = renderReleaseNotes({ ...withRecord(), [field]: ['First', 'Second'] }, manifest, artifact, certificate);
        expect(body).toContain(`## ${title}\n\n- First\n- Second\n`);
        for (const other of Object.values(sections)) if (other !== title) expect(body).not.toContain(other);
        expect(body).not.toContain(record.trim());
        expect(body).not.toContain('<details>');
    }
});

test('every release input, including the mobile version, has a matching version and summary', () => {
    const root = resolve(import.meta.dir, '../..');
    const { version } = JSON.parse(readFileSync(join(root, 'apps/mobile/moe/brand/config.json'), 'utf8'));
    const directory = join(root, 'docs/todo-moe/release-notes');
    const files = readdirSync(directory).filter((file) => file.endsWith('.json'));
    expect(files).toContain(`${version}.json`);
    for (const file of files) {
        const notes = validateReleaseNotes(JSON.parse(readFileSync(join(directory, file), 'utf8')), file.slice(0, -5));
        expect(readFileSync(join(root, notes.versionRecord), 'utf8').trim()).not.toBe('');
    }
});
