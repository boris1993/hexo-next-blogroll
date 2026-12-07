'use strict';

import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { after, afterEach, before, beforeEach, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { transformWithOxc } from 'vite';
import { createAdminI18n, detectLanguage, languages } from '../../admin/src/i18n/locale.js';
import en from '../../admin/src/i18n/locales/en.json' with { type: 'json' };
import zhHans from '../../admin/src/i18n/locales/zh-hans.json' with { type: 'json' };
import zhHant from '../../admin/src/i18n/locales/zh-hant.json' with { type: 'json' };

const catalogs = { en, 'zh-hans': zhHans, 'zh-hant': zhHant };
const messages = language => catalogs[language];
const dom = new JSDOM('<div id="test"></div>', { url: 'https://owner.test/admin', pretendToBeVisual: true });
const { window } = dom;
const { document } = window;
const select = selector => document.querySelector(selector);
const settings = '/api/admin/v1/settings';
const session = '/api/admin/v1/session';
const totp = '/api/admin/v1/totp';
const passkeys = '/api/admin/v1/passkeys';
const webhooks = '/api/admin/v1/webhooks';
const webhookStatus = webhooks + '/status';
const siteImport = '/api/admin/v1/sites/import';
const settingsResponses = {
  [session]: [200, { username: 'owner' }],
  [totp]: [200, { totpEnabled: false }],
  [passkeys]: [200, []],
  [webhooks]: [200, []],
  [webhookStatus]: [200, { webhooksEnabled: false }],
};
let createRoot;
let Portal;
let root;
let hooks;
let navigated;
const calls = [];

before(async () => {
  // Use the same JSX transformer as the production build, retaining individual modules for coverage.
  const directory = fileURLToPath(new URL('../../admin/src/', import.meta.url));
  const sources = new Map();
  for (const name of await readdir(directory, { recursive: true })) {
    if (!name.endsWith('.jsx')) continue;
    const path = join(directory, name);
    const url = pathToFileURL(path);
    const result = await transformWithOxc(await readFile(path, 'utf8'), path);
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
  globalThis.window = new Proxy(window, { get(target, key, proxy) {
    if (key === 'window') return proxy;
    if (key === 'location') return location;
    if (['addEventListener', 'removeEventListener', 'dispatchEvent'].includes(key)) return target[key].bind(target);
    return target[key];
  } });
  Object.assign(globalThis, { document, localStorage: window.localStorage, FormData: window.FormData, IS_REACT_ACT_ENVIRONMENT: true });
  globalThis.requestAnimationFrame = window.requestAnimationFrame.bind(window);
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: window.navigator });
  for (const key of ['Element', 'HTMLElement', 'MutationObserver', 'SVGElement', 'getComputedStyle']) globalThis[key] = window[key];
  window.matchMedia = () => Object.assign(new window.EventTarget(), { matches: false });
  window.scrollTo = () => {};
  window.HTMLElement.prototype.scrollIntoView = () => {};
  ({ createRoot } = await import('react-dom/client'));
  ({ Portal } = await import('../../admin/src/components/layout/portal.jsx'));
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
    const result = await handle(path, options.method, body);
    if (result instanceof Response) return result;
    const [status, response] = result;
    return status === 204 ? new Response(null, { status }) : Response.json(response, { status });
  });
}

const reject = code => [400, { error: { code } }];

async function open(path) {
  window.history.replaceState(null, '', path);
  await act(() => root.render(React.createElement(Portal)));
}

async function change(id, value) {
  await click('#' + id);
  await click('#' + id + '-opt-' + value);
}

async function submit(selector, values) {
  const form = select(selector);
  for (const [name, value] of Object.entries(values)) form.elements.namedItem(name).value = value;
  assert.equal(form.reportValidity(), true);
  await act(() => form.requestSubmit());
}

async function click(selector) {
  await act(async () => { select(selector).click(); });
}

const themeSwitch = '.preferences [role=switch]';
const languageOption = key => `[role=menuitem][data-event-key="${key}"]`;

async function chooseLanguage(key) {
  await click('#language');
  await click(languageOption(key));
  assert.notEqual(select('#language').getAttribute('aria-expanded'), 'true');
}

async function assertPreferences(language, dark) {
  const toggle = select(themeSwitch);
  assert.equal(toggle.checked, dark);
  assert.equal(toggle.getAttribute('aria-checked'), String(dark));
  assert.equal(document.getElementById(toggle.getAttribute('aria-labelledby')).textContent, messages(language).darkMode);
  const icon = dark ? '[data-prefix=fas][data-icon=moon]' : '[data-prefix=far][data-icon=sun]';
  assert.ok(select('.preferences ' + icon));
  assert.equal(select('#language').getAttribute('aria-label'), messages(language).language);
  assert.equal(select('#language').getAttribute('data-appearance'), 'subtle');
  assert.ok(select('#language [data-prefix=fas][data-icon=language]'));
  assert.equal(select('#language').textContent, '');
  await click('#language');
  for (const [key, name] of Object.entries(languages)) {
    const option = select(languageOption(key));
    assert.equal(option.textContent, name);
    assert.equal(option.getAttribute('aria-current'), key === language ? 'true' : null);
    const check = option.querySelector('[data-prefix=fas][data-icon=check]');
    assert.equal(window.getComputedStyle(check).visibility, key === language ? 'visible' : 'hidden');
  }
  await click('#language');
}

async function keydown(element, key) {
  await act(() => element.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })));
}

test('language menu supports keyboard navigation, selection and Escape with focus restored', async () => {
  await open('/admin/login');
  const button = select('#language');
  button.focus();
  await keydown(button, 'ArrowDown');
  assert.equal(button.getAttribute('aria-expanded'), 'true');
  const menu = select('.preferences [role=menu]');
  await new Promise(resolve => requestAnimationFrame(resolve));
  assert.equal(document.activeElement, menu);
  await keydown(menu, 'ArrowDown');
  assert.equal(menu.getAttribute('aria-activedescendant'), select(languageOption('zh-hans')).id);
  await keydown(menu, 'Enter');
  assert.equal(select('html').lang, 'zh-hans');
  assert.notEqual(button.getAttribute('aria-expanded'), 'true');
  assert.equal(document.activeElement, button);
  await keydown(button, 'Enter');
  assert.equal(button.getAttribute('aria-expanded'), 'true');
  await keydown(select('.preferences [role=menu]'), 'Escape');
  assert.notEqual(button.getAttribute('aria-expanded'), 'true');
  assert.equal(document.activeElement, button);
});

test('language negotiation follows browser preference order and explicit script', () => {
  for (const [tags, expected] of [
    [['ja', 'zh-Hant-CN'], 'zh-hant'], [['zh-Hans-HK'], 'zh-hans'], [['zh-MO'], 'zh-hant'],
    [['zh-SG'], 'zh-hans'], [['ja', 'en-CA', 'zh'], 'en'], [['fr'], 'en'], [[], 'en'],
  ]) assert.equal(detectLanguage(tags), expected);
  for (const language of Object.keys(languages)) {
    assert.ok(Object.values(messages(language)).every(Boolean));
  }
});

test('translations format moderation counts and insert user-provided names literally', async () => {
  const i18n = createAdminI18n();
  for (const [language, expected] of [
    ['en', ['No links needed approval.', 'Approved 1 link.', 'Approved 2 links.']],
    ['zh-hans', ['没有需要批准的链接。', '已批准 1 条链接', '已批准 2 条链接']],
    ['zh-hant', ['沒有需要核准的連結。', '已核准 1 筆連結', '已核准 2 筆連結']],
  ]) {
    await i18n.changeLanguage(language);
    assert.deepEqual([0, 1, 2].map(count => i18n.t('approveResult', { count })), expected);
    assert.ok(i18n.t('selectSite', { name: 'A & B {{count}}' }).includes('A & B {{count}}'));
  }
});

test('registration uses localized native fields and preserves preferences on login and link management', async t => {
  Object.defineProperty(navigator, 'languages', { configurable: true, value: ['fr', 'zh-TW'] });
  mockApi(t, path => path.startsWith('/api/admin/v1/sites?')
    ? [200, { items: [], total: 0 }]
    : [201, { username: 'Owner' }]);
  await open('/admin/register');
  assert.equal(select('#logout'), null);
  assert.equal(select('html').dataset.theme, 'light');
  await assertPreferences('zh-hant', false);
  assert.equal(select('h1').textContent, '建立管理員帳號');
  assert.equal(select('#register-form').method, 'post');
  assert.equal(select('#password').autocomplete, 'new-password');
  await click(themeSwitch);
  await chooseLanguage('zh-hans');
  await submit('#register-form', { username: 'Owner', password: '  password with spaces  ' });
  assert.deepEqual(calls.at(-1).body, { username: 'Owner', password: '  password with spaces  ' });
  assert.equal(navigated, '/admin/login');
  for (const [path, heading] of [['/admin/login', '登录'], ['/admin', '友情链接管理']]) {
    await act(() => root.unmount());
    root = createRoot(select('#test'));
    await open(path);
    assert.equal(Boolean(select('.topbar #logout')), path === '/admin');
    assert.equal(select('html').dataset.theme, 'dark');
    await assertPreferences('zh-hans', true);
    assert.equal(select('h1').textContent, heading);
  }
  await click(themeSwitch);
  assert.equal(select('html').dataset.theme, 'light');
  await assertPreferences('zh-hans', false);
});

