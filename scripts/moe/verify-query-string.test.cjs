const { test } = require('node:test');
const assert = require('node:assert/strict');
const { dirname, join } = require('node:path');
const { readFileSync } = require('node:fs');
const { createRequire } = require('node:module');
const { patchAllQueryStringConsumers, hasCompatibleImport } = require('../../apps/mobile/scripts/patch_query_string_cjs.js');

test('all actual mobile/router/navigation consumers decode encoded Chinese and remain idempotent', () => {
    const mobile = require.resolve('../../apps/mobile/package.json');
    const fromMobile = createRequire(mobile);
    const fromNavigation = createRequire(fromMobile.resolve('@react-navigation/native/package.json'));
    const directories = [
        mobile,
        fromMobile.resolve('@react-navigation/core/package.json'),
        fromNavigation.resolve('@react-navigation/core/package.json'),
        fromMobile.resolve('expo-router/package.json'),
    ].map(dirname);
    const before = directories.map((directory) => {
        const entry = require.resolve('query-string', { paths: [directory] });
        const source = readFileSync(entry, 'utf8');
        assert.ok(hasCompatibleImport(source), `Missing postinstall repair for ${directory}: ${entry}`);
        const decoder = require.resolve('decode-uri-component', { paths: [dirname(entry)] });
        assert.equal(JSON.parse(readFileSync(join(dirname(decoder), 'package.json'), 'utf8')).version, '0.5.1');
        assert.deepEqual({ ...require(entry).parse('title=%E6%94%B6%E4%BB%B6%E7%AE%B1&space=a%20b&plus=a%2Bb') }, { title: '收件箱', space: 'a b', plus: 'a+b' });
        assert.deepEqual({ ...require(entry).parse('note=50%25&invalid=%GG&title=%E6%97%A9') }, { note: '50%', invalid: '%GG', title: '早' });
        return source;
    });
    assert.deepEqual(new Set(patchAllQueryStringConsumers()), new Set(directories));
    directories.forEach((directory, index) => assert.equal(readFileSync(require.resolve('query-string', { paths: [directory] }), 'utf8'), before[index]));
});
