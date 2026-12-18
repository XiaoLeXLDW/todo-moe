import { expect, test } from 'bun:test';
import { createRequire } from 'node:module';
import { verifyEmbeddedAppConfig, verifyStablePayload } from './apk-identity.mjs';
import { inspectSplashTable } from './apk-splash.mjs';
const { strToU8, zipSync } = createRequire(new URL('../../packages/core/package.json', import.meta.url))('fflate');

const expected = { sourceSha: 'a'.repeat(40), dirty: false, versionCode: 42, channel: 'development',
    artworkStatus: 'family-mascot-checklist-v1', name: 'Todo Moe Dev', version: '0.1.0',
    packageName: 'io.github.xiaolexldw.todomoe.dev', scheme: 'todomoe-dev' };
const config = () => ({ name: expected.name, version: expected.version, scheme: expected.scheme,
    android: { package: expected.packageName, versionCode: expected.versionCode }, extra: { todoMoe: { ...expected } } });
const archive = (value: unknown) => zipSync({ 'assets/app.config': strToU8(JSON.stringify(value)),
    'assets/unrelated.bin': new Uint8Array(256) });

test('reads the real compressed Expo asset from an APK archive', () => {
    expect(verifyEmbeddedAppConfig(archive(config()), expected)).toEqual(expected);
});
test('rejects development routes and stale native resources in a Stable APK', () => {
    const stable = {
        'AndroidManifest.xml': strToU8('todomoe'),
        'classes.dex': strToU8('io.github.xiaolexldw.todomoe'),
        'resources.arsc': strToU8('Todo Moe'),
        'assets/index.android.bundle': strToU8('focus'),
    };
    verifyStablePayload(zipSync(stable));
    for (const [file, value] of Object.entries({
        'AndroidManifest.xml': Buffer.from('todomoe-dev', 'utf16le'),
        'classes2.dex': strToU8('todomoe-dev://capture'),
        'resources.arsc': strToU8('Todo Moe Dev'),
        'assets/index.android.bundle': strToU8('./moe-glass-lab.tsx'),
        'res/a.xml': Buffer.from('io.github.xiaolexldw.todomoe.dev', 'utf16le'),
    })) {
        expect(() => verifyStablePayload(zipSync({ ...stable, [file]: value }))).toThrow('Development marker');
    }
    expect(() => verifyStablePayload(archive(config()))).toThrow('Missing Stable payload');
});
test('rejects a cached previous source, channel, artwork or version', () => {
    for (const [key, value] of Object.entries({ sourceSha: 'b'.repeat(40), dirty: true, versionCode: 41,
        channel: 'stable', artworkStatus: 'old-placeholder' })) {
        const previous = config();
        Object.assign(previous.extra.todoMoe, { [key]: value });
        expect(() => verifyEmbeddedAppConfig(archive(previous), expected)).toThrow(`mismatch: ${key}`);
    }
});
test('rejects a different package even when provenance claims the requested build', () => {
    const value = config(); value.android.package = 'another.application';
    expect(() => verifyEmbeddedAppConfig(archive(value), expected)).toThrow('application identity');
});
test('rejects missing, malformed and oversized metadata without accepting another asset', () => {
    expect(() => verifyEmbeddedAppConfig(zipSync({ 'assets/other.config': strToU8('{}') }), expected)).toThrow('one bounded');
    expect(() => verifyEmbeddedAppConfig(zipSync({ 'assets/app.config': strToU8('{') }), expected)).toThrow();
    expect(() => verifyEmbeddedAppConfig(zipSync({ 'assets/app.config': new Uint8Array(1024 * 1024 + 1) }), expected)).toThrow('one bounded');
});

test('reads the compiled splash resources by name and rejects an inherited framework override', () => {
    const resource = (name: string, ...values: string[]) =>
        '    resource 0x7f000001 ' + name + '\n' + values.map(value => '      ' + value + '\n').join('');
    const densities = ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'];
    const table = resource('style/Theme.App.SplashScreen', '() (style) size=3 parent=style/Theme.SplashScreen (0x7f000002)',
        '  postSplashScreenTheme(0x7f0403ba)=@style/AppTheme',
        '  windowSplashScreenAnimatedIcon(0x7f040533)=@drawable/splashscreen_logo',
        '  windowSplashScreenBackground(0x7f040535)=@color/splashscreen_background') +
        resource('color/splashscreen_background', '() #fff8f7fa', '(night) #ff100f13', '(v31) @0x0106001f', '(night-v31) @0x01060028') +
        resource('drawable/splashscreen_logo', ...densities.map((density, i) => '(' + density + ') (file) res/' + i + '.png type=PNG')) +
        resource('style/Theme.SplashScreen', '() (style) size=0');
    expect(inspectSplashTable(table).logos.get('xxxhdpi')).toBe('res/4.png');
    expect(() => inspectSplashTable(table + '        0x01010668=1\n')).toThrow('Forced Android splash icon in style/Theme.SplashScreen');
    expect(() => inspectSplashTable(table.replace('(mdpi)', '(night-mdpi)'))).toThrow('Missing splash image for mdpi');
    expect(() => inspectSplashTable(table.replace('#ff100f13', '#ff0d141b'))).toThrow('Incorrect splash color (night)');
});