test('navigation, headings and browser titles match in all three languages', async t => {
  mockDeployment(t);
  await open('/admin');
  for (const [language, sites, settingsTitle] of [
    ['en', 'Manage links', 'Settings'], ['zh-hans', '友情链接管理', '设置'], ['zh-hant', '友情連結管理', '設定'],
  ]) {
    await chooseLanguage(language);
    for (const [href, expected] of [['/admin/settings', settingsTitle], ['/admin', sites]]) {
      await click('nav a[href="' + href + '"]');
      const current = select('nav a[data-active="true"]');
      assert.equal(current.closest('nav').getAttribute('data-appearance'), 'subtle');
      assert.equal(current.getAttribute('aria-current'), 'page');
      assert.equal(current.getAttribute('href'), href);
      assert.equal(current.textContent, expected);
      assert.equal(document.querySelectorAll('nav a[aria-current]').length, 1);
      const logout = select('.topbar .preferences > #logout');
      assert.equal(logout.getAttribute('data-appearance'), 'subtle');
      assert.equal(logout.textContent, messages(language).logout);
      assert.equal(select('main #logout'), null);
      await assertPreferences(language, false);
      assert.equal(select('h1').textContent, expected);
      assert.ok(select('h1').classList.contains('rs-visually-hidden'));
      assert.equal(document.title, expected + ' · Blogroll');
    }
  }
});

test('registration and password changes validate Unicode code points and preserve autofilled spaces', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  mockApi(t, (path, method) => {
    if (method === 'GET') return settingsResponses[path];
    return [204];
  });
  for (const [route, form, name] of [
    ['/admin/register', '#register-form', 'password'], ['/admin/settings', '#password-form', 'newPassword'],
  ]) {
    await open(route);
    const field = select('#' + name);
    assert.equal(field.autocomplete, 'new-password');
    for (const [password, valid] of [
      ['🌵'.repeat(5), false], ['🌵'.repeat(6), true], ['🌵'.repeat(128), true], ['🌵'.repeat(129), false],
    ]) {
      field.value = password;
      assert.equal(field.checkValidity(), valid);
    }
    const extra = name === 'password' ? { username: 'owner' } : { currentPassword: 'old password' };
    await submit(form, { ...extra, [name]: ' 🌵🌵🌵🌵 ' });
    assert.equal(calls.at(-1).body[name], ' 🌵🌵🌵🌵 ');
  }
});

test('settings reveal, copy, hide and reset the build secret only on request', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const path = settings + '/build-secret';
  const resetResponse = Promise.withResolvers();
  let resetAttempts = 0;
  let current = 'old-secret';
  let copied;
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true, value: { writeText: async value => { copied = value; } },
  });
  t.after(() => { delete navigator.clipboard; });
  mockApi(t, (url, method, body) => {
    if (url === path + '/reset') {
      assert.equal(method, 'POST');
      assert.deepEqual(body, {});
      if (!resetAttempts++) return resetResponse.promise;
      current = 'replacement-secret';
    }
    if (url.startsWith(path)) return [200, { secret: current }];
    return settingsResponses[url];
  });
  await open('/admin/settings');
  const field = select('#build-secret');
  assert.equal(field.type, 'password');
  assert.equal(field.value, '');
  assert.equal(field.placeholder, '••••••••');
  assert.equal(field.readOnly, true);
  assert.deepEqual([...field.parentElement.children].map(child => child.id),
    ['build-secret', 'copy-secret', 'show-secret', 'reset-secret']);
  assert.ok(!calls.some(call => call.path === path));
  assert.equal(select('#copy-secret').disabled, false);
  await click('#copy-secret');
  assert.equal(calls.at(-1).path, path);
  assert.equal(copied, current);
  assert.equal(field.type, 'password');
  assert.equal(field.value, '');
  assert.equal(select('#build-secret-settings [role=status]'), null);
  assert.equal(select('#settings-toasts .rs-toast-container-bottom-end .rs-message[role=status]').textContent, messages('en').copied);
  await click('#show-secret');
  assert.equal(field.type, 'text');
  assert.equal(field.value, current);
  await click('#copy-secret');
  assert.equal(copied, current);
  await click('#show-secret');
  assert.equal(field.type, 'password');
  assert.equal(field.value, '');
  assert.equal(select('#reset-secret').dataset.appearance, 'default');
  await click('#reset-secret');
  const dialog = select('[role=alertdialog]');
  assert.equal(document.getElementById(dialog.getAttribute('aria-labelledby')).textContent, messages('en').resetBuildSecret);
  assert.equal(document.getElementById(dialog.getAttribute('aria-describedby')).textContent, messages('en').resetWarning);
  await click('#cancel-reset');
  assert.equal(select('[role=alertdialog]'), null);
  assert.ok(!calls.some(call => call.path.endsWith('/reset')));
  await click('#reset-secret');
  await click('#confirm-reset');
  assert.equal(select('#confirm-reset').dataset.loading, 'true');
  assert.equal(select('#cancel-reset').disabled, true);
  await act(async () => { resetResponse.reject(new Error('offline')); });
  assert.equal(select('[role=alertdialog] [role=alert]').textContent, messages('en').requestError);
  assert.equal(select('#confirm-reset').disabled, false);
  await click('#confirm-reset');
  assert.equal(select('[role=alertdialog]'), null);
  assert.equal(field.type, 'text');
  assert.equal(field.value, 'replacement-secret');
  assert.equal(select('#build-secret-settings [role=status]'), null);
  assert.equal([...document.querySelectorAll('#settings-toasts .rs-toast-container-bottom-end .rs-message[role=status]')]
    .at(-1).textContent, messages('en').secretReset);
  await click('#copy-secret');
  assert.equal(copied, 'replacement-secret');
  navigator.clipboard.writeText = async () => { throw new Error('Clipboard permission denied'); };
  await click('#copy-secret');
  assert.equal(select('#build-secret-settings [role=alert]').textContent, messages('en').copyManually);
  assert.equal(field.value, current);
  await click('#show-secret');
  await click('#copy-secret');
  assert.equal(select('#build-secret-settings [role=alert]').textContent, messages('en').showAndCopyManually);
  assert.equal(field.type, 'password');
  assert.equal(field.value, '');
});

test('copying a hidden build secret starts the clipboard write before the request completes', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const path = settings + '/build-secret';
  const pending = Promise.withResolvers();
  let copied;
  let writes = 0;
  let response = pending.promise;
  Object.defineProperty(globalThis, 'ClipboardItem', {
    configurable: true, value: class {
      constructor(data) { this.data = data; }
    },
  });
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true, value: { async write([item]) {
      writes++;
      copied = await (await item.data['text/plain']).text();
    } },
  });
  t.after(() => {
    delete globalThis.ClipboardItem;
    delete navigator.clipboard;
  });
  mockApi(t, url => url === path ? response : settingsResponses[url]);

  await open('/admin/settings');
  await click('#copy-secret');
  assert.equal(writes, 1);
  assert.equal(copied, undefined);
  assert.equal(select('#copy-secret').disabled, true);
  await act(async () => { pending.resolve([200, { secret: 'hidden-secret' }]); });
  assert.equal(copied, 'hidden-secret');
  assert.equal(select('#build-secret').type, 'password');
  assert.equal(select('#build-secret').value, '');

  response = reject('INVALID_FORMAT');
  await click('#copy-secret');
  assert.equal(select('#build-secret-settings [role=alert]').textContent, messages('en').INVALID_FORMAT);
  assert.equal(select('#build-secret').value, '');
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

