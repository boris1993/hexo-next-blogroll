'use strict';

import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { after, afterEach, before, beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { transformWithOxc } from 'vite';
import { detectLanguage, languages, messages } from '../../admin/src/locale.js';

const dom = new JSDOM('<div id="test"></div>', { url: 'https://owner.test/admin' });
const { window } = dom;
const { document } = window;
const select = selector => document.querySelector(selector);
const settings = '/api/admin/v1/settings';
let createRoot;
let Portal;
let root;
let hooks;
let navigated;
const calls = [];

before(async () => {
  // Use the same JSX transformer as the production build, retaining individual modules for coverage.
  const directory = new URL('../../admin/src/', import.meta.url);
  const sources = new Map();
  for (const name of await readdir(directory)) {
    if (!name.endsWith('.jsx')) continue;
    const url = new URL(name, directory);
    const result = await transformWithOxc(await readFile(url, 'utf8'), fileURLToPath(url));
    sources.set(url.href, result.code);
  }
  hooks = registerHooks({ load(url, context, next) {
    return sources.has(url) ? { format: 'module', source: sources.get(url), shortCircuit: true } : next(url, context);
  } });

  const location = {
    get pathname() { return window.location.pathname; },
    get hash() { return window.location.hash; },
    assign(url) { navigated = url; },
    replace(url) { navigated = url; },
  };
  // jsdom implements the DOM used by React but delegates page navigation to the test.
  globalThis.window = new Proxy(window, { get(target, key) { return key === 'location' ? location : target[key]; } });
  Object.assign(globalThis, { document, localStorage: window.localStorage, FormData: window.FormData, IS_REACT_ACT_ENVIRONMENT: true });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: window.navigator });
  window.HTMLElement.prototype.scrollIntoView = () => {};
  ({ createRoot } = await import('react-dom/client'));
  ({ Portal } = await import('../../admin/src/portal.jsx'));
});

beforeEach(() => {
  window.localStorage.clear();
  Object.defineProperty(navigator, 'languages', { configurable: true, value: ['en-US'] });
  root = createRoot(select('#test'));
  navigated = null;
  calls.length = 0;
});

afterEach(async () => { await act(() => root.unmount()); });
after(() => { hooks.deregister(); window.close(); });

function mockApi(t, handle) {
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    const body = options.body && JSON.parse(options.body);
    assert.equal(options.credentials, 'same-origin');
    if (body) assert.equal(options.headers['Content-Type'], 'application/json');
    calls.push({ path, method: options.method, body });
    const [status, response] = handle(path, options.method, body);
    return status === 204 ? new Response(null, { status }) : Response.json(response, { status });
  });
}

const reject = code => [400, { error: { code } }];

async function open(path) {
  window.history.replaceState(null, '', path);
  await act(() => root.render(React.createElement(Portal)));
}

async function change(id, value) {
  const field = select('#' + id);
  field.value = value;
  await act(() => field.dispatchEvent(new window.Event('change', { bubbles: true })));
}

async function submit(selector, values) {
  const form = select(selector);
  for (const [name, value] of Object.entries(values)) form.elements.namedItem(name).value = value;
  assert.equal(form.reportValidity(), true);
  await act(() => form.requestSubmit());
}

async function click(selector) {
  await act(() => select(selector).click());
}

test('language negotiation follows browser preference order and explicit script', () => {
  for (const [tags, expected] of [
    [['ja', 'zh-Hant-CN'], 'zh-hant'], [['zh-Hans-HK'], 'zh-hans'], [['zh-MO'], 'zh-hant'],
    [['zh-SG'], 'zh-hans'], [['ja', 'en-CA', 'zh'], 'en'], [['fr'], 'en'], [[], 'en'],
  ]) assert.equal(detectLanguage(tags), expected);
  for (const language of Object.keys(languages)) {
    assert.ok(Object.values(messages(language)).every(Boolean));
  }
});

