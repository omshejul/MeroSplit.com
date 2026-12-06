import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { prepareGoogle, finishGoogle, GOOGLE_WEB_CLIENT_ID, type GoogleAttempt } from '../src/googleSignIn.ts';
import { alice, authenticated, base, nonce } from './googleSignInFixtures.ts';

test('web handoff is same-origin and goes through the App draft/account boundary before navigation', async () => {
  const source = ts.createSourceFile(
    'button.web.tsx',
    readFileSync(new URL('../src/GoogleSignInButton.web.tsx', import.meta.url), 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  let body = '';
  function visit(node: ts.Node) {
    if (ts.isCallExpression(node) && node.expression.getText(source) === 'onAuthenticate') body = node.arguments[0].getText(source);
    ts.forEachChild(node, visit);
  }
  visit(source);
  assert.ok(body);
  const forms: any[] = [],
    submitted: any[] = [];
  const window = { location: { origin: base } };
  const document = {
    cookie: 'csrftoken=synthetic-csrf',
    body: { appendChild: (form: any) => forms.push(form) },
    createElement: (tag: string): any =>
      tag === 'input'
        ? {}
        : {
            children: [] as any[],
            appendChild(input: any) {
              this.children.push(input);
            },
            submit() {
              submitted.push({
                action: this.action,
                method: this.method,
                fields: Object.fromEntries(this.children.map((input: any) => [input.name, input.value])),
              });
            },
            remove() {
              forms.splice(forms.indexOf(this), 1);
            },
          },
  };
  const make = (baseUrl = base) =>
    new Function(
      'window',
      'document',
      'baseUrl',
      'process',
      'current',
      `${ts.transpile(`const run = ${body}`, { target: ts.ScriptTarget.ES2022 })}; return run;`,
    )(window, document, baseUrl, 'connect', alice);
  await make()(() => false);
  assert.deepEqual(submitted, []);
  await make()(() => true);
  assert.deepEqual(submitted, [
    { action: '/auth/google', method: 'POST', fields: { process: 'connect', csrfmiddlewaretoken: 'synthetic-csrf', account: '1' } },
  ]);
  assert.equal(forms.length, 0);
  await assert.rejects(
    make('https://attacker.invalid')(() => true),
    /account server/,
  );
  document.cookie = '';
  await assert.rejects(
    make()(() => true),
    /Reload MeroSplit/,
  );
  assert.equal(submitted.length, 1);
});

async function browserPage(data: object, loaded = true) {
  const html = readFileSync(new URL('../../api/ledger/templates/ledger/google_signin.html', import.meta.url), 'utf8');
  const script = html.match(/<script nonce="[^\n]+">([\s\S]*?)<\/script>/)![1];
  const calls: { path: string; init: RequestInit }[] = [],
    config: object[] = [],
    buttons: object[] = [],
    redirects: string[] = [];
  const status = { textContent: '' };
  const nodes = { 'google-data': { textContent: JSON.stringify(data), remove() {} }, status, google: { replaceChildren() {} } };
  const api = {
    initialize: (value: object) => config.push(value),
    renderButton: (_node: unknown, value: object) => buttons.push(value),
  };
  const window = {
    google: loaded ? { accounts: { id: api } } : undefined,
    location: { origin: base, replace: (value: string) => redirects.push(value) },
  };
  const document = {
    cookie: 'csrftoken=synthetic-csrf',
    getElementById: (id: keyof typeof nodes) => nodes[id],
    createElement: () => ({ remove() {} }),
    head: { appendChild: (element: { onload: () => void }) => queueMicrotask(() => element.onload()) },
  };
  const fetcher = async (path: string, init: RequestInit) => {
    calls.push({ path, init });
    return Response.json(
      path.endsWith('challenge') ? { data: { nonce, client_id: GOOGLE_WEB_CLIENT_ID, expires_in: 180 } } : authenticated(),
    );
  };
  await new Function('window', 'document', 'fetch', 'setTimeout', 'clearTimeout', `return ${script.trim()}`)(
    window,
    document,
    fetcher,
    () => 1,
    () => {},
  );
  return { calls, config, buttons, redirects, status };
}

test('actual GIS page uses fixed redirect/nonce/no automatic login without changing SQLite isolation', async () => {
  const page = await browserPage({ process: 'connect', account: '1', clientId: GOOGLE_WEB_CLIENT_ID });
  assert.deepEqual(page.config, [
    {
      client_id: GOOGLE_WEB_CLIENT_ID,
      nonce,
      ux_mode: 'redirect',
      login_uri: base + '/auth/google/callback',
      use_fedcm_for_button: false,
      auto_select: false,
      button_auto_select: false,
    },
  ]);
  assert.equal(page.calls.length, 1);
  assert.equal(page.calls[0].path, '/_allauth/browser/v1/auth/google/challenge');
  assert.equal((page.calls[0].init.headers as Record<string, string>)['X-CSRFToken'], 'synthetic-csrf');
  assert.equal((page.calls[0].init.headers as Record<string, string>)['X-MeroSplit-Account'], '1');
  assert.equal((page.calls[0].init.headers as Record<string, string>)['X-Session-Token'], undefined);
  assert.deepEqual(page.buttons, [{ theme: 'outline', size: 'large', text: 'continue_with', state: 'connect' }]);
  assert.deepEqual(page.redirects, []);
});

test('missing GIS global fails safely; a fresh return/retry page can load normally', async () => {
  const failed = await browserPage({ process: 'login', clientId: GOOGLE_WEB_CLIENT_ID }, false);
  assert.match(failed.status.textContent, /could not load/);
  assert.deepEqual(failed.config, []);
  const retry = await browserPage({ process: 'login', clientId: GOOGLE_WEB_CLIENT_ID });
  assert.equal(retry.config.length, 1);
});

test('actual redirect bridge sends credential only to same-origin allauth, then returns to fixed app path', async () => {
  const page = await browserPage({ process: 'login', credential: 'synthetic-token' });
  assert.equal(page.calls.length, 1);
  assert.equal(page.calls[0].path, '/_allauth/browser/v1/auth/google/token');
  assert.deepEqual(JSON.parse(page.calls[0].init.body as string), { process: 'login', id_token: 'synthetic-token' });
  assert.equal(page.calls[0].init.credentials, 'same-origin');
  assert.deepEqual(page.config, []);
  assert.deepEqual(page.redirects, ['/app/']);
});