for (const first of ['authenticator', 'passkeys']) {
  test('settings render ' + first + ' while the other request is still loading', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const identity = Promise.withResolvers();
    const status = Promise.withResolvers();
    const keys = Promise.withResolvers();
    mockApi(t, (path, method) => {
      if (path === session) return identity.promise;
      if (path === totp) return status.promise;
      if (path === passkeys) return keys.promise;
      if (path === settings + '/password' && method === 'PATCH') return [204];
      return settingsResponses[path];
    });
    const finishStatus = () => status.resolve([200, { totpEnabled: false }]);
    const finishPasskeys = () => keys.resolve([200, [{ id: 1, name: 'Laptop' }]]);
    await open('/admin/settings');
    const placeholders = () => document.querySelectorAll('main .rs-placeholder-paragraph');
    assert.equal(placeholders().length, 2);
    assert.ok([...placeholders()].every(placeholder => placeholder.parentElement.textContent === messages('en').loading));
    assert.ok(select('#show-secret'));
    assert.ok(select('#webhook-form'));
    assert.equal(select('#webhooks-enabled').checked, false);
    const passwordForm = select('#password-form');
    const addPasskey = select('#add-passkey');
    assert.equal(passwordForm.querySelector('button[type=submit]').disabled, false);
    assert.equal(passwordForm.closest('section').querySelector('.rs-placeholder-paragraph'), null);
    assert.ok(addPasskey.disabled);
    const passwords = { currentPassword: 'old password value', newPassword: 'new password value' };
    await submit('#password-form', passwords);
    assert.deepEqual(calls.at(-1), { path: settings + '/password', method: 'PATCH', body: passwords });
    passwordForm.elements.currentPassword.value = 'password draft';

    await act(first === 'authenticator' ? finishStatus : finishPasskeys);
    assert.equal(placeholders().length, 1);
    assert.equal(passwordForm.querySelector('button[type=submit]').disabled, false);
    assert.equal(addPasskey.disabled, first !== 'passkeys');

    await act(first === 'authenticator' ? finishPasskeys : finishStatus);
    assert.equal(placeholders().length, 0);
    assert.notEqual(passwordForm.elements.username.value, 'owner');
    await act(() => identity.resolve([200, { username: 'owner' }]));
    assert.equal(select('#password-form'), passwordForm);
    assert.equal(select('#add-passkey'), addPasskey);
    assert.equal(passwordForm.elements.currentPassword.value, 'password draft');
    assert.equal(passwordForm.elements.username.value, 'owner');
    assert.ok(select('#setup-totp'));
    assert.match(select('.passkeys').textContent, /Laptop/);
    assert.ok(calls.every(call => call.path !== settings));
  });
}

test('retrying a failed Passkey list preserves the recovery code shown after login', async t => {
  let attempts = 0;
  mockApi(t, path => {
    if (path === passkeys && !attempts++) throw new Error('offline');
    if (path === totp) return [200, { totpEnabled: true }];
    if (path === totp + '/recovery-code') return [200, { recoveryCode: 'replacement' }];
    return settingsResponses[path];
  });
  await open('/admin/settings#replacement-code');
  assert.equal(select('#recovery-code').value, 'replacement');
  assert.equal(select('#recovery-code').type, 'password');
  assert.equal(select('[role=alert]').textContent, messages('en').requestError);
  const retry = [...document.querySelectorAll('main button')].find(button => button.textContent === messages('en').retry);
  await act(() => retry.click());
  assert.deepEqual(calls.at(-1), { path: passkeys, method: 'GET', body: undefined });
  assert.equal(calls.filter(call => call.path === totp).length, 1);
  assert.equal(calls.filter(call => call.path === totp + '/recovery-code').length, 1);
  assert.ok(select('#add-passkey'));
  assert.equal(select('#recovery-code').value, 'replacement');
  assert.equal(select('#recovery-rotated').textContent, messages('en').rotated);
  assert.equal(select('#recovery-hint').textContent, messages('en').recoveryHint);
});

test('authenticator status and the replacement recovery code can be retried independently', async t => {
  const recoveryPath = totp + '/recovery-code';
  const replacement = Promise.withResolvers();
  let statusAttempts = 0;
  let recoveryAttempts = 0;
  mockApi(t, path => {
    if (path === totp) {
      if (!statusAttempts++) throw new Error('offline');
      return [200, { totpEnabled: true }];
    }
    if (path === recoveryPath) return recoveryAttempts++ ? [200, { recoveryCode: 'replacement' }] : replacement.promise;
    return settingsResponses[path];
  });
  await open('/admin/settings#replacement-code');
  assert.equal(select('#authenticator [role=alert]').textContent, messages('en').requestError);
  assert.equal(recoveryAttempts, 0);
  assert.equal(select('#password-form [name=username]').value, 'owner');
  assert.equal(select('#add-passkey').disabled, false);
  assert.equal(select('#webhook-form [type=submit]').disabled, false);

  await click('#authenticator button');
  assert.deepEqual(calls.slice(-2).map(call => call.path), [totp, recoveryPath]);
  const field = select('#recovery-code');
  const toggle = select('#toggle-recovery-code');
  assert.equal(field.type, 'password');
  assert.equal(toggle.disabled, true);
  assert.equal(toggle.dataset.loading, 'true');
  assert.equal(select('#recovery-hint').textContent, messages('en').recoveryHint);
  assert.equal(select('#begin-disable-totp').disabled, false);
  await act(() => replacement.reject(new Error('offline')));
  assert.equal(select('#replacement-code [role=alert]').textContent, messages('en').requestError);
  assert.equal(toggle.dataset.loading, 'false');
  await click('#replacement-code button:not(#toggle-recovery-code)');
  assert.deepEqual(calls.at(-1), { path: recoveryPath, method: 'GET', body: undefined });
  assert.equal(statusAttempts, 2);
  assert.equal(select('#recovery-code'), field);
  assert.equal(toggle.disabled, false);
  assert.equal(select('#recovery-code').value, 'replacement');
  assert.equal(select('#recovery-rotated').textContent, messages('en').rotated);
});

test('settings update the password, enroll an authenticator, replace the code and require a fresh code for removal', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const rejectedCode = Promise.withResolvers();
  const enrollment = [
    'otpauth://totp/Blogroll:Owner?secret=JBSWY3DPEHPK3PXP&issuer=Blogroll',
    'otpauth://totp/Blogroll:Owner?secret=GEZDGNBVGY3TQOJQ&issuer=Blogroll',
  ];
  let setup = 0;
  let passwordAttempts = 0;
  mockApi(t, (path, method, body) => {
    if (method === 'GET') return settingsResponses[path];
    if (path === totp + '/setup' && method === 'POST') return [200, { flowId: 'flow-' + setup, otpauthUri: enrollment[setup++] }];
    if (path === totp + '/confirm' && method === 'POST') return [200, { recoveryCode: 'first' }];
    if (path === totp + '/recovery-code' && method === 'POST') return [200, { recoveryCode: 'second' }];
    if (path === totp + '/disable' && method === 'POST') return body.totpCode === '000000' ? rejectedCode.promise : [204];
    if (path === settings + '/password' && method === 'PATCH') {
      return passwordAttempts++ ? [204] : [400, { error: {
        code: 'TOO_SHORT', field: 'newPassword', params: { min: 6 }, message: 'raw password error',
      } }];
    }
    assert.fail('Unexpected request ' + method + ' ' + path);
  });
  await open('/admin/settings');
  const passwords = { currentPassword: 'old password value', newPassword: 'new password value' };
  await submit('#password-form', passwords);
  assert.equal(select('#password-form [role=alert]').textContent, 'New password. Use at least 6 characters.');
  assert.equal(select('#newPassword').value, passwords.newPassword);
  await click('#password-form [type=submit]');
  assert.deepEqual(calls.at(-1), { path: settings + '/password', method: 'PATCH', body: passwords });
  assert.equal(select('#newPassword').value, '');
  assert.equal(select('#password-form [role=status]'), null);
  assert.equal(select('#settings-toasts .rs-toast-container-bottom-end .rs-message[role=status]').textContent,
    messages('en').passwordChanged);
  await click('#setup-totp');
  const qrCode = '#confirm-totp svg[role=img]';
  const codePath = () => select(qrCode + ' path[fill="#000000"]').getAttribute('d');
  assert.equal(select(qrCode + ' title').textContent, messages('en').setupQrCode);
  assert.equal(select('#totp-secret').textContent, 'JBSWY3DPEHPK3PXP');
  assert.ok(select(qrCode).compareDocumentPosition(select('#totp-secret')) & window.Node.DOCUMENT_POSITION_FOLLOWING);
  const firstCode = codePath();
  await click('#confirm-totp button[type=button]');
  assert.equal(select(qrCode), null);
  await click('#setup-totp');
  assert.equal(select('#totp-secret').textContent, 'GEZDGNBVGY3TQOJQ');
  assert.notEqual(codePath(), firstCode);
  await submit('#confirm-totp', { totpCode: '000001' });
  assert.deepEqual(calls.at(-1).body, { flowId: 'flow-1', totpCode: '000001' });
  assert.equal(select(qrCode), null);
  assert.equal(select('#authenticator .rs-tag').dataset.color, 'green');
  assert.equal(select('#recovery-code').value, 'first');
  assert.equal(select('#recovery-code').type, 'password');
  for (const selector of ['#begin-disable-totp', '#replace-recovery-code']) {
    assert.equal(select(selector).dataset.color, 'red');
    assert.equal(select(selector).dataset.appearance, 'ghost');
  }
  await click('#replace-recovery-code');
  assert.deepEqual(calls.at(-1), { path: totp + '/recovery-code', method: 'POST', body: {} });
  assert.equal(select('#recovery-code').value, 'second');
  assert.equal(select('#recovery-code').type, 'password');
  await click('#begin-disable-totp');
  const dialog = select('[role=dialog]');
  assert.equal(dialog.querySelector('form').id, 'disable-totp');
  assert.equal(document.getElementById(dialog.getAttribute('aria-labelledby')).textContent, messages('en').disable);
  assert.equal(select('#disable-totp').checkValidity(), false);
  await submit('#disable-totp', { totpCode: '000000' });
  assert.equal(dialog.querySelector('[type=submit]').dataset.loading, 'true');
  assert.equal(dialog.querySelector('[type=button]').disabled, true);
  await act(async () => { rejectedCode.resolve(reject('INVALID_TOTP')); });
  assert.equal(select('#recovery-code').value, 'second');
  assert.equal(dialog.querySelector('[role=alert]').textContent, messages('en').INVALID_TOTP);
  await submit('#disable-totp', { totpCode: '012345' });
  assert.equal(select('[role=dialog]'), null);
  assert.equal(select('#recovery-code'), null);
  assert.equal(select('#recovery-hint'), null);
  assert.equal(select('#authenticator .rs-tag').dataset.color, undefined);
  assert.ok(select('#setup-totp'));
});

