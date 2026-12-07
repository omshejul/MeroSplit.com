import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import {
  appIconFromNative,
  appIconLabel,
  appIcons,
  isAppIconChoice,
  markPaths,
  markTransform,
  nativeIconName,
  resolveAppIcon,
  themeAppIcon,
} from '../src/appIcons.ts';
import { root } from './appIconsFixtures.ts';

test('iOS plugin copies every alternate beside the primary icon, lists them once, and is safe to rerun', async () => {
  const added: string[] = [],
    dangerous: ((config: any) => Promise<any>)[] = [];
  const builds = [
    ['debug', { buildSettings: { ASSETCATALOG_COMPILER_APPICON_NAME: 'merosplit' } }],
    ['release', { buildSettings: {} }],
    ['broken', null],
  ];
  const stub = {
    withDangerousMod: (config: any, [platform, action]: [string, any]) => {
      assert.equal(platform, 'ios');
      dangerous.push(action);
      return config;
    },
    withXcodeProject: (config: any, action: (config: any) => any) => action(config),
    IOSConfig: {
      XcodeUtils: {
        addResourceFileToGroup: ({ filepath, groupName, isBuildFile }: any) => {
          assert.equal(groupName, 'MeroSplit');
          assert.equal(isBuildFile, true);
          if (!added.includes(filepath)) added.push(filepath);
        },
        getBuildConfigurationsForListId: (_project: unknown, list: string) => {
          assert.equal(list, 'list-id');
          return builds;
        },
      },
      Target: {
        findNativeTargetByName: (_project: unknown, name: string) => {
          assert.equal(name, 'MeroSplit');
          return ['target-id', { buildConfigurationList: 'list-id' }];
        },
      },
    },
  };
  const realRequire = createRequire(import.meta.url),
    module = { exports: null as any };
  vm.runInNewContext(readFileSync(new URL('plugins/with-app-icons.cjs', root), 'utf8'), {
    module,
    require: (name: string) => (name === 'expo/config-plugins' ? stub : realRequire(name)),
  });
  const ios = mkdtempSync(path.join(tmpdir(), 'merosplit-ios-'));
  try {
    const run = async () => {
      const config = module.exports({
        modRequest: { projectRoot: new URL(root).pathname, platformProjectRoot: ios, projectName: 'MeroSplit' },
        modResults: {},
      });
      for (const action of dangerous.splice(0)) await action(config);
    };
    await run();
    await run();
    const names = appIcons
      .slice(1)
      .map((icon) => nativeIconName(icon.id)!)
      .sort();
    assert.deepEqual(
      added,
      names.map((name) => `MeroSplit/${name}.icon`),
    );
    for (const name of names) {
      assert.ok(existsSync(path.join(ios, 'MeroSplit', `${name}.icon`, 'icon.json')));
      assert.ok(existsSync(path.join(ios, 'MeroSplit', `${name}.icon`, 'Assets', 'merosplit-logo.svg')));
    }
    assert.equal((builds[0][1] as any).buildSettings.ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES, `"${names.join(' ')}"`);
    assert.equal((builds[1][1] as any).buildSettings.ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES, `"${names.join(' ')}"`);
    assert.equal(
      (builds[0][1] as any).buildSettings.ASSETCATALOG_COMPILER_APPICON_NAME,
      'merosplit',
      'the primary .icon stays the app icon',
    );
  } finally {
    rmSync(ios, { recursive: true, force: true });
  }
  const appJson = JSON.parse(readFileSync(new URL('app.json', root), 'utf8'));
  assert.ok(appJson.expo.plugins.includes('./plugins/with-app-icons.cjs'));
  assert.equal(appJson.expo.ios.icon, './assets/brand/merosplit.icon');
});