test('registration uses localized native fields and preserves preferences on login and overview', async t => {
  Object.defineProperty(navigator, 'languages', { configurable: true, value: ['fr', 'zh-TW'] });
  mockApi(t, () => [201, { username: 'Owner' }]);
  await open('/admin/register');
  assert.equal(select('html').dataset.theme, 'light');
  assert.equal(select('#language').value, 'zh-hant');
  assert.equal(select('h1').textContent, '建立管理員帳號');
  assert.equal(select('#register-form').method, 'post');
  assert.equal(select('#password').autocomplete, 'new-password');
  await change('theme', 'dark');
  await change('language', 'zh-hans');
  await submit('#register-form', { username: 'Owner', password: '  password with spaces  ' });
  assert.deepEqual(calls.at(-1).body, { username: 'Owner', password: '  password with spaces  ' });
  assert.equal(navigated, '/admin/login');
  for (const [path, heading] of [['/admin/login', '登录'], ['/admin', '概览']]) {
    await act(() => root.unmount());
    root = createRoot(select('#test'));
    await open(path);
    assert.equal(select('html').dataset.theme, 'dark');
    assert.equal(select('#language').value, 'zh-hans');
    assert.equal(select('h1').textContent, heading);
  }
});

test('login resubmits the autofilled password with exactly one factor and opens the replacement code', async t => {
  mockApi(t, (path, method, body) => {
    if (body.recoveryCode) return [200, { recoveryCodeRotated: true }];
    return reject(body.totpCode ? 'INVALID_CREDENTIALS' : 'SECOND_FACTOR_REQUIRED');
  });
  await open('/admin/login');
  assert.equal(select('#username').autocomplete, 'username');
  assert.equal(select('#password').autocomplete, 'current-password');
  assert.equal(select('#username').labels[0].htmlFor, 'username');
  const credentials = { username: 'owner', password: ' password with spaces ' };
  await submit('#login-form', credentials);
  await submit('#login-form', { totpCode: '012345' });
  assert.equal(select('[role=alert]').textContent, messages('en').INVALID_CREDENTIALS);
  await click('.second-factor button');
  await submit('#login-form', { recoveryCode: 'Backup' });
  assert.deepEqual(calls.at(-1).body, { ...credentials, method: 'password', recoveryCode: 'Backup' });
  assert.equal(navigated, '/admin/settings#replacement-code');
});

test('a network failure can be retried and a recovery login shows the newly issued code', async t => {
  let attempts = 0;
  mockApi(t, path => {
    if (path === settings) {
      if (!attempts++) throw new Error('offline');
      return [200, { username: 'owner', totpEnabled: true }];
    }
    if (path.endsWith('/passkeys')) return [200, []];
    return [200, { recoveryCode: 'replacement' }];
  });
  await open('/admin/settings#replacement-code');
  assert.equal(select('[role=alert]').textContent, messages('en').requestError);
  await click('main button');
  assert.equal(select('#recovery-code').textContent, 'replacement');
  assert.equal(select('.recovery p').textContent, messages('en').rotated);
});

test('settings update the password, enroll an authenticator, replace the code and require a fresh code for removal', async t => {
  mockApi(t, (path, method, body) => {
    if (path === settings) return [200, { username: 'owner', totpEnabled: false }];
    if (path.endsWith('/passkeys')) return [200, []];
    if (path.endsWith('/setup')) return [200, { flowId: 'flow', otpauthUri: 'otpauth://totp/Owner?secret=ABC' }];
    if (path.endsWith('/confirm')) return [200, { recoveryCode: 'first' }];
    if (path.endsWith('/recovery-code')) return [200, { recoveryCode: 'second' }];
    if (path.endsWith('/disable') && body.totpCode === '000000') return reject('INVALID_TOTP');
    return [204];
  });
  await open('/admin/settings');
  const passwords = { currentPassword: 'old password value', newPassword: 'new password value' };
  await submit('#password-form', passwords);
  assert.deepEqual(calls.at(-1), { path: settings + '/password', method: 'PATCH', body: passwords });
  assert.equal(select('#newPassword').value, '');
  assert.equal(select('.success').textContent, messages('en').passwordChanged);
  await click('#setup-totp');
  assert.equal(select('#totp-secret').textContent, 'ABC');
  await submit('#confirm-totp', { totpCode: '000001' });
  assert.deepEqual(calls.at(-1).body, { flowId: 'flow', totpCode: '000001' });
  assert.equal(select('#recovery-code').textContent, 'first');
  await click('#recovery-action');
  assert.equal(select('#recovery-code').textContent, 'second');
  await click('#begin-disable-totp');
  assert.equal(select('#disable-totp').checkValidity(), false);
  await submit('#disable-totp', { totpCode: '000000' });
  assert.equal(select('#recovery-code').textContent, 'second');
  assert.equal(select('[role=alert]').textContent, messages('en').INVALID_TOTP);
  await submit('#disable-totp', { totpCode: '012345' });
  assert.equal(select('#recovery-code'), null);
  assert.ok(select('#setup-totp'));
});