test('Passkey creation sends the selected language and the serialized credential and lists the generated name', async t => {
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
    if (method === 'GET') return settingsResponses[path];
    if (path === passkeys + '/options' || path === '/api/v1/login/passkey/options') {
      return [200, { flowId: 'key-flow', publicKey: { challenge: 'AQ', user: { id: 'AQ' } } }];
    }
    if (path === passkeys && method === 'POST') return [201, { id: 1, name: 'Safari 通行密鑰' }];
    if (path.endsWith('/login')) return [200, { username: 'owner' }];
    return [204];
  });
  await open('/admin/settings');
  await chooseLanguage('zh-hant');
  assert.equal(select('#add-passkey').parentElement.querySelector('input'), null);
  await click('#add-passkey');
  const { credential: registered, ...registration } = calls.at(-1).body;
  assert.equal(registered.response.attestationObject, 'AQ');
  assert.deepEqual(registration, { locale: 'zh-hant', flowId: 'key-flow' });
  assert.equal(select('.passkeys .settings-item-name').textContent, 'Safari 通行密鑰');
  await click('[aria-label="移除 Safari 通行密鑰"]');
  assert.deepEqual(calls.at(-1), { path: passkeys + '/1', method: 'DELETE', body: undefined });
  assert.equal(select('.passkeys'), null);
  await click('#logout');
  assert.deepEqual(calls.at(-1), { path: '/api/v1/logout', method: 'POST', body: undefined });
  assert.equal(navigated, '/admin/login');
  await open('/admin/login');
  await click('#passkey-login');
  const { credential: asserted, ...authentication } = calls.at(-1).body;
  assert.deepEqual(authentication, { method: 'passkey', flowId: 'key-flow' });
  assert.equal(asserted.response.signature, 'AQ');
  assert.equal(navigated, '/admin');
});

test('Passkey rename validates the name, keeps failed changes editable, and updates only the saved row', async t => {
  const write = Promise.withResolvers();
  let attempts = 0;
  mockApi(t, (path, method) => {
    if (path === passkeys) return [200, [{ id: 7, name: 'Laptop' }, { id: 8, name: 'Phone' }]];
    if (path === passkeys + '/7' && method === 'PATCH') return attempts++ ? [200, { id: 7, name: 'Work laptop' }] : write.promise;
    return settingsResponses[path];
  });
  await open('/admin/settings');
  const rename = '[aria-label="Rename Laptop"]';
  const remove = '[aria-label="Remove Laptop"]';
  assert.equal(select(rename).nextElementSibling, select(remove));
  assert.equal(select(rename).dataset.appearance, 'ghost');
  assert.equal(select(rename).dataset.color, undefined);
  assert.equal(select(remove).dataset.appearance, 'ghost');
  assert.equal(select(remove).dataset.color, 'red');

  const form = '#rename-passkey-form';
  const input = '#passkey-name';
  await click(rename);
  const dialog = select('[role=dialog]');
  assert.equal(document.getElementById(dialog.getAttribute('aria-labelledby')).textContent, messages('en').renamePasskey);
  assert.equal(select(input).labels[0].textContent, messages('en').passkeyName);
  assert.equal(select(input).value, 'Laptop');
  select(input).value = 'Unsaved name';
  await click(form + ' [type=button]');
  assert.equal(select(form), null);
  assert.equal(select('.passkeys .settings-item-name').textContent, 'Laptop');

  await click(rename);
  assert.equal(select(input).value, 'Laptop');
  select(input).value = '   ';
  await click(form + ' [type=submit]');
  assert.equal(attempts, 0);
  assert.equal(select(form + ' [role=alert]').textContent, 'Passkey name. This field is required.');
  await submit(form, { name: '  Work laptop  ' });
  const expected = { path: passkeys + '/7', method: 'PATCH', body: { name: 'Work laptop' } };
  assert.deepEqual(calls.at(-1), expected);
  assert.equal(select(form + ' [type=submit]').disabled, true);
  assert.equal(select('.passkeys .settings-item-name').textContent, 'Laptop');
  await act(async () => { write.reject(new Error('offline')); });
  assert.equal(select(form + ' [role=alert]').textContent, messages('en').requestError);
  assert.equal(select(input).value, '  Work laptop  ');

  await click(form + ' [type=submit]');
  assert.deepEqual(calls.at(-1), expected);
  assert.equal(select(form), null);
  const names = [...document.querySelectorAll('.passkeys .settings-item-name')].map(item => item.textContent);
  assert.deepEqual(names, ['Work laptop', 'Phone']);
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
  const currentCode = Promise.withResolvers();
  mockApi(t, path => {
    if (path === totp) return [200, { totpEnabled: true }];
    if (path === totp + '/recovery-code') return currentCode.promise;
    return settingsResponses[path];
  });
  await open('/admin/settings');
  assert.equal(select('#authenticator h3'), null);
  assert.equal(select('#recovery-hint').textContent, messages('en').recoveryHint);
  assert.equal(select('#recovery-code').type, 'password');
  assert.equal(select('#recovery-code').value, '');
  assert.equal(select('#recovery-code').readOnly, true);
  assert.equal(select('#recovery-code').nextElementSibling.id, 'toggle-recovery-code');
  assert.ok(!calls.some(call => call.path === totp + '/recovery-code'));
  const field = select('#recovery-code');
  const toggle = select('#toggle-recovery-code');
  toggle.focus();
  await click('#toggle-recovery-code');
  assert.deepEqual(calls.at(-1), { path: totp + '/recovery-code', method: 'GET', body: undefined });
  assert.equal(select('#recovery-code'), field);
  assert.equal(field.type, 'password');
  assert.equal(toggle.disabled, true);
  assert.equal(toggle.dataset.loading, 'true');
  await act(() => currentCode.resolve([200, { recoveryCode: 'current-code' }]));
  assert.equal(toggle.disabled, false);
  assert.equal(toggle.dataset.loading, 'false');
  assert.equal(select('#recovery-code').value, 'current-code');
  assert.equal(select('#recovery-code').type, 'text');
  assert.equal(select('#toggle-recovery-code').textContent, messages('en').hideCode);
  assert.equal(document.activeElement.id, 'toggle-recovery-code');
  const requests = calls.length;
  await click('#toggle-recovery-code');
  assert.equal(select('#recovery-code').type, 'password');
  assert.equal(select('#recovery-hint').textContent, messages('en').recoveryHint);
  assert.equal(select('#toggle-recovery-code').textContent, messages('en').viewCode);
  await click('#toggle-recovery-code');
  assert.equal(select('#recovery-code').type, 'text');
  assert.equal(calls.length, requests);
  await click('#begin-disable-totp');
  await click('#disable-totp button[type=button]');
  assert.equal(calls.length, requests);
  assert.equal(select('#disable-totp'), null);
  assert.equal(select('#recovery-code').value, 'current-code');
});

test('passkey configuration errors explain the hostname requirement in each selected language', async t => {
  mockApi(t, () => [503, { error: { code: 'PASSKEY_UNAVAILABLE' } }]);
  await open('/admin/login');
  await click('#passkey-login');
  for (const language of Object.keys(languages)) {
    await chooseLanguage(language);
    const message = select('[role=alert]').textContent;
    assert.match(message, /localhost/);
    assert.equal(message, messages(language).PASSKEY_UNAVAILABLE);
  }
});

const sampleSites = [3, 2, 1].map(id => ({
  id, siteName: 'Site ' + id, siteDescription: 'Notes', siteUrl: 'https://site.example/' + id,
  faviconUrl: 'https://site.example/favicon.ico', isApproved: id === 2,
  status: id === 2 ? 'approved' : 'pending', deletedAt: null,
}));

async function search(value) {
  const input = select('#site-query');
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value);
  await act(() => input.dispatchEvent(new window.Event('input', { bubbles: true })));
}

const siteRequests = () => calls.filter(({ path }) => path.startsWith('/api/admin/v1/sites?'));
const tick = (t, ms) => act(async () => { t.mock.timers.tick(ms); });

