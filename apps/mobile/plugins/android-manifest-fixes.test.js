import { describe, expect, it, vi } from 'vitest';

const plugin = require('./android-manifest-fixes');

const {
    BACKUP_RULES_XML,
    DATA_EXTRACTION_RULES_XML,
    buildContextIntentFilter,
    ensureBackupRules,
    ensureContextAutomationHeadlessService,
    ensureContextAutomationReceiver,
    removeContextIntentFilters,
    setProfileable,
    mergeToolsRemove,
} = plugin.__testables;

describe('android-manifest-fixes', () => {
  it('removes a previous Dev profileable setting in Stable even with the environment flag set', async () => {
    vi.stubEnv('ANDROID_PROFILEABLE', '1');
    try {
      const application = { activity: [] };
      for (const channel of ['development', 'stable']) {
        const config = plugin({ name: 'Todo Moe', slug: 'todo-moe', extra: { todoMoe: { channel } } });
        await config.mods.android.manifest({
          ...config,
          modResults: { manifest: { application: [application] } },
          modRequest: { platform: 'android', modName: 'manifest' },
        });
        expect(Boolean(application.profileable)).toBe(channel === 'development');
      }
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('handles fold size changes in MainActivity without replacing existing config flags or other activities', async () => {
    const existingFlags = 'keyboard|keyboardHidden|orientation|screenSize|screenLayout|uiMode|density';
    const otherActivity = {
      $: { 'android:name': 'example.OtherActivity', 'android:configChanges': 'orientation|screenSize' },
    };
    const mainActivity = {
      $: { 'android:name': '.MainActivity', 'android:configChanges': existingFlags },
    };
    const configured = plugin({ name: 'Todo Moe Dev', slug: 'todo-moe-dev' });
    const input = {
      ...configured,
      modResults: { manifest: { application: [{ activity: [otherActivity, mainActivity] }] } },
      modRequest: { platform: 'android', modName: 'manifest' },
    };

    const first = await configured.mods.android.manifest(input);
    expect(mainActivity.$['android:configChanges']).toBe(`${existingFlags}|smallestScreenSize`);
    expect(otherActivity.$).toEqual({
      'android:name': 'example.OtherActivity',
      'android:configChanges': 'orientation|screenSize',
    });

    await configured.mods.android.manifest(first);
    expect(mainActivity.$['android:configChanges']).toBe(`${existingFlags}|smallestScreenSize`);
  });

  it.each([
    { label: 'MainActivity absent', activities: [] },
    { label: 'config flags absent', activities: [{ $: { 'android:name': '.MainActivity' } }] },
  ])(
    'adds fold size handling when $label',
    async ({ activities }) => {
      const configured = plugin({ name: 'Todo Moe Dev', slug: 'todo-moe-dev' });
      const result = await configured.mods.android.manifest({
        ...configured,
        modResults: { manifest: { application: [{ activity: activities }] } },
        modRequest: { platform: 'android', modName: 'manifest' },
      });
      const mainActivity = result.modResults.manifest.application[0].activity.find(
        (activity) => activity.$['android:name'] === '.MainActivity',
      );
      expect(mainActivity.$['android:configChanges']).toBe('smallestScreenSize');
    },
  );

  it('keeps manifest remove directives idempotent across repeated prebuilds', () => {
    const attribute = 'android:screenOrientation';
    expect(mergeToolsRemove(undefined, attribute)).toBe(attribute);
    expect(mergeToolsRemove(`${attribute}, ${attribute}`, attribute)).toBe(attribute);
    expect(mergeToolsRemove(['android:theme', attribute], attribute)).toBe(`android:theme,${attribute}`);
    expect(mergeToolsRemove(mergeToolsRemove('android:theme', attribute), attribute)).toBe(`android:theme,${attribute}`);
  });
  it('moves context automation custom actions from MainActivity to a receiver', () => {
    const mainActivity = {
      $: { 'android:name': '.MainActivity' },
      'intent-filter': [
        buildContextIntentFilter(),
        buildContextIntentFilter({ dataScheme: 'mindwtr' }),
        {
          action: [{ $: { 'android:name': 'android.intent.action.VIEW' } }],
          category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
        },
      ],
    };
    const application = {
      activity: [mainActivity],
    };

    removeContextIntentFilters(mainActivity);
    ensureContextAutomationReceiver(application);
    ensureContextAutomationHeadlessService(application);

    expect(mainActivity['intent-filter']).toHaveLength(1);
    expect(mainActivity['intent-filter'][0].action[0].$['android:name']).toBe('android.intent.action.VIEW');

    expect(application.receiver).toHaveLength(1);
    expect(application.receiver[0].$).toEqual({
      'android:name': 'tech.dongdongbh.mindwtr.contextautomation.ContextAutomationReceiver',
      'android:exported': 'true',
      'android:enabled': 'false',
    });
    expect(application.receiver[0]['intent-filter']).toHaveLength(2);

    expect(application.service).toHaveLength(1);
    expect(application.service[0].$).toEqual({
      'android:name': 'tech.dongdongbh.mindwtr.contextautomation.ContextAutomationHeadlessService',
      'android:exported': 'false',
    });
  });

  it('adds profileable shell access for diagnostic Android releases', () => {
    const application = {};

    setProfileable(application, true);

    expect(application.profileable).toEqual([
      {
        $: {
          'android:shell': 'true',
        },
      },
    ]);
  });

  it('takes over the backup rules from expo-secure-store', () => {
    const application = {
      $: {
        'android:fullBackupContent': '@xml/secure_store_backup_rules',
        'android:dataExtractionRules': '@xml/secure_store_data_extraction_rules',
        'android:allowBackup': 'true',
      },
    };

    ensureBackupRules(application);

    expect(application.$['android:fullBackupContent']).toBe('@xml/mindwtr_backup_rules');
    expect(application.$['android:dataExtractionRules']).toBe('@xml/mindwtr_data_extraction_rules');
    expect(application.$['android:allowBackup']).toBe('true');
  });

  it('enrolls nothing in backup or device transfer', () => {
    // expo-secure-store's rules include every sharedpref file, so any new one
    // would be silently enrolled. Ours name a path that does not exist, which
    // is how an exhaustive include list says "nothing" — an empty rule set
    // would mean "everything".
    [BACKUP_RULES_XML, DATA_EXTRACTION_RULES_XML].forEach((xml) => {
      const includes = xml.match(/<include [^>]*\/>/g) ?? [];
      expect(includes.length).toBeGreaterThan(0);
      includes.forEach((include) => {
        expect(include).toContain('path="mindwtr_backup_none"');
      });
      expect(xml).not.toContain('path="."');
    });

    expect(BACKUP_RULES_XML).toContain('<full-backup-content>');
    expect(DATA_EXTRACTION_RULES_XML).toContain('<cloud-backup>');
    expect(DATA_EXTRACTION_RULES_XML).toContain('<device-transfer>');
  });

  it('removes profileable shell access by default', () => {
    const application = {
      profileable: [
        {
          $: {
            'android:shell': 'true',
          },
        },
      ],
    };

    setProfileable(application, false);

    expect(application.profileable).toBeUndefined();
  });
});
