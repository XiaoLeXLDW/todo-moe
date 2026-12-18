import { afterEach, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { verifyGeneratedSplash } from './apk-splash.mjs';

const { AndroidConfig } = require('@expo/config-plugins');
const brand = require('../../apps/mobile/moe/brand/with-todo-moe.cjs');
const shortcuts = require('../../apps/mobile/plugins/android-app-shortcuts');
const context = require('../../apps/mobile/plugins/android-manifest-fixes');
const widget = require('../../apps/mobile/plugins/android-widget');
const tile = require('../../apps/mobile/plugins/android-quick-settings-tile');
const { removeOtherChannelLegacyWidgetReceiver } = require('../../apps/mobile/moe/brand/manifest-intents.cjs');
const share = require('../../node_modules/expo-share-intent/plugin/build/android/withAndroidIntentFilters').withAndroidIntentFilters;
const generatedScheme = require('../../node_modules/expo-dev-client/plugin/build/withGeneratedAndroidScheme').setGeneratedAndroidScheme;
const params = require('../../apps/mobile/app.json').expo.plugins.find((entry: any) => Array.isArray(entry) && entry[0] === 'expo-share-intent')[1];
const fixtureRoot = resolve(import.meta.dir, '../../build/moe/manifest-intent-fixtures');
const fixtures: string[] = [];
afterEach(() => {
    for (const directory of fixtures.splice(0)) {
        if (!realpathSync(directory).startsWith(realpathSync(fixtureRoot) + sep)) throw new Error('Invalid owned fixture cleanup path.');
        rmSync(directory, { recursive: true, force: true });
    }
});

const node = (name: string) => ({ $: { 'android:name': name } });
const view = (data: any[] = [{ $: { 'android:scheme': 'todomoe-dev' } }]) => ({
    action: [node('android.intent.action.VIEW')],
    category: [node('android.intent.category.DEFAULT'), node('android.intent.category.BROWSABLE')], data,
});
const fresh = () => ({ manifest: {
    $: { 'xmlns:android': 'http://schemas.android.com/apk/res/android', 'xmlns:tools': 'http://schemas.android.com/tools' },
    application: [{ $: { 'android:name': '.MainApplication' }, activity: [{
        $: { 'android:name': '.MainActivity', 'android:launchMode': 'singleTask' },
        'intent-filter': [{ action: [node('android.intent.action.MAIN')], category: [node('android.intent.category.LAUNCHER')] }],
    }] }],
} });
async function fixture(manifest: any = fresh()) {
    mkdirSync(fixtureRoot, { recursive: true });
    const directory = mkdtempSync(join(fixtureRoot, 'case-')); fixtures.push(directory);
    // Resolve the real brand plugin's dependency rewrite to this owned stub;
    // no production node_modules file or generated Android project is touched.
    const dependency = join(directory, 'node_modules/react-native-alarm-notification');
    mkdirSync(dependency, { recursive: true });
    writeFileSync(join(dependency, 'package.json'), '{"name":"react-native-alarm-notification","version":"0.0.0"}');
    const platform = join(directory, 'android');
    const file = join(platform, 'app/src/main/AndroidManifest.xml');
    await AndroidConfig.Manifest.writeAndroidManifestAsync(file, manifest);
    return { directory, platform, file };
}
async function finalize(f: Awaited<ReturnType<typeof fixture>>, development = true, plugins: unknown[] = []) {
    const scheme = development ? 'todomoe-dev' : 'todomoe';
    const packageName = `io.github.xiaolexldw.todomoe${development ? '.dev' : ''}`;
    const config = brand({ android: { package: packageName }, plugins }, { scheme });
    await config.mods.android.finalized({ ...config, modRequest: { projectRoot: f.directory, platformProjectRoot: f.platform, platform: 'android', modName: 'finalized' } });
    return AndroidConfig.Manifest.readAndroidManifestAsync(f.file);
}
async function cycle(f: Awaited<ReturnType<typeof fixture>>, development = true, expoSchemes = false) {
    let manifest = await AndroidConfig.Manifest.readAndroidManifestAsync(f.file);
    const config = { name: 'Todo Moe', slug: development ? 'todo-moe-dev' : 'todo-moe', scheme: development ? 'todomoe-dev' : 'todomoe', android: { package: `io.github.xiaolexldw.todomoe${development ? '.dev' : ''}` } };
    if (expoSchemes) {
        manifest = AndroidConfig.Scheme.setScheme(config, manifest);
        manifest = generatedScheme(config, manifest);
    }
    for (const plugin of [shortcuts, context, (cfg: any) => share(cfg, params)]) {
        const configured = plugin(structuredClone(config));
        manifest = (await configured.mods.android.manifest({ ...configured, modResults: manifest, modRequest: { projectRoot: f.directory, platformProjectRoot: f.platform, platform: 'android', modName: 'manifest' } })).modResults;
    }
    await AndroidConfig.Manifest.writeAndroidManifestAsync(f.file, manifest);
    return finalize(f, development);
}
function filters(manifest: any) { return manifest.manifest.application[0].activity.find((entry: any) => entry.$['android:name'] === '.MainActivity')['intent-filter']; }
function contextFilters(manifest: any) { return manifest.manifest.application[0].receiver.find((entry: any) => entry.$['android:name'].endsWith('.ContextAutomationReceiver'))['intent-filter']; }

// Two full PNG generations plus pixel comparisons at all densities can take
// over 15s on a throttled Windows host. Do not tear down a live fixture.
test('the real finalized mod refreshes stale splash images and all qualified styles on repeated prebuilds', async () => {
    const f = await fixture();
    const res = join(f.platform, 'app/src/main/res');
    const mobile = resolve(import.meta.dir, '../../apps/mobile');
    const options = require('../../apps/mobile/app.json').expo.plugins.find((entry: any) => entry[0] === 'expo-splash-screen')[1];
    const image = resolve(mobile, options.image);
    const plugins = [['expo-splash-screen', { ...options, image, dark: { ...options.dark, image } }]];
    const Jimp = require('jimp-compact');
    const style = '<style name="Theme.App.SplashScreen" parent="Theme.SplashScreen"><item name="android:windowSplashScreenBehavior">icon_preferred</item><item name="postSplashScreenTheme">@style/AppTheme</item></style>';
    const sibling = '<style name="Other"><item name="android:windowSplashScreenBehavior">icon_preferred</item></style>';
    for (const dir of ['values', 'values-night-v31']) {
        mkdirSync(join(res, dir), { recursive: true });
        writeFileSync(join(res, dir, 'styles.xml'), '<resources>' + style + sibling + '</resources>');
    }
    const stale = join(res, 'drawable-mdpi');
    mkdirSync(stale, { recursive: true });
    await new Jimp(288, 288, 0x141a20ff).writeAsync(join(stale, 'splashscreen_logo.png'));
    for (const [dir, color] of [['values', options.backgroundColor], ['values-night', options.dark.backgroundColor]]) {
        mkdirSync(join(res, dir), { recursive: true });
        writeFileSync(join(res, dir, 'colors.xml'), '<resources><color name="splashscreen_background">' + color + '</color></resources>');
    }
    await expect(verifyGeneratedSplash(res)).rejects.toThrow('Stale forced splash icon');
    await finalize(f, true, plugins);
    const firstRun = readFileSync(join(stale, 'splashscreen_logo.png'));
    await finalize(f, true, plugins);
    expect(await verifyGeneratedSplash(res)).toHaveLength(10);
    expect(readFileSync(join(stale, 'splashscreen_logo.png'))).toEqual(firstRun);
    for (const dir of ['values', 'values-night-v31']) {
        const xml = await AndroidConfig.Resources.readResourcesXMLAsync({ path: join(res, dir, 'styles.xml') });
        const [splash, other] = xml.resources.style;
        expect(splash.item).toEqual([{ $: { name: 'postSplashScreenTheme' }, _: '@style/AppTheme' }]);
        expect(other.item[0]._).toBe('icon_preferred');
    }
    for (const [density, scale] of Object.entries({ mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 })) {
        const day = readFileSync(join(res, 'drawable-' + density, 'splashscreen_logo.png'));
        expect(day.equals(readFileSync(join(res, 'drawable-night-' + density, 'splashscreen_logo.png')))).toBe(true);
        const bitmap = await Jimp.read(day);
        const side = 288 * scale;
        expect([bitmap.bitmap.width, bitmap.bitmap.height]).toEqual([side, side]);
        const alpha = (x: number, y: number) => bitmap.getPixelColor(x, y) & 255;
        expect([alpha(0, 0), alpha(side - 1, 0), alpha(0, side - 1), alpha(side - 1, side - 1)]).toEqual([0, 0, 0, 0]);
        expect(alpha(side / 2, side / 2)).toBe(255);
    }
    expect(readFileSync(join(res, 'values-v31/moe_splash.xml'), 'utf8')).toContain('@android:color/system_neutral1_50');
    expect(readFileSync(join(res, 'values-night-v31/moe_splash.xml'), 'utf8')).toContain('@android:color/system_neutral1_900');
}, 60_000);

test('launcher shortcuts, notification shade tile and 1x1 picker use Simplified Chinese resources', async () => {
    const f = await fixture();
    const config = { android: { package: 'io.github.xiaolexldw.todomoe.dev' } };
    const request = { projectRoot: resolve(import.meta.dir, '../../apps/mobile'), platformProjectRoot: f.platform, platform: 'android' };
    let manifest = await AndroidConfig.Manifest.readAndroidManifestAsync(f.file);
    for (const plugin of [shortcuts, tile, widget]) {
        const configured = plugin(structuredClone(config), { label: 'Todo Moe Dev' });
        manifest = (await configured.mods.android.manifest({ ...configured, modResults: manifest,
            modRequest: { ...request, modName: 'manifest' } })).modResults;
        await configured.mods.android.dangerous({ ...configured, modRequest: { ...request, modName: 'dangerous' } });
    }
    await AndroidConfig.Manifest.writeAndroidManifestAsync(f.file, manifest);
    const branded = await finalize(f);
    const res = join(f.platform, 'app/src/main/res');
    const values = (dir: string) => readdirSync(join(res, dir)).filter(file => file.endsWith('.xml'))
        .map(file => readFileSync(join(res, dir, file), 'utf8')).join('\n');
    const chinese = values('values-b+zh+Hans');
    const defaults = values('values');
    const labels = {
        shortcut_open_focus_short: '今天', shortcut_add_task_short: '新增', shortcut_open_calendar_short: '日历',
        quick_settings_capture_tile_label: '快速记录', mindwtr_quick_capture_widget_label: '快速记录',
        mindwtr_quick_capture_widget_description: '快速记录任务到收件箱',
    };
    const shortcutsXml = readFileSync(join(res, 'xml/mindwtr_shortcuts.xml'), 'utf8');
    const pickerXml = readFileSync(join(res, 'xml/mindwtr_quick_capture_widget_info.xml'), 'utf8');
    const app = branded.manifest.application[0];
    for (const [key, label] of Object.entries(labels)) {
        expect(chinese).toContain(`name="${key}">${label}</string>`);
        expect(defaults).toContain(`name="${key}">`);
        const consumer = key.startsWith('shortcut_') ? shortcutsXml : key.endsWith('_description') ? pickerXml : JSON.stringify(app);
        expect(consumer).toContain(`@string/${key}`);
    }
});

test('real shortcut/context/share plugins plus final brand transform remain idempotent over repeated Dev prebuild cycles', async () => {
    const f = await fixture();
    const once = await cycle(f);
    const twice = await cycle(f);
    expect(twice).toEqual(once);
    expect(filters(twice)).toHaveLength(5); // launcher, VIEW, CREATE_NOTE, SEND, SEND_MULTIPLE
    expect(contextFilters(twice)).toHaveLength(2); // with URI versus without URI
    expect(await cycle(f)).toEqual(twice);
});

test('Dev -> Stable -> Dev with real plugins preserves identities without duplicate growth', async () => {
    const f = await fixture();
    const dev = await cycle(f);
    const stable = await cycle(f, false);
    expect(filters(stable)).toHaveLength(filters(dev).length);
    expect(contextFilters(stable)).toHaveLength(2);
    expect(JSON.stringify(stable)).not.toContain('todomoe-dev');
    expect(await cycle(f, false)).toEqual(stable);
    expect(await cycle(f, true)).toEqual(dev);
});

test('repeated Expo prebuilds keep the Dev launcher scheme out of Stable', async () => {
    const f = await fixture();
    await cycle(f, true, true);
    const stable = await cycle(f, false, true);
    const assertNoRepeatedData = (manifest: any) => {
        for (const filter of filters(manifest)) {
            const values = (filter.data ?? []).map((entry: any) => JSON.stringify(entry));
            expect(new Set(values).size).toBe(values.length);
        }
    };
    assertNoRepeatedData(stable);
    expect(JSON.stringify(stable)).not.toContain('exp+todo-moe');
    expect(JSON.stringify(stable)).not.toContain('todomoe-dev');
    expect(JSON.stringify(stable)).toContain('"android:scheme":"todomoe"');
    expect(await cycle(f, false, true)).toEqual(stable);
    const dev = await cycle(f, true, true); assertNoRepeatedData(dev);
    expect(await cycle(f, true, true)).toEqual(dev);
    const schemes = filters(dev).flatMap((filter: any) => (filter.data ?? []).map((entry: any) => entry.$['android:scheme']));
    expect(schemes).not.toContain('exp+todo-moe');
    expect(schemes).toContain('exp+todo-moe-dev');
});

test('removes only exact nodes/filters and preserves all attributes, unknown tags and different ordered data', async () => {
    const manifest: any = fresh();
    const duplicate: any = view();
    duplicate.action.push(structuredClone(duplicate.action[0]));
    duplicate.category.push(structuredClone(duplicate.category[0]));
    duplicate.data.push(structuredClone(duplicate.data[0]));
    const distinct = [
        { ...view(), $: { 'android:priority': '1' } },
        { ...view(), $: { 'android:autoVerify': 'true' } },
        view([{ $: { 'android:scheme': 'todomoe-dev', 'android:host': 'one' } }]),
        view([{ $: { 'android:scheme': 'todomoe-dev', 'android:host': 'two' } }]),
        view([{ $: { 'android:scheme': 'todomoe-dev', 'android:pathPrefix': '/one' } }]),
        view([{ $: { 'android:scheme': 'todomoe-dev', 'android:path': '/one' } }]),
        view([{ $: { 'android:mimeType': 'text/plain' } }]),
        { ...view(), action: [node('android.intent.action.SEND')] },
        { ...view(), category: [node('android.intent.category.DEFAULT')] },
        { ...view(), 'uri-relative-filter-group': [{ $: { 'android:allow': 'false' }, data: [{ $: { 'android:path': '/blocked' } }] }] },
        view([{ $: { 'android:host': 'one' } }, { $: { 'android:host': 'two' } }]),
        view([{ $: { 'android:host': 'two' } }, { $: { 'android:host': 'one' } }]),
    ];
    manifest.manifest.application[0].activity[0]['intent-filter'] = [duplicate, structuredClone(duplicate), ...distinct];
    for (const component of ['activity-alias', 'receiver', 'service']) {
        manifest.manifest.application[0][component] = [{ $: { 'android:name': `example.${component}` }, 'intent-filter': [view(), view()] }];
    }
    const f = await fixture(manifest);
    const result = await finalize(f);
    expect(filters(result)).toEqual([view(), ...distinct]);
    for (const component of ['activity-alias', 'receiver', 'service']) expect(result.manifest.application[0][component][0]['intent-filter']).toEqual([view()]);
    const once = readFileSync(f.file, 'utf8');
    expect(await finalize(f)).toEqual(result);
    expect(readFileSync(f.file, 'utf8')).toBe(once);
});

async function widgetCycle(f: Awaited<ReturnType<typeof fixture>>, development: boolean, finalizeBrand = true) {
    const config = widget({ android: { package: `io.github.xiaolexldw.todomoe${development ? '.dev' : ''}` } });
    const manifest = (await config.mods.android.manifest({ ...config,
        modResults: await AndroidConfig.Manifest.readAndroidManifestAsync(f.file),
        modRequest: { projectRoot: f.directory, platformProjectRoot: f.platform, platform: 'android', modName: 'manifest' },
    })).modResults;
    await AndroidConfig.Manifest.writeAndroidManifestAsync(f.file, manifest);
    return finalizeBrand ? finalize(f, development) : manifest;
}

test('real widget plugin Dev -> Stable -> Dev retains only the current channel legacy receiver', async () => {
    const f = await fixture();
    const stableName = 'io.github.xiaolexldw.todomoe.widget.TasksWidget';
    const devName = 'io.github.xiaolexldw.todomoe.dev.widget.TasksWidget';
    for (const development of [true, false, true, true]) {
        const result = await widgetCycle(f, development);
        const names = result.manifest.application[0].receiver.map((entry: any) => entry.$['android:name']);
        expect(names.filter((name: string) => name === stableName || name === devName)).toEqual([development ? devName : stableName]);
        expect(names).toContain('tech.dongdongbh.mindwtr.androidwidget.TasksWidgetProvider');
        expect(names).toContain('tech.dongdongbh.mindwtr.androidwidget.CompactWidgetProvider');
        expect(names).toContain('tech.dongdongbh.mindwtr.androidwidget.QuickCaptureWidgetProvider');
    }
});

test.each([
    [false, 'io.github.xiaolexldw.todomoe.action.CAPTURE'],
    [true, 'io.github.xiaolexldw.todomoe.dev.action.CAPTURE'],
] as const)('widget manifest registers exactly the installed capture action (development=%s)', async (development, expected) => {
    const f = await fixture();
    const manifest = await widgetCycle(f, development, false);
    for (const result of [manifest, await finalize(f, development)]) {
        const receiver = result.manifest.application[0].receiver.find((entry: any) =>
            entry.$['android:name'] === 'tech.dongdongbh.mindwtr.androidwidget.CaptureIntentReceiver');
        expect(receiver['intent-filter']).toEqual([{ action: [node(expected)] }]);
    }
});

test.each([true, false])('legacy receiver cleanup preserves current/relative/unrelated components (development=%s)', async (development) => {
    const current = `io.github.xiaolexldw.todomoe${development ? '.dev' : ''}.widget.TasksWidget`;
    const stale = `io.github.xiaolexldw.todomoe${development ? '' : '.dev'}.widget.TasksWidget`;
    const kept = [current, '.widget.TasksWidget', 'TasksWidget', 'com.example.widget.TasksWidget',
        'tech.dongdongbh.mindwtr.androidwidget.TasksWidgetProvider',
        'tech.dongdongbh.mindwtr.widget.TasksWidget', `${stale}Extra`,
        stale.replace('.widget.TasksWidget', '.widget.OtherWidget')].map((name) => ({
        $: { 'android:name': name, 'android:exported': 'false' },
        'meta-data': [{ $: { 'android:name': 'retained', 'android:value': 'unchanged' } }],
    }));
    const manifest: any = fresh();
    manifest.manifest.application[0].receiver = [kept[0], { $: { 'android:name': stale } }, ...kept.slice(1)];
    manifest.manifest.application[0].provider = [{ $: { 'android:name': stale, 'android:authorities': 'keep.provider' } }];
    const f = await fixture(manifest);
    const sourcePath = join(f.platform, 'app/src/main/java/TasksWidget.java');
    mkdirSync(join(f.platform, 'app/src/main/java'), { recursive: true });
    const source = `package ${stale.slice(0, stale.lastIndexOf('.'))};\nclass TasksWidget {}\n`;
    writeFileSync(sourcePath, source);
    const result = await finalize(f, development);
    expect(result.manifest.application[0].receiver).toEqual(kept);
    expect(result.manifest.application[0].provider).toEqual(manifest.manifest.application[0].provider);
    expect(readFileSync(sourcePath, 'utf8')).toBe(source);
    expect(await finalize(f, development)).toEqual(result);
});

test('unknown widget package cannot authorize removal from the manifest', () => {
    const manifest: any = fresh();
    manifest.manifest.application[0].receiver = [{ $: { 'android:name': 'io.github.xiaolexldw.todomoe.widget.TasksWidget' } }];
    const before = structuredClone(manifest);
    for (const packageName of ['com.example', 'io.github.xiaolexldw.todomoe.dev.extra', undefined]) {
        expect(() => removeOtherChannelLegacyWidgetReceiver(manifest, packageName)).toThrow('refusing receiver cleanup');
        expect(manifest).toEqual(before);
    }
});