function assertListLoading(language = 'en') {
  assert.ok(select('.rs-placeholder-grid'));
  assert.equal(select('.moderation [role=status]').textContent, messages(language).loading);
  assert.equal(select('.moderation table'), null);
  assert.equal(select('#sites-empty'), null);
  assert.equal(select('#sites-error'), null);
}

function list(sites, params) {
  const limit = Number(params.get('limit'));
  const start = (Number(params.get('page')) - 1) * limit;
  return [200, { items: sites.slice(start, start + limit), total: sites.length }];
}

function mockModeration(t, handle) {
  mockApi(t, (path, method, body) => {
    if (settingsResponses[path]) return settingsResponses[path];
    return handle(path, method, body);
  });
}

test('the import dialog preserves the source and localizes field, line and column errors', async t => {
  const source = '{% lg %}\nSite | https://example.test | Notes | /favicon.ico\n{% endlg %}';
  let response;
  mockModeration(t, path => path === siteImport ? response : [200, { items: [], total: 0 }]);
  await open('/admin');

  for (const [language, fieldError, columnsError] of [
    ['en', 'Line 2. Site URL. This field is required.', 'Line 3. NexT linkgrid source. Use at most 4 columns.'],
    ['zh-hans', '第 2 行。网站链接。此项为必填项。', '第 3 行。NexT linkgrid 源码。每行最多可填写 4 列。'],
    ['zh-hant', '第 2 行。網站網址。此欄位為必填。', '第 3 行。NexT linkgrid 原始碼。每行最多可填寫 4 欄。'],
  ]) {
    await chooseLanguage(language);
    await click('#open-link-import');
    const dialog = select('[role=dialog]');
    const form = select('#link-import-form');
    const translation = messages(language);
    assert.equal(document.getElementById(dialog.getAttribute('aria-labelledby')).textContent, translation.importLinks);
    assert.equal(select('#open-link-import').nextElementSibling, select('#deploy-now'));
    assert.equal(dialog.querySelector('#link-import-summary'), null);
    assert.equal(dialog.querySelector('#link-import-source-hint'), null);
    assert.equal(form.elements.source.tagName, 'TEXTAREA');
    assert.equal(form.elements.source.required, true);
    assert.equal(form.elements.blogUrl, undefined);
    assert.equal(select('label[for=link-import-source]'), null);
    assert.equal(form.elements.source.getAttribute('aria-label'), translation.importSource);
    assert.equal(form.elements.source.placeholder, '{% linkgrid %}\n...\n{% endlinkgrid %}');
    response = [400, { error: { code: 'REQUIRED', field: 'siteUrl', line: 2, message: 'raw response' } }];
    await submit('#link-import-form', { source });
    assert.deepEqual(calls.at(-1), { path: siteImport, method: 'POST', body: { source } });
    assert.equal(dialog.querySelector('[role=alert]').textContent, fieldError);
    response = [400, { error: { code: 'TOO_MANY_COLUMNS', field: 'source', params: { max: 4 }, line: 3 } }];
    await click('#link-import-form [type=submit]');
    assert.equal(dialog.querySelector('[role=alert]').textContent, columnsError);
    response = [400, { error: { code: 'unknown', field: 'source', line: 3, message: 'raw response' } }];
    await click('#link-import-form [type=submit]');
    assert.equal(dialog.querySelector('[role=alert]').textContent, translation.requestError);
    response = new Response('<p>raw upstream response</p>', { status: 502 });
    await click('#link-import-form [type=submit]');
    assert.equal(dialog.querySelector('[role=alert]').textContent, translation.requestError);
    assert.equal(form.elements.source.value, source);
    assert.equal(form.querySelector('[type=submit]').disabled, false);
    await click('#link-import-form button:not([type=submit])');
    assert.equal(select('[role=dialog]'), null);
  }
  assert.equal(siteRequests().length, 1);
  assert.equal(select('#moderation-result'), null);
  assert.equal(select('#deployment-toast'), null);
});

test('importing refreshes the first approved page and offers deployment after success', async t => {
  const pending = Promise.withResolvers();
  const source = '{% linkgrid %}\nSite | https://site.example/2 | Notes | https://site.example/favicon.ico\n{% endlinkgrid %}';
  mockApi(t, (path, method, body) => {
    if (path === siteImport) {
      assert.equal(method, 'POST');
      assert.deepEqual(body, { source });
      return pending.promise;
    }
    if (path === webhookStatus) return [200, { webhooksEnabled: true }];
    if (path === webhooks) return [200, [{ id: 1, name: 'Blog', hostname: 'blog.example' }]];
    const params = new URL(path, 'https://owner.test').searchParams;
    return list(params.get('status') === 'approved' ? [sampleSites[1]] : [], params);
  });
  await open('/admin');
  await change('site-status', 'deleted');
  await click('#open-link-import');
  await submit('#link-import-form', { source });

  assert.equal(select('#link-import-source').disabled, true);
  assert.equal(select('#link-import-form button:not([type=submit])').disabled, true);
  assert.equal(select('#moderation-result'), null);
  assert.equal(select('#deployment-toast'), null);
  assert.equal(siteRequests().length, 2);

  await act(async () => pending.resolve([201, { changedCount: 1, approvedListChanged: true, skipped: [] }]));
  assert.equal(select('[role=dialog]'), null);
  assert.equal(select('#moderation-result').textContent, en.importResult_one);
  assert.equal(siteRequests().at(-1).path, '/api/admin/v1/sites?status=approved&page=1&limit=10');
  assert.match(select('.moderation table').textContent, /Site 2/);
  assert.match(select('#deployment-toast').textContent, /Published links have changed/);
  assert.equal(calls.some(({ path }) => path === webhooks + '/deploy'), false);

  await click('#open-link-import');
  assert.equal(select('#link-import-source').value, '');
});

test('skipped imports show a localized two-column result and only mixed imports refresh and offer deployment', async t => {
  const skipped = [
    { siteName: '<b>Duplicate name</b>', siteUrl: 'javascript:alert(1)', siteDescription: 'Hidden description' },
    { siteName: 'Same address', siteUrl: 'javascript:alert(1)', faviconUrl: 'Hidden favicon' },
  ];
  const source = '{% lg %}\nDuplicate name | javascript:alert(1)\n{% endlg %}';
  let changedCount = 0;
  mockApi(t, (path, method, body) => {
    if (path === siteImport) {
      assert.equal(method, 'POST');
      assert.deepEqual(body, { source });
      return [changedCount ? 201 : 200, { changedCount, approvedListChanged: changedCount > 0, skipped }];
    }
    if (path === webhookStatus) return [200, { webhooksEnabled: true }];
    if (path === webhooks) return [200, [{ id: 1, name: 'Blog', hostname: 'blog.example' }]];
    const params = new URL(path, 'https://owner.test').searchParams;
    return list(params.get('status') === 'approved' ? [sampleSites[1]] : [], params);
  });
  await open('/admin');
  await change('site-status', 'deleted');
  const requestsBeforeImport = calls.length;
  await click('#open-link-import');
  await submit('#link-import-form', { source });
  assert.equal(select('#link-import-form'), null);
  assert.equal(calls.length, requestsBeforeImport + 1);
  const result = select('[role=dialog]');
  const table = result.querySelector('table');
  assert.deepEqual([...table.querySelectorAll('tbody tr')].map(row => [...row.cells].map(cell => cell.textContent)),
    skipped.map(site => [site.siteName, site.siteUrl]));
  assert.equal(table.querySelector('a, b, img'), null);
  assert.equal(select('#moderation-result'), null);
  assert.equal(select('#deployment-toast'), null);
  for (const [language, summary] of [
    ['en', 'Imported 0 links. Skipped 2 duplicate links.'],
    ['zh-hans', '已导入 0 条友情链接。 已跳过 2 条重复链接。'],
    ['zh-hant', '已匯入 0 筆友情連結。 已略過 2 筆重複連結。'],
  ]) {
    await chooseLanguage(language);
    const locale = messages(language);
    assert.equal(select('#link-import-result-title').textContent, locale.importResultsTitle);
    assert.equal(select('#link-import-summary').textContent, summary);
    assert.deepEqual([...table.querySelectorAll('th')].map(header => header.textContent),
      [locale.validationSiteName, 'URL']);
    assert.equal(select('#close-link-import-result').textContent, locale.close);
  }
  await click('#close-link-import-result');
  assert.equal(select('[role=dialog]'), null);
  assert.equal(calls.length, requestsBeforeImport + 1);
  assert.equal(select('#deployment-toast'), null);

  changedCount = 1;
  await chooseLanguage('en');
  await click('#open-link-import');
  await submit('#link-import-form', { source });
  assert.equal(select('#link-import-summary').textContent, 'Imported 1 link. Skipped 2 duplicate links.');
  assert.equal(siteRequests().at(-1).path, '/api/admin/v1/sites?status=approved&page=1&limit=10');
  assert.match(select('.moderation table').textContent, /Site 2/);
  assert.equal(select('#moderation-result'), null);
  assert.equal(select('#deployment-toast'), null);
  await click('#close-link-import-result');
  assert.equal(select('[role=dialog]'), null);
  assert.ok(select('#confirm-deploy'));
  assert.equal(calls.some(({ path }) => path === webhooks + '/deploy'), false);
});

