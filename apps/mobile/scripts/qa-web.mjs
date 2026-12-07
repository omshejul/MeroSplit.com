import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { createFixtureApi } from '../qa/fixture-api.ts';
import { measureScreen } from '../qa/measure-web.mjs';
import { activateControl, openChrome } from './qa-chrome.mjs';

const started = performance.now();
const project = fileURLToPath(new URL('../', import.meta.url));
const screens = JSON.parse(await readFile(new URL('../qa/screens.json', import.meta.url), 'utf8'));
const selected = process.argv.slice(2);
const cases = screens.filter(screen =>
  (selected.length ? selected.includes(screen.id) : !screen.focusedOnly) && (!screen.platforms || screen.platforms.includes('web')));
if (!cases.length || selected.some(id => !cases.some(screen => screen.id === id))) throw new Error('Unknown screen ID');
const output = await mkdtemp(join(homedir(), '.codex/tmp/merosplit-web-proof-'));
const distribution = join(output, 'build');
const env = { ...process.env, CI: '1', EXPO_NO_DOTENV: '1', EXPO_NO_TELEMETRY: '1', EXPO_WEB_BUILD: '1',
  EXPO_OVERRIDE_METRO_CONFIG: join(project, 'qa/metro-qa.cjs') };
delete env.EXPO_PUBLIC_API_URL;
delete env.EXPO_PUBLIC_SENTRY_DSN;
console.log(output);
execFileSync(process.execPath, ['node_modules/expo/bin/cli', 'export', '--platform', 'web', '--max-workers', '2',
  '--no-minify', '--output-dir', distribution], { cwd: project, env, stdio: 'inherit', timeout: 180000 });
const sqlite = join(project, 'node_modules/expo-sqlite/web/wa-sqlite/wa-sqlite.wasm');

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.json': 'application/json' };
let fixture = createFixtureApi('default');
const server = createServer(async (request, response) => {
  response.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  response.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
  response.setHeader('Content-Security-Policy', "default-src 'self'; connect-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:");
  try {
    const url = new URL(request.url, 'http://127.0.0.1');
    if (url.pathname.startsWith('/api/v1/')) {
      let content = '';
      for await (const chunk of request) content += chunk;
      const [payload, status = 200] = fixture(url, request.method, content ? JSON.parse(content) : undefined);
      response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(payload));
      return;
    }
    const asset = resolve(distribution, '.' + decodeURIComponent(url.pathname).replace(/^\/app(?=\/|$)/, ''));
    if (asset !== distribution && !asset.startsWith(resolve(distribution) + sep)) { response.writeHead(404).end(); return; }
    const path = url.pathname === '/app/sqlite.wasm' ? sqlite
      : extname(asset) ? asset : join(distribution, 'index.html');
    const body = await readFile(path);
    response.writeHead(200, { 'Content-Type': types[extname(path)] ?? 'application/octet-stream' }).end(body);
  } catch {
    if (!response.headersSent) response.writeHead(404);
    response.end();
  }
});

const measurements = {};
const failures = [];
let browser;
try {
  await new Promise((ok, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', ok); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  browser = await openChrome(join(output, 'chrome'));
  const { send, evaluate, until } = browser;
  await send('Page.enable');
  await send('Network.enable');
  await send('Network.setBlockedURLs', { urls: ['https://*', 'upi://*', 'mailto:*'] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    if (location.hostname === '127.0.0.1') {
      let nextFixtureId = 0;
      // QR codes encode the payment attempt ID. Keep fixture identities stable between proof runs.
      globalThis.crypto.randomUUID = () => '00000000-0000-4000-9000-' + String(++nextFixtureId).padStart(12, '0');
      const request = globalThis.fetch;
      globalThis.fetch = (input, init) => {
        const url = new URL(input instanceof Request ? input.url : input, location.href);
        if (url.origin !== location.origin) return Promise.reject(new Error('External request blocked by the QA fixture'));
        return request(input, init);
      };
    }
  ` });
  async function capture(screen, key, width, theme) {
    fixture = createFixtureApi(screen.state);
    await send('Page.navigate', { url: 'about:blank' });
    await send('Storage.clearDataForOrigin', { origin, storageTypes: 'all' });
    const route = new URL(screen.route, origin);
    if (screen.state === 'needs-review') route.searchParams.set('review_fixture', 'conflict');
    await send('Page.navigate', { url: route.href });
    for (const step of screen.steps) {
      await until(`(${activateControl})(${JSON.stringify(step.press)}, ${!!step.prefix}, ${Object.hasOwn(step, 'fill')})`,
        `control "${step.press}"`);
      if (Object.hasOwn(step, 'fill')) await send('Input.insertText', { text: step.fill });
    }
    const label = JSON.stringify(screen.ready);
    await until(`document.body?.innerText.includes(${label})
      || [...document.querySelectorAll('input,[aria-label]')].some(el => el.checkVisibility()
        && [el.placeholder, el.getAttribute('aria-label')].includes(${label}))`, `evidence "${screen.ready}"`);
    await evaluate('document.fonts.ready.then(() => true)');
    await delay(100);
    const viewport = await evaluate('({ width: innerWidth, height: innerHeight, dark: matchMedia("(prefers-color-scheme: dark)").matches })');
    if (viewport.width !== width || viewport.dark !== (theme === 'dark')) throw new Error(`Unexpected viewport ${JSON.stringify(viewport)}`);
    const metrics = await evaluate(`(${measureScreen})()`);
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    await writeFile(join(output, key + '.png'), Buffer.from(shot.data, 'base64'));
    measurements[key] = metrics;
  }
  for (const width of [390, 360]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: true });
    for (const theme of ['light', 'dark']) {
      await send('Emulation.setEmulatedMedia', { features: [
        { name: 'prefers-color-scheme', value: theme }, { name: 'prefers-reduced-motion', value: 'reduce' },
      ] });
      for (const screen of cases) {
        const key = `${screen.id}-${width}-${theme}`;
        try {
          await capture(screen, key, width, theme).catch(() => capture(screen, key, width, theme));
        } catch (error) {
          const visibleText = await evaluate('document.body?.innerText.slice(0, 400)').catch(() => '');
          failures.push({ key, error: error.message, visibleText });
          console.error(key, error.message);
        }
      }
    }
  }
} finally {
  await browser?.close();
  server.closeAllConnections();
  await new Promise(ok => server.close(ok));
  await writeFile(join(output, 'measurements.json'), JSON.stringify(measurements, null, 2));
  await writeFile(join(output, 'run.json'), JSON.stringify({
    revision: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: project, encoding: 'utf8' }).trim(),
    seconds: Math.round((performance.now() - started) / 100) / 10, captures: Object.keys(measurements).length, failures,
  }, null, 2));
  await rm(distribution, { recursive: true, force: true });
  await rm(join(output, 'chrome'), { recursive: true, force: true });
}
if (failures.length) process.exitCode = 1;