test('passkey creation and assertion send their serialized browser credentials, and removal updates the list', async t => {
  const bytes = Uint8Array.of(1).buffer;
  const credential = {
    id: 'AQ', rawId: bytes, type: 'public-key', getClientExtensionResults: () => ({}),
    response: { clientDataJSON: bytes, authenticatorData: bytes, signature: bytes, attestationObject: bytes },
  };
  globalThis.PublicKeyCredential = class {};
  t.after(() => { delete globalThis.PublicKeyCredential; });
  Object.defineProperty(navigator, 'credentials', { configurable: true, value: {
    create: async options => { assert.equal(options.publicKey.user.id.byteLength, 1); return credential; },
    get: async options => { assert.equal(options.publicKey.challenge.byteLength, 1); return credential; },
  } });
  mockApi(t, (path, method) => {
    if (path === settings) return [200, { username: 'owner', totpEnabled: false }];
    if (path.endsWith('/options')) return [200, { flowId: 'key-flow', publicKey: { challenge: 'AQ', user: { id: 'AQ' } } }];
    if (path.endsWith('/passkeys')) return method === 'GET' ? [200, []] : [201, { id: 1, name: 'Laptop' }];
    if (path.endsWith('/login')) return [200, { username: 'owner' }];
    return [204];
  });
  await open('/admin/settings');
  await submit('#passkey-form', { name: 'Laptop' });
  assert.equal(calls.at(-1).body.credential.response.attestationObject, 'AQ');
  assert.equal(calls.at(-1).body.name, 'Laptop');
  await click('[aria-label="Remove Laptop"]');
  assert.equal(calls.at(-1).method, 'DELETE');
  assert.equal(select('.passkeys'), null);
  await click('#logout');
  assert.equal(navigated, '/admin/login');
  await open('/admin/login');
  await click('#passkey-login');
  assert.equal(calls.at(-1).body.method, 'passkey');
  assert.equal(calls.at(-1).body.credential.response.signature, 'AQ');
  assert.equal(navigated, '/admin');
});

test('a revoked session returns to login and an unavailable passkey leaves password sign-in usable', async t => {
  mockApi(t, path => path.includes('/admin/')
    ? [401, { error: { code: 'UNAUTHENTICATED' } }]
    : [200, { flowId: 'flow', publicKey: { challenge: 'AQ' } }]);
  await open('/admin/settings');
  assert.equal(navigated, '/admin/login');
  await open('/admin/login');
  await click('#passkey-login');
  assert.equal(select('[role=alert]').textContent, messages('en').passkeyError);
  assert.equal(select('#login-form button[type=submit]').disabled, false);
});

test('existing TOTP enrollment reveals its recovery code only when requested', async t => {
  mockApi(t, path => {
    if (path === settings) return [200, { username: 'owner', totpEnabled: true }];
    if (path.endsWith('/passkeys')) return [200, []];
    return [200, { recoveryCode: 'current-code' }];
  });
  await open('/admin/settings');
  assert.equal(select('#recovery-code'), null);
  await click('#recovery-action');
  assert.equal(calls.at(-1).method, 'GET');
  assert.equal(select('#recovery-code').textContent, 'current-code');
  await click('#begin-disable-totp');
  await click('#disable-totp button[type=button]');
  assert.equal(select('#disable-totp'), null);
  assert.equal(select('#recovery-code').textContent, 'current-code');
});

test('passkey configuration errors explain the hostname requirement in each selected language', async t => {
  mockApi(t, () => [503, { error: { code: 'PASSKEY_UNAVAILABLE' } }]);
  await open('/admin/login');
  await click('#passkey-login');
  for (const language of Object.keys(languages)) {
    await change('language', language);
    const message = select('[role=alert]').textContent;
    assert.match(message, /localhost/);
    assert.equal(message, messages(language).PASSKEY_UNAVAILABLE);
  }
});