test('moderation selection follows the visible page and clears on pagination, filters and search', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  mockModeration(t, path => {
    const params = new URL(path, 'https://owner.test').searchParams;
    const status = params.get('status');
    const sites = sampleSites.filter(site => status === 'all' || site.status === status);
    return list(params.has('q') ? [] : sites, params);
  });
  await open('/admin');
  await click('#select-site-2');
  assert.equal(select('#select-page').indeterminate, true);
  await change('site-limit', '1');
  assert.equal(select('#bulk-delete').disabled, true);
  await click('#select-page');
  assert.equal(select('#select-site-3').checked, true);
  assert.equal(select('#select-site-2'), null);
  await click('#next-page');
  assert.equal(select('#select-site-2').checked, false);
  await click('#select-site-2');
  await click('#previous-page');
  assert.equal(select('#select-page').checked, false);
  await click('#select-page');
  await change('site-status', 'approved');
  assert.equal(select('#select-page').checked, false);
  await click('#select-page');
  await search('  %_  ');
  assertListLoading();
  await tick(t, 500);
  assert.equal(new URL(calls.at(-1).path, 'https://owner.test').searchParams.get('q'), '%_');
  assert.equal(select('#sites-empty').textContent, messages('en').noSites);
  assert.equal(select('#bulk-approve').disabled, true);
  await search('');
  await tick(t, 500);
  assert.equal(select('#select-site-2').checked, false);
});

test('search waits for the last edit and uses the latest status and first page', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  mockModeration(t, path => list(sampleSites, new URL(path, 'https://owner.test').searchParams));
  await open('/admin');
  await change('site-limit', '1');
  await click('#next-page');
  await click('#select-page');
  const before = siteRequests().length;
  await search(' S');
  assertListLoading();
  assert.equal(select('#site-query').disabled, false);
  assert.equal(select('#site-status').getAttribute('aria-disabled'), 'false');
  await tick(t, 400);
  await search(' Site ');
  await tick(t, 400);
  await change('site-status', 'approved');
  await tick(t, 99);
  assertListLoading();
  assert.equal(siteRequests().length, before);
  await tick(t, 1);
  assert.equal(siteRequests().length, before + 1);
  assert.deepEqual(Object.fromEntries(new URL(siteRequests().at(-1).path, 'https://owner.test').searchParams), {
    status: 'approved', q: 'Site', page: '1', limit: '1',
  });
  assert.equal(select('#select-page').checked, false);
  assert.equal(select('.rs-placeholder-grid'), null);
  await search('');
  assertListLoading();
  await tick(t, 499);
  assert.equal(siteRequests().length, before + 1);
  await tick(t, 1);
  assert.equal(siteRequests().length, before + 2);
  assert.equal(new URL(siteRequests().at(-1).path, 'https://owner.test').searchParams.has('q'), false);
});

test('search waits for input method confirmation and cancels its timer on navigation', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  mockModeration(t, path => list(sampleSites, new URL(path, 'https://owner.test').searchParams));
  await open('/admin');
  await search('w');
  await tick(t, 400);
  const compose = (type, data) => act(() => select('#site-query').dispatchEvent(
    new window.CompositionEvent(type, { bubbles: true, data }),
  ));
  await compose('compositionstart', '');
  await search('wang');
  await tick(t, 1000);
  assertListLoading();
  assert.equal(siteRequests().length, 1);
  await search('网站');
  await compose('compositionend', '网站');
  await tick(t, 499);
  assert.equal(siteRequests().length, 1);
  await tick(t, 1);
  assert.equal(siteRequests().length, 2);
  assert.equal(new URL(siteRequests().at(-1).path, 'https://owner.test').searchParams.get('q'), '网站');

  await search('离开');
  await click('a[href="/admin/settings"]');
  await tick(t, 500);
  assert.equal(select('#site-query'), null);
  assert.equal(siteRequests().length, 2);
});

test('single and bulk moderation use the documented payloads, preserve failed selections and report actual changes', async t => {
  const mutations = [];
  let missing = false;
  mockModeration(t, (path, method, body) => {
    if (method === 'GET') {
      const params = new URL(path, 'https://owner.test').searchParams;
      const items = params.get('status') === 'deleted'
        ? sampleSites.map(site => ({ ...site, status: 'deleted', deletedAt: '2026-01-01T01:00:00Z' }))
        : sampleSites;
      return list(items, params);
    }
    mutations.push({ path, method, body });
    return missing ? [404, { error: { code: 'NOT_FOUND' } }]
      : [200, { changedCount: path.includes('?ids=') ? 2 : 0, approvedListChanged: false }];
  });
  await open('/admin');
  assert.equal(select('#approve-site-2').disabled, true);
  await click('#select-site-2');
  assert.equal(select('#bulk-approve').disabled, true);
  assert.equal(select('#bulk-delete').disabled, false);
  await click('#approve-site-1');
  assert.equal(select('#moderation-result').textContent, en.approveResult_zero);
  await click('#select-page');
  await click('#bulk-approve');
  assert.equal(select('#select-page').checked, false);
  await click('#delete-site-1');
  assert.equal(select('#moderation-result').textContent, en.deleteResult_zero);
  await click('#select-site-1');
  await click('#select-site-3');
  await click('#bulk-delete');
  assert.equal(select('#moderation-result').textContent, 'Deleted 2 links.');
  await change('site-status', 'deleted');
  assert.match(select('#site-2').textContent, /Approved/);
  assert.match(select('#site-1').textContent, /Pending review/);
  assert.equal(select('#site-2 time').dateTime, '2026-01-01T01:00:00Z');
  assert.equal(select('#delete-site-2'), null);
  await click('#restore-site-1');
  assert.equal(select('#moderation-result').textContent, en.restoreResult_zero);
  await click('#select-page');
  missing = true;
  await click('#bulk-restore');
  assert.equal(select('#select-page').checked, true);
  assert.ok(select('#moderation-result').textContent.includes(messages('en').siteNotFound));
  await click('#moderation-result button');
  assert.equal(select('#select-page').checked, false);
  assert.deepEqual(mutations, [
    { path: '/api/admin/v1/site/approve/1', method: 'PATCH', body: undefined },
    { path: '/api/admin/v1/site/approve', method: 'POST', body: { ids: [3, 1] } },
    { path: '/api/admin/v1/site/1', method: 'DELETE', body: undefined },
    { path: '/api/admin/v1/site?ids=1&ids=3', method: 'DELETE', body: undefined },
    { path: '/api/admin/v1/site/restore/1', method: 'PATCH', body: undefined },
    { path: '/api/admin/v1/site/restore', method: 'PATCH', body: { ids: [3, 2, 1] } },
  ]);
});

test('failed lists offer a localized retry and removing the last row on a page returns to the last available page', async t => {
  let sites = [...sampleSites.slice(0, 2)];
  let failed = true;
  mockModeration(t, (path, method) => {
    if (failed) {
      failed = false;
      return [500, { error: { code: 'INTERNAL_ERROR' } }];
    }
    if (method === 'DELETE') { sites = sites.slice(0, 1); return [200, { changedCount: 1, approvedListChanged: true }]; }
    return list(sites, new URL(path, 'https://owner.test').searchParams);
  });
  await open('/admin');
  await chooseLanguage('zh-hant');
  assert.equal(select('#sites-error p').textContent, messages('zh-hant').listFailed);
  assert.equal(select('#sites-empty'), null);
  await click('#sites-error button');
  await change('site-limit', '1');
  await click('#next-page');
  await click('#delete-site-2');
  assert.ok(select('#select-site-3'));
  assert.equal(select('#previous-page').disabled, true);
  assert.match(select('#moderation-result').textContent, /1/);
});

test('slow search results cannot replace newer matches or their selection', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const slow = Promise.withResolvers();
  const superseded = Promise.withResolvers();
  mockModeration(t, path => {
    const params = new URL(path, 'https://owner.test').searchParams;
    if (params.get('q') === 'Site') return slow.promise;
    if (params.get('q') === 'Site 1') return superseded.promise;
    return list(params.has('q') ? sampleSites.filter(site => site.siteName === params.get('q')) : sampleSites, params);
  });
  await open('/admin');
  await search('Site');
  await tick(t, 500);
  await search('Site 3');
  assertListLoading();
  await tick(t, 500);
  await click('#select-page');
  await act(async () => slow.resolve([200, { items: sampleSites, total: 3 }]));
  assert.equal(select('#select-site-3').checked, true);
  assert.equal(select('#select-site-1'), null);
  await search('Site 1');
  await tick(t, 500);
  await search('Site 2');
  await act(async () => superseded.resolve([500, { error: { code: 'INTERNAL_ERROR' } }]));
  assertListLoading();
  await tick(t, 500);
  assert.ok(select('#site-2'));
});

