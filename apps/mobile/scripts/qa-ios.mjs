import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const started = performance.now();
const home = homedir();
const project = fileURLToPath(new URL('../', import.meta.url));
const bundleId = 'com.omshejul.merosplit.reviewqa';
const scheme = 'merosplit-qa';
const session = join(home, '.codex/skills/mini-simulators/scripts/session.py');
const [mode, ...args] = process.argv.slice(2);
const manifest = JSON.parse(readFileSync(new URL('../qa/screens.json', import.meta.url), 'utf8'));

function run(command, args, options = {}) {
  return execFileSync(command, args, { cwd: project, encoding: 'utf8', timeout: 15000, ...options });
}

if (mode === '--inside-lock') {
  await capture(args[0], args.slice(1));
} else {
  const artifactRecord = join(home, '.codex/tmp/merosplit-dialog-trim/simulator-artifact.txt');
  const baseApp = process.env.QA_IOS_BASE_APP ?? join(readFileSync(artifactRecord, 'utf8').trim(), 'MeroSplit.app');
  const output = mkdtempSync(join(home, '.codex/tmp/merosplit-ios-proof-'));
  console.log(output);
  const app = join(output, 'MeroSplit.app');
  try {
    const claims = join(home, '.agent-device/device-claims');
    if (existsSync(claims) && readdirSync(claims).length) throw new Error('A device panel already holds a simulator claim');
    run('/bin/cp', ['-cR', baseApp, app]);
    const info = join(app, 'Info.plist');
    run('/usr/libexec/PlistBuddy', ['-c', `Set CFBundleIdentifier ${bundleId}`, info]);
    run('/usr/bin/plutil', ['-replace', 'CFBundleURLTypes', '-json', JSON.stringify([{ CFBundleURLSchemes: [scheme] }]), info]);
    const expoPlist = join(app, 'Expo.plist');
    if (existsSync(expoPlist)) {
      run('/usr/libexec/PlistBuddy', ['-c', 'Set EXUpdatesEnabled false', expoPlist]);
    }
    const env = { ...process.env, CI: '1', EXPO_NO_DOTENV: '1', EXPO_NO_TELEMETRY: '1',
      EXPO_PUBLIC_API_URL: 'https://merosplit-review.invalid', EXPO_PUBLIC_SENTRY_DSN: '',
      EXPO_OVERRIDE_METRO_CONFIG: join(project, 'qa/metro-qa.cjs') };
    run(process.execPath, ['node_modules/expo/bin/cli', 'export:embed', '--entry-file', 'qa/native-entry.tsx',
      '--platform', 'ios', '--dev', 'false', '--minify', 'false', '--max-workers', '2',
      '--bundle-output', join(app, 'main.jsbundle'), '--assets-dest', app],
    { env, stdio: 'inherit', timeout: 180000 });
    if (!readFileSync(join(app, 'main.jsbundle'), 'utf8').includes('reviewFixtureSecureValues')) {
      throw new Error('Expo omitted the QA Metro resolver');
    }
    run('/usr/bin/codesign', ['--force', '--sign', '-', '--timestamp=none', app], { stdio: 'inherit' });
    run('/usr/bin/codesign', ['--verify', '--strict', '--deep', app], { stdio: 'inherit' });
    if (mode !== '--stage') {
      const result = spawnSync('python3', [session, 'ios', 'MeroSplit native review proof', '--',
        process.execPath, fileURLToPath(import.meta.url), '--inside-lock', output, ...[mode, ...args].filter(Boolean)],
      { stdio: 'inherit' });
      if (result.error) throw result.error;
      process.exitCode = result.status ?? 1;
    }
  } finally {
    if (mode !== '--stage') rmSync(app, { recursive: true, force: true });
    writeFileSync(join(output, 'runtime.json'), JSON.stringify({
      revision: run('git', ['rev-parse', 'HEAD']).trim(), seconds: (performance.now() - started) / 1000, baseApp,
    }, null, 2));
  }
}

async function capture(output, ids) {
  const device = process.env.MINI_IOS_UDID;
  if (!device) throw new Error('Start capture through the shared simulator session helper');
  const target = (command, ...args) => run('xcrun', ['simctl', command, device, ...args], { timeout: command === 'install' ? 90000 : 45000 });
  const claims = join(home, '.agent-device/device-claims');
  if (existsSync(claims) && readdirSync(claims).length) throw new Error('A device panel already holds a simulator claim');
  const selected = manifest.filter(screen => (!screen.platforms || screen.platforms.includes('ios'))
    && (!ids.length || ids.includes(screen.id)));
  if (!selected.length || ids.some(id => !selected.some(screen => screen.id === id))) throw new Error('Unknown iOS screen ID');
  const failures = [];
  let captures = 0;
  let installed = false;
  let originalAppearance;
  const writeRun = () => writeFileSync(join(output, 'run.json'), JSON.stringify({ captures, failures }, null, 2));
  try {
    const existing = spawnSync('xcrun', ['simctl', 'get_app_container', device, bundleId, 'app'], { timeout: 10000 });
    if (existing.status === 0 && process.env.QA_IOS_REPLACE_OWN_INSTALL !== '1') {
      throw new Error('The QA bundle is already installed. Preserving it.');
    }
    installed = true;
    target('install', join(output, 'MeroSplit.app'));
    const data = target('get_app_container', bundleId, 'data').trim();
    const documents = join(data, 'Documents');
    mkdirSync(documents, { recursive: true });
    const ready = join(documents, 'qa-ready.json');
    const errorFile = join(documents, 'qa-error.txt');
    originalAppearance = target('ui', 'appearance').trim();
    if (!['light', 'dark', 'unknown'].includes(originalAppearance)) throw new Error(`Unexpected appearance: ${originalAppearance}`);

    for (const theme of ['light', 'dark']) {
      target('ui', 'appearance', theme);
      for (const entry of selected) {
        try {
          rmSync(ready, { force: true });
          rmSync(errorFile, { force: true });
          target('openurl', `${scheme}://screen/${entry.id}`);
          const deadline = Date.now() + 8000;
          let width;
          while (Date.now() < deadline) {
            if (existsSync(errorFile)) throw new Error(readFileSync(errorFile, 'utf8'));
            if (existsSync(ready)) {
              const signal = JSON.parse(readFileSync(ready, 'utf8'));
              if (signal.id === entry.id && Number.isInteger(signal.width) && signal.width > 0) {
                width = signal.width;
                break;
              }
            }
            await delay(75);
          }
          if (!width) throw new Error('The QA screen did not become ready');
          await delay(1200);
          target('io', 'screenshot', join(output, `${entry.id}-${width}-${theme}.png`));
          captures++;
        } catch (error) {
          failures.push({ id: entry.id, theme, error: error.message });
          console.error(entry.id, theme, error.message);
        }
        writeRun();
      }
    }
  } catch (error) {
    failures.push({ error: error.message });
    throw error;
  } finally {
    if (originalAppearance) {
      try { target('ui', 'appearance', originalAppearance); }
      catch (error) { failures.push({ error: error.message }); }
    }
    try {
      if (installed && spawnSync('xcrun', ['simctl', 'get_app_container', device, bundleId, 'app'], { timeout: 10000 }).status === 0) {
        target('uninstall', bundleId);
      }
    } catch (error) {
      failures.push({ error: error.message });
    } finally {
      writeRun();
    }
  }
  if (failures.length) process.exitCode = 1;
}
