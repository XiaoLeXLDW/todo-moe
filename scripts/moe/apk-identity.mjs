import { createRequire } from 'node:module';

// Use core's declared ZIP dependency in both hoisted and isolated workspaces.
const { unzipSync } = createRequire(new URL('../../packages/core/package.json', import.meta.url))('fflate');

// An accurate Expo config alone cannot rule out stale Gradle or Metro output.
export function verifyStablePayload(apk) {
    const entries = unzipSync(apk, { filter: ({ name }) =>
        /^(?:AndroidManifest\.xml|resources\.arsc|classes\d*\.dex|assets\/(?:app\.config|index\.android\.bundle)|res\/.+\.xml)$/.test(name),
    });
    for (const name of ['AndroidManifest.xml', 'classes.dex', 'resources.arsc', 'assets/index.android.bundle']) {
        if (!entries[name]?.length) throw new Error(`Missing Stable payload: ${name}`);
    }
    const markers = ['todomoe-dev', 'todo-moe-dev', 'exp+todo-moe', 'io.github.xiaolexldw.todomoe.dev',
        'Todo Moe Dev', 'moe-glass-lab', 'prompt-test-announcement'];
    for (const [name, bytes] of Object.entries(entries)) {
        const data = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        for (const marker of markers) {
            if (data.includes(marker) || data.includes(Buffer.from(marker, 'utf16le'))) {
                throw new Error(`Development marker "${marker}" in ${name}`);
            }
        }
    }
}

/** Verify the actual packaged Expo asset, including after a Gradle cache hit. */
export function verifyEmbeddedAppConfig(apk, expected) {
    let matches = 0;
    const entries = unzipSync(apk, { filter: (entry) => {
        if (entry.name !== 'assets/app.config') return false;
        matches++;
        return entry.originalSize <= 1024 * 1024;
    } });
    const bytes = entries['assets/app.config'];
    if (matches !== 1 || !bytes) throw new Error('APK must contain one bounded assets/app.config');
    const config = JSON.parse(Buffer.from(bytes).toString('utf8'));
    const identity = config.extra?.todoMoe;
    for (const key of ['sourceSha', 'dirty', 'versionCode', 'channel', 'artworkStatus', 'name', 'version', 'packageName', 'scheme']) {
        if (identity?.[key] !== expected[key]) throw new Error(`APK embedded identity mismatch: ${key}`);
    }
    if (config.name !== expected.name || config.version !== expected.version ||
        config.android?.package !== expected.packageName || config.android?.versionCode !== expected.versionCode ||
        config.scheme !== expected.scheme) throw new Error('APK embedded application identity differs from the requested build');
    return identity;
}