test('list uses the same placeholder for initial load, retry and pagination', async t => {
  const initial = Promise.withResolvers();
  const retry = Promise.withResolvers();
  const nextPage = Promise.withResolvers();
  mockModeration(t, path => {
    const params = new URL(path, 'https://owner.test').searchParams;
    if (params.get('page') === '2') return nextPage.promise;
    if (params.get('limit') === '1') return list(sampleSites, params);
    return siteRequests().length === 1 ? initial.promise : retry.promise;
  });
  await open('/admin');
  assertListLoading();
  await act(async () => initial.resolve([500, { error: { code: 'INTERNAL_ERROR' } }]));
  assert.ok(select('#sites-error'));
  assert.equal(select('.rs-placeholder-grid'), null);
  for (const [language, all, deleted] of [
    ['en', 'All', 'Deleted'], ['zh-hans', '全部', '已删除'], ['zh-hant', '全部', '已刪除'],
  ]) {
    await chooseLanguage(language);
    await click('#site-status');
    assert.equal(select('#site-status-opt-all').textContent, all);
    assert.equal(select('#site-status-opt-deleted').textContent, deleted);
    await keydown(select('#site-status'), 'Escape');
  }
  await click('#sites-error button');
  assertListLoading('zh-hant');
  await act(async () => retry.resolve([200, { items: [], total: 0 }]));
  assert.ok(select('#sites-empty'));
  assert.equal(select('.rs-placeholder-grid'), null);
  await change('site-limit', '1');
  await click('#next-page');
  assertListLoading('zh-hant');
  await act(async () => nextPage.resolve([200, { items: [sampleSites[1]], total: 3 }]));
  assert.ok(select('#site-2'));
  assert.equal(select('.rs-placeholder-grid'), null);
});

function mockDeployment(t, options = {}) {
  let nextId = 3;
  const state = { enabled: false, targets: [], dispatches: [], changed: true, ...options };
  mockApi(t, async (path, method, body) => {
    if (path === webhookStatus) {
      if (method === 'PATCH') state.enabled = body.webhooksEnabled;
      if (method === 'GET' && state.readStatus) return state.readStatus();
      return [200, { webhooksEnabled: state.enabled }];
    }
    if (path === webhooks + '/deploy') {
      assert.equal(method, 'POST');
      assert.deepEqual(body, {});
      state.dispatches.push(state.targets.map(item => item.id));
      return state.deliver ? state.deliver() : [200, { results: state.targets.map(target => ({ ...target, ok: true, httpStatus: 202 })) }];
    }
    if (path === webhooks || path.startsWith(webhooks + '/')) {
      if (method === 'GET') return state.readTargets ? state.readTargets() : [200, state.targets];
      const id = Number(path.split('/').at(-1));
      if (method === 'DELETE') {
        if (state.removeTarget) return state.removeTarget();
        state.targets = state.targets.filter(target => target.id !== id);
        return [204];
      }
      const current = state.targets.find(item => item.id === id);
      const target = { id: current?.id || nextId++, name: body.name, hostname: body.url ? new URL(body.url).hostname : current.hostname };
      state.targets = current ? state.targets.map(item => item.id === id ? target : item) : [...state.targets, target];
      return state.writeTarget ? state.writeTarget(target) : [current ? 200 : 201, target];
    }
    if (path.startsWith('/api/admin/v1/sites?')) return [200, { items: sampleSites, total: 3 }];
    if (path.startsWith('/api/admin/v1/site/')) return [200, { changedCount: Number(state.changed), approvedListChanged: state.changed }];
    if (path === '/api/v1/logout') return [204];
    return settingsResponses[path];
  });
  return state;
}

test('a slow or failed Webhook list loads and retries independently of its switch and the other settings', async t => {
  const first = Promise.withResolvers();
  const retry = Promise.withResolvers();
  const state = mockDeployment(t, { enabled: true, readTargets: () => first.promise });
  await open('/admin/settings');
  const placeholder = '#webhook-settings .rs-placeholder-paragraph';
  assert.ok(select(placeholder));
  assert.ok(select('#webhooks-enabled').checked);
  assert.ok(select('#password-form'));
  assert.ok(select('#add-passkey'));
  const form = select('#webhook-form');
  assert.ok(form.querySelector('button[type=submit]').disabled);
  form.elements.name.value = 'Webhook draft';
  assert.equal(select('#deploy-now').disabled, true);

  await act(() => first.reject(new Error('offline')));
  assert.equal(select('#webhook-settings [role=alert]').textContent, messages('en').webhookLoadFailed);
  state.readTargets = () => retry.promise;
  await click('#webhook-settings button');
  assert.ok(select(placeholder));
  assert.ok(select('#webhooks-enabled').checked);
  assert.deepEqual(calls.at(-1), { path: webhooks, method: 'GET', body: undefined });
  assert.equal(calls.filter(call => call.path === webhookStatus).length, 1);
  await act(() => retry.resolve([200, [{ id: 1, name: 'Pages', hostname: 'example.test' }]]));
  assert.equal(select(placeholder), null);
  assert.match(select('.webhook-list').textContent, /Pages/);
  assert.equal(select('#webhook-form'), form);
  assert.equal(form.elements.name.value, 'Webhook draft');
  assert.equal(form.querySelector('button[type=submit]').disabled, false);
  assert.equal(select('#deploy-now').disabled, false);
});

test('a failed Webhook switch retries independently and can be changed while a target write is in progress', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const write = Promise.withResolvers();
  const state = mockDeployment(t, {
    enabled: true,
    readStatus: () => { throw new Error('offline'); },
    writeTarget: () => write.promise,
  });
  await open('/admin/settings');
  assert.equal(select('#webhook-settings [role=alert]').textContent, messages('en').webhookLoadFailed);
  assert.equal(select('#webhooks-enabled'), null);
  assert.equal(select('#webhook-form [type=submit]').disabled, false);
  await submit('#webhook-form', { name: 'Pages', url: 'https://example.test/hook' });
  assert.equal(select('#webhook-form [type=submit]').getAttribute('data-loading'), 'true');

  state.readStatus = null;
  const listRequests = calls.filter(({ path, method }) => path === webhooks && method === 'GET').length;
  await click('#webhook-settings button');
  assert.deepEqual(calls.at(-1), { path: webhookStatus, method: 'GET', body: undefined });
  assert.equal(calls.filter(({ path, method }) => path === webhooks && method === 'GET').length, listRequests);
  assert.equal(select('#webhooks-enabled').checked, true);
  assert.equal(select('#webhooks-enabled').disabled, false);
  await click('#webhooks-enabled');
  assert.deepEqual(calls.at(-2), { path: webhookStatus, method: 'PATCH', body: { webhooksEnabled: false } });
  assert.equal(select('#webhooks-enabled').checked, false);
  await act(() => write.resolve([201, state.targets[0]]));
  assert.match(select('.webhook-list').textContent, /Pages/);
});

