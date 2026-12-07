import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareGoogle, finishGoogle, GOOGLE_WEB_CLIENT_ID, type GoogleAttempt } from '../src/googleSignIn.ts';
import { alice, attempt, authenticated, base, nonce } from './googleSignInFixtures.ts';

function fetchReplies(replies: (object | Response | Error)[]) {
  const original = globalThis.fetch, calls: { url: string; init: RequestInit }[] = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    const value = replies.shift();
    assert.notEqual(value, undefined, 'unexpected outbound call');
    if (value instanceof Error) throw value;
    return value instanceof Response ? value : Response.json(value);
  };
  return { calls, restore: () => { globalThis.fetch = original; } };
}

test('native challenge token remains ephemeral; Google token yields the existing allauth session shape', async () => {
  const mock = fetchReplies([{ data: { nonce, client_id: GOOGLE_WEB_CLIENT_ID, expires_in: 180 }, meta: { session_token: 'pre-auth' } }, authenticated()]);
  try {
    const value = await prepareGoogle(base, 'login', 'app');
    assert.equal(value.session.token, 'pre-auth');
    const signed = await finishGoogle(value, 'synthetic-id-token', undefined, () => true);
    assert.deepEqual(signed, { ...alice, token: 'server-session' });
    assert.equal(mock.calls[1].init.headers!['X-Session-Token' as keyof HeadersInit], 'pre-auth');
    assert.deepEqual(JSON.parse(mock.calls[1].init.body as string), { process: 'login', id_token: 'synthetic-id-token' });
    assert.ok(mock.calls.every(call => call.url.startsWith(base + '/_allauth/app/v1/auth/google/')));
  } finally { mock.restore(); }
});

test('connect retains exact local account generation and does not require a new server session token', async () => {
  const mock = fetchReplies([{ data: { nonce, client_id: GOOGLE_WEB_CLIENT_ID, expires_in: 180 } }, authenticated()]);
  try {
    const value = await prepareGoogle(base, 'connect', 'app', alice);
    assert.equal(value.session.token, alice.token);
    assert.equal(await finishGoogle(value, 'synthetic', alice, () => true), alice);
  } finally { mock.restore(); }
});

test('browser successful identity becomes metadata only, never a server bearer', async () => {
  const mock = fetchReplies([authenticated()]);
  try {
    const value = await finishGoogle({ ...attempt, client: 'browser' }, 'synthetic', undefined, () => true);
    assert.match(value.token, /^browser-session:1:/);
    assert.notEqual(value.token, 'server-session');
  } finally { mock.restore(); }
});

test('expiry and stale generation stop before HTTP; a changed account after HTTP cannot adopt its reply', async () => {
  const mock = fetchReplies([authenticated()]);
  try {
    await assert.rejects(finishGoogle({ ...attempt, expiresAt: 0 }, 'synthetic', undefined, () => true), /expired/);
    await assert.rejects(finishGoogle(attempt, 'synthetic', undefined, () => false), /changed/);
    assert.equal(mock.calls.length, 0);
    let checks = 0;
    await assert.rejects(finishGoogle(attempt, 'synthetic', undefined, () => ++checks === 1), /changed/);
    assert.equal(mock.calls.length, 1);
  } finally { mock.restore(); }
});

for (const bad of [{ nonce: 'bad' }, { client_id: 'wrong' }, { expires_in: 0 }, { expires_in: 301 }, { expires_in: '180' }]) {
  test(`malformed Google challenge fails closed: ${Object.keys(bad)[0]}=${Object.values(bad)[0]}`, async () => {
    const mock = fetchReplies([{ data: { nonce, client_id: GOOGLE_WEB_CLIENT_ID, expires_in: 180, ...bad }, meta: { session_token: 'pre-auth' } }]);
    try { await assert.rejects(prepareGoogle(base, 'login', 'app'), /prepare/); }
    finally { mock.restore(); }
  });
}

test('Google connect conflict avoids the login-only email instruction', async () => {
  const mock = fetchReplies([Response.json({ errors: [{ code: 'google_email_conflict' }] }, { status: 409 })]);
  try {
    await assert.rejects(finishGoogle({ ...attempt, process: 'connect' }, 'signed', alice, () => true), /Couldn't connect Google\. Please try again\./);
    assert.equal(alice.token, 'session-a');
  } finally { mock.restore(); }
});

test('offline/provider HTML/conflict responses expose safe retry copy only', async () => {
  const mock = fetchReplies([
    Error('private transport detail'),
    new Response('private upstream body'),
    Response.json({ errors: [{ code: 'google_email_conflict' }] }, { status: 409 }),
  ]);
  try {
    await assert.rejects(prepareGoogle(base, 'login', 'app'), /when online/);
    await assert.rejects(prepareGoogle(base, 'login', 'app'), /temporarily unavailable/);
    await assert.rejects(prepareGoogle(base, 'login', 'app'), /email first/);
  } finally {
    mock.restore();
  }
});

test('connect rejects wrong account before challenge and wrong returned identity after proof', async () => {
  const mock = fetchReplies([authenticated(2)]);
  try {
    await assert.rejects(prepareGoogle(base, 'connect', 'app'), /account changed/);
    await assert.rejects(prepareGoogle('https://other.test', 'connect', 'app', alice), /account changed/);
    assert.equal(mock.calls.length, 0);
    await assert.rejects(finishGoogle({ ...attempt, process: 'connect' }, 'synthetic', alice, () => true), /account changed/);
  } finally { mock.restore(); }
});
