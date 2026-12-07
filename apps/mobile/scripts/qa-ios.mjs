import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const started = performance.now();
const home = homedir();
const project = fileURLToPath(new URL('../', import.meta.url));
const bundleId = 'com.omshejul.merosplit.reviewqa';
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
    run('/usr/libexec/PlistBuddy', ['-c', `Set CFBundleIdentifier ${bundleId}`, join(app, 'Info.plist')]);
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
    const commandFile = resolve(process.env.QA_IOS_AGENT_FILE ?? join(output, 'device-command.json'));
    console.log(`Installed ${bundleId}. Waiting for the Device panel command in ${commandFile}`);
    for (let i = 0; !existsSync(commandFile) && i < 240; i++) await delay(250);
    if (!existsSync(commandFile)) throw new Error('Device panel command missing');
    const [executable, ...prefix] = JSON.parse(readFileSync(commandFile, 'utf8'));
    const agent = (...args) => run(executable, [...prefix, ...args], { timeout: args[0] === 'open' ? 60000 : 15000 });
    function snapshot(interactive = false) { return agent('snapshot', ...(interactive ? ['-i'] : [])); }

    async function waitFor(label, match, interactive = false) {
      const deadline = Date.now() + 2600;
      do {
        const tree = snapshot(interactive);
        const line = tree.split('\n').find(match);
        if (line) return line;
        await delay(125);
      } while (Date.now() < deadline);
      throw new Error(`Missing native label: ${label}`);
    }

    let opened = false;
    for (const entry of selected) {
      for (const theme of ['light', 'dark']) {
        const screen = { ...entry, ...entry.ios };
        try {
          const ready = join(documents, 'qa-width.txt');
          const errorFile = join(documents, 'qa-error.txt');
          rmSync(ready, { force: true });
          rmSync(errorFile, { force: true });
          const next = join(documents, 'qa-request.next');
          writeFileSync(next, JSON.stringify({ ...screen, theme }));
          renameSync(next, join(documents, 'qa-request.json'));
          if (!opened) {
            agent('open', bundleId, '--relaunch', '--no-post-gesture-stabilization');
            opened = true;
          }
          for (let attempt = 0; attempt < 40 && !existsSync(ready) && !existsSync(errorFile); attempt++) await delay(150);
          if (existsSync(errorFile)) throw new Error(readFileSync(errorFile, 'utf8'));
          if (!existsSync(ready)) throw new Error('The QA route did not load');
          for (const step of screen.steps) {
            const text = step.press.toLowerCase();
            const line = await waitFor(step.press, line => {
              const label = line.match(/"([^"]+)"/)?.[1]?.toLowerCase();
              return /^\s*@e\d+\b/.test(line) && label && (step.prefix ? label.startsWith(text) : label === text);
            }, true);
            const ref = line.trim().split(' ')[0];
            if (Object.hasOwn(step, 'fill')) agent('fill', ref, step.fill);
            else agent('press', ref);
          }
          await waitFor(screen.ready, line => line.toLowerCase().includes(screen.ready.toLowerCase()));
          await delay(125);
          const width = Number(readFileSync(ready, 'utf8'));
          if (!width) throw new Error('Missing logical screen width');
          agent('screenshot', join(output, `${screen.id}-${width}-${theme}.png`));
          captures++;
        } catch (error) {
          failures.push({ id: screen.id, theme, error: error.message, tree: (() => { try { return snapshot(); } catch { return ''; } })() });
          console.error(screen.id, theme, error.message);
        }
        writeRun();
      }
    }
  } catch (error) {
    failures.push({ error: error.message });
    throw error;
  } finally {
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