test('webhook settings preserve URL secrets on rename and disable deployment when the last target is removed', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const state = mockDeployment(t);
  await open('/admin/settings');
  assert.equal(select('#deploy-now').disabled, true);
  select('#webhook-name').value = 'Pages';
  await click('#webhooks-enabled');
  assert.equal(select('#webhook-warning').textContent, messages('en').noTargets);
  assert.equal(select('#webhook-name').value, 'Pages');
  await submit('#webhook-form', { url: 'https://example.test/path?token=private' });
  const savedToasts = '#settings-toasts .rs-toast-container-bottom-end .rs-message[role=status]';
  const savedMessage = messages('en').webhookSaved;
  assert.equal(select(savedToasts).textContent, savedMessage);
  assert.equal(select('#webhook-settings [role=status]'), null);
  assert.equal(select('#webhook-url').value, '');
  assert.equal(select('#deploy-now').disabled, false);
  assert.equal(select('#webhook-warning'), null);
  assert.match(select('.webhook-list').textContent, /example.test/);
  assert.doesNotMatch(select('.webhook-list').textContent, /private/);
  assert.equal(select('#edit-webhook-3').dataset.appearance, 'ghost');
  assert.equal(select('#edit-webhook-3').dataset.color, undefined);
  assert.equal(select('#remove-webhook-3').dataset.appearance, 'ghost');
  assert.equal(select('#remove-webhook-3').dataset.color, 'red');
  await click('#edit-webhook-3');
  assert.equal(select('#webhook-url').value, '');
  await submit('#webhook-form', { name: 'Updated' });
  assert.deepEqual([...document.querySelectorAll(savedToasts)].map(toast => toast.textContent), [savedMessage, savedMessage]);
  const patch = calls.find(call => call.path.endsWith('/webhooks/3') && call.method === 'PATCH');
  assert.deepEqual(patch.body, { name: 'Updated' });
  await click('#edit-webhook-3');
  await submit('#webhook-form', { name: 'Mirror', url: 'https://mirror.test/secret' });
  assert.match(select('.webhook-list').textContent, /mirror.test/);
  await click('#webhooks-enabled');
  assert.equal(select('#deploy-now').disabled, true);
  assert.equal(state.targets.length, 1);
  await click('#webhooks-enabled');
  const pendingRemove = Promise.withResolvers();
  state.removeTarget = () => pendingRemove.promise;
  await click('#remove-webhook-3');
  const dialog = select('[role=alertdialog]');
  assert.equal(document.getElementById(dialog.getAttribute('aria-labelledby')).textContent, messages('en').removeWebhook);
  assert.match(document.getElementById(dialog.getAttribute('aria-describedby')).textContent, /Mirror.*mirror\.test/);
  assert.ok(!calls.some(call => call.method === 'DELETE'));
  await click('#cancel-remove-webhook');
  assert.equal(select('[role=alertdialog]'), null);
  assert.ok(!calls.some(call => call.method === 'DELETE'));
  await click('#remove-webhook-3');
  await click('#confirm-remove-webhook');
  assert.deepEqual(calls.at(-1), { path: webhooks + '/3', method: 'DELETE', body: undefined });
  assert.equal(select('#confirm-remove-webhook').dataset.loading, 'true');
  assert.equal(select('#cancel-remove-webhook').disabled, true);
  await act(async () => { pendingRemove.reject(new Error('offline')); });
  assert.equal(select('[role=alertdialog] [role=alert]').textContent, messages('en').requestError);
  assert.ok([...document.querySelectorAll(savedToasts)].every(toast => toast.textContent === savedMessage));
  assert.equal(state.targets.length, 1);
  state.removeTarget = null;
  await click('#confirm-remove-webhook');
  assert.equal(select('[role=alertdialog]'), null);
  assert.equal([...document.querySelectorAll(savedToasts)].at(-1).textContent, messages('en').webhookRemoved);
  assert.deepEqual([...document.querySelectorAll('#webhook-settings [role=status]')].map(message => message.id), ['webhook-warning']);
  assert.equal(select('#deploy-now').disabled, true);
  assert.ok(select('#webhook-warning'));
  assert.deepEqual(state.dispatches, []);
});

const deployTargets = [
  { id: 1, name: 'Pages', hostname: 'pages.test' },
  { id: 2, name: 'Mirror', hostname: 'mirror.test' },
];

test('deployment toast uses localized results and keeps the details needed to retry', async t => {
  const targets = [...deployTargets, { id: 3, name: 'Backup', hostname: 'backup.test' }];
  const state = mockDeployment(t, { enabled: true, targets, deliver: () => [200, { results: [
    { id: 1, name: 'Pages', ok: false, httpStatus: 502, code: 'HTTP_ERROR' },
    { id: 2, name: 'Mirror', ok: false, httpStatus: null, code: 'TIMEOUT' },
    { id: 3, name: 'Backup', ok: false, httpStatus: null, code: 'NETWORK_ERROR' },
  ] }] });
  await open('/admin');
  await click('#deploy-now');
  for (const [language, http, timeout, connection] of [
    ['en', 'The service did not accept the trigger (502).', /Timed out.*could not confirm/, /Connection failed/],
    ['zh-hans', '对方服务未接受这次触发（502）。', /超时.*无法确认/, /连接失败/],
    ['zh-hant', '對方服務未接受這次觸發（502）。', /逾時.*無法確認/, /連線失敗/],
  ]) {
    await chooseLanguage(language);
    const [first, second, third] = document.querySelectorAll('#deployment-toast li');
    assert.equal(first.textContent, 'Pages (#1) · ' + http);
    assert.match(second.textContent, timeout);
    assert.match(third.textContent, connection);
    assert.equal(select('#retry-deploy').disabled, false);
  }
  state.deliver = null;
  await click('#retry-deploy');
  for (const [language, title] of [
    ['en', 'All webhooks triggered successfully.'],
    ['zh-hans', 'Webhook 全部触发成功'],
    ['zh-hant', 'Webhook 全部觸發成功'],
  ]) {
    await chooseLanguage(language);
    assert.equal(select('#deployment-toast h2').textContent, title);
  }
  assert.deepEqual(state.dispatches, [[1, 2, 3], [1, 2, 3]]);
});

test('committed publication changes offer deployment, dismissal sends nothing, and retry survives editing targets', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const state = mockDeployment(t, { enabled: false, targets: deployTargets });
  await open('/admin');
  await click('#approve-site-1');
  assert.equal(select('#deployment-toast'), null);
  state.enabled = true;
  state.changed = false;
  await click('#approve-site-1');
  assert.equal(select('#deployment-toast'), null);
  state.changed = true;
  await click('#approve-site-1');
  await click('#dismiss-deploy');
  assert.equal(state.dispatches.length, 0);
  await click('#approve-site-1');
  state.deliver = () => [200, { results: [
    { id: 1, name: 'Pages', ok: true, httpStatus: 200 },
    { id: 2, name: 'Mirror', ok: false, httpStatus: 502, code: 'HTTP_ERROR' },
  ] }];
  await click('#confirm-deploy');
  assert.match(select('#deployment-toast li').textContent, /Mirror.*#2.*502/);
  await click('a[href="/admin/settings"]');
  assert.ok(select('#retry-deploy'));
  await click('#remove-webhook-2');
  await click('#confirm-remove-webhook');
  await submit('#webhook-form', { name: 'New destination', url: 'https://publish.test/' });
  assert.deepEqual([...document.querySelectorAll('#settings-toasts .rs-toast-container-bottom-end .rs-message[role=status]')]
    .map(toast => toast.textContent), [messages('en').webhookRemoved, messages('en').webhookSaved]);
  assert.ok(select('#retry-deploy'));
  state.deliver = null;
  await click('#retry-deploy');
  assert.deepEqual(state.dispatches, [[1, 2], [1, 3]]);
  assert.equal(select('#deployment-toast h2').textContent, messages('en').deploySuccess);
  await click('#logout');
  assert.equal(select('#deployment-toast'), null);
});

test('the result toast expires independently of the deployment confirmation', async t => {
  mockDeployment(t, { enabled: true, targets: [{ id: 1, name: 'Build' }] });
  await open('/admin');
  let expire;
  const original = window.setTimeout.bind(window);
  t.mock.method(window, 'setTimeout', (fn, ms, ...args) => {
    if (ms !== 5000) return original(fn, ms, ...args);
    expire = fn;
    return 0;
  });
  await click('#approve-site-1');
  assert.equal(select('.toast-stack #moderation-result').textContent, 'Approved 1 link.');
  assert.ok(select('.toast-stack #confirm-deploy'));
  await act(() => expire());
  assert.equal(select('#moderation-result'), null);
  assert.ok(select('#confirm-deploy'));
});

test('a moderation change during an older delivery preserves its confirmation and the earlier outcome', async t => {
  const delivery = Promise.withResolvers();
  const state = mockDeployment(t, { enabled: true, targets: deployTargets, deliver: () => delivery.promise });
  await open('/admin');
  await click('#deploy-now');
  await click('#approve-site-1');
  await act(async () => delivery.resolve([200, { results: [{ id: 1, name: 'Pages', ok: false, code: 'TIMEOUT', httpStatus: null }] }]));
  assert.ok(select('#retry-deploy'));
  assert.match(select('#deployment-toast').textContent, /Timed out/);
  state.deliver = null;
  await click('#retry-deploy');
  assert.ok(select('#confirm-deploy'));
  assert.equal(select('#deployment-toast [role=status]').textContent, messages('en').deploySuccess);
  await click('#confirm-deploy');
  assert.equal(state.dispatches.length, 3);
  assert.equal(select('#confirm-deploy'), null);
});

test('webhook writes recover after an overlapping configuration failure and failed delivery can be dismissed while refresh is pending', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const write = Promise.withResolvers();
  const state = mockDeployment(t, { enabled: true, targets: deployTargets, writeTarget: () => write.promise });
  await open('/admin/settings');
  await click('#edit-webhook-1');
  await submit('#webhook-form', { name: 'Renamed' });
  state.readTargets = () => { throw new Error('offline'); };
  state.deliver = () => { throw new Error('lost response'); };
  await click('#deploy-now');
  assert.equal(select('#deploy-now').disabled, true);
  assert.ok(select('#webhook-settings [role=alert]'));
  state.readTargets = null;
  await act(async () => write.resolve([200, state.targets[0]]));
  assert.match(select('.webhook-list').textContent, /Renamed/);
  const delayed = Promise.withResolvers();
  state.readTargets = () => delayed.promise;
  await click('#retry-deploy');
  assert.equal(select('#dismiss-deploy').disabled, false);
  await click('#dismiss-deploy');
  assert.equal(select('#deployment-toast'), null);
  await act(async () => delayed.resolve([200, state.targets]));
});
