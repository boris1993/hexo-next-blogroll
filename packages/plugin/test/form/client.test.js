'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {Script} = require('node:vm');
const {JSDOM} = require('jsdom');
const renderForm = require('../../src/form/render-form');
const {encodeAttribute} = require('../../src/helpers');
const formatLinkgridRow = require('../../src/injection/format-linkgrid-row');

const filename = require.resolve('../../src/form/client.js');
const client = new Script(`(${fs.readFileSync(filename, 'utf8')})(${encodeAttribute}, ${formatLinkgridRow});`, {filename});
const sdkSelector = 'script[src^="https://challenges.cloudflare.com/turnstile/v0/api.js"]';
const config = {
  serverURL: 'https://api.example.com',
  turnstileSiteKey: '1x00000000000000000000AA',
};

function markup(lang = 'en') {
  return renderForm({...config, lang});
}

function createDOM(t, html = '') {
  const dom = new JSDOM(html, {runScripts: 'outside-only'});
  t.after(() => dom.window.close());
  return dom;
}

function navigate(dom, html) {
  dom.window.document.body.innerHTML = html;
  dom.window.document.dispatchEvent(new dom.window.Event('pjax:success'));
}

function createSDK(t) {
  const options = new Map();
  const tokens = new Map();
  const expired = new Set();
  let serial = 0;
  const api = {
    ready: t.mock.fn(callback => callback()),
    render: t.mock.fn((container, parameters) => {
      const id = String(++serial);
      options.set(id, parameters);
      return id;
    }),
    remove: t.mock.fn(id => tokens.delete(id)),
    getResponse: id => tokens.get(id) || '',
    isExpired: id => expired.has(id),
    reset: t.mock.fn(id => {tokens.delete(id); expired.delete(id);}),
  };
  return {api, options, tokens, expired};
}

function fillForm(dom, form) {
  for (const [name, value] of Object.entries({
    siteName: 'Example',
    siteDescription: 'Description',
    siteUrl: 'https://example.com/',
    faviconUrl: 'https://example.com/icon.ico',
  })) form.elements.namedItem(name).value = value;
  form.dispatchEvent(new dom.window.Event('input', {bubbles: true}));
}

function createSubmission(t, {lang = 'en', delimiter, comment, fetch} = {}) {
  const dom = createDOM(t, renderForm({...config, lang, linkgridOptions: {delimiter, comment}}));
  const sdk = createSDK(t);
  dom.window.turnstile = sdk.api;
  dom.window.fetch = t.mock.fn(fetch);
  dom.window.alert = t.mock.fn();
  client.runInContext(dom.getInternalVMContext());
  const form = dom.window.document.querySelector('form');
  fillForm(dom, form);
  const verify = () => {
    sdk.tokens.set('1', 'public-token');
    sdk.options.get('1').callback('public-token');
  };
  verify();

  const submit = () => {
    const event = new dom.window.Event('submit', {cancelable: true});
    form.dispatchEvent(event);
    assert.equal(event.defaultPrevented, true);
  };
  return {
    dom, form, sdk, submit, verify,
    input: name => form.elements.namedItem(name),
    settle: () => new Promise(resolve => setImmediate(resolve)),
    confirmResult(expected) {
      assert.deepEqual([...dom.window.alert.mock.calls.at(-1).arguments], [expected]);
      assert.deepEqual([...sdk.api.reset.mock.calls.at(-1).arguments], ['1']);
      assert.equal(form.querySelector('button').disabled, true);
    },
  };
}

test('does not request the SDK on pages without a form', t => {
  const dom = createDOM(t, '<p>Article</p>');
  client.runInContext(dom.getInternalVMContext());
  navigate(dom, '<p>Another article</p>');
  assert.equal(dom.window.document.querySelectorAll(sdkSelector).length, 0);
});

test('requests one explicit SDK script when a form first appears', t => {
  const dom = createDOM(t, markup());
  client.runInContext(dom.getInternalVMContext());
  const script = dom.window.document.querySelector(sdkSelector);
  assert.ok(script);
  assert.equal(script.parentNode, dom.window.document.head);
  assert.equal(new URL(script.src).searchParams.get('render'), 'explicit');
  assert.equal(new URL(script.src).searchParams.get('onload'), 'onBlogrollTurnstileLoad');
  assert.equal(script.async, true);
  assert.equal(script.defer, true);

  dom.window.document.dispatchEvent(new dom.window.Event('pjax:success'));
  dom.window.document.dispatchEvent(new dom.window.Event('pjax:success'));
  client.runInContext(dom.getInternalVMContext());
  assert.equal(dom.window.document.querySelectorAll(sdkSelector).length, 1);
  assert.equal(dom.window.document.querySelector('button').disabled, true);
});

test('loads on PJAX entry and reuses the request after navigating away during loading', t => {
  const dom = createDOM(t);
  client.runInContext(dom.getInternalVMContext());
  navigate(dom, markup());
  const script = dom.window.document.querySelector(sdkSelector);

  navigate(dom, '<p>Article</p>');
  const sdk = createSDK(t);
  dom.window.turnstile = sdk.api;
  dom.window.onBlogrollTurnstileLoad();
  assert.equal(sdk.api.render.mock.callCount(), 0);

  navigate(dom, markup('zh-hant'));
  const form = dom.window.document.querySelector('form');
  assert.equal(dom.window.document.querySelector(sdkSelector), script);
  assert.equal(dom.window.document.querySelectorAll(sdkSelector).length, 1);
  assert.equal(sdk.api.render.mock.callCount(), 1);
  assert.equal(sdk.api.render.mock.calls[0].arguments[0], form.querySelector('[data-blogroll-turnstile]'));
  assert.equal(sdk.options.get('1').language, 'zh-tw');
  assert.equal(form.querySelector('[data-blogroll-turnstile-status]').hidden, true);
});

test('reuses an already available SDK and removes widgets on PJAX navigation', t => {
  const dom = createDOM(t, markup());
  const sdk = createSDK(t);
  dom.window.turnstile = sdk.api;
  client.runInContext(dom.getInternalVMContext());
  const originalForm = dom.window.document.querySelector('form');

  assert.equal(sdk.api.ready.mock.callCount(), 1);
  assert.equal(sdk.api.render.mock.callCount(), 1);
  assert.equal(dom.window.document.querySelectorAll(sdkSelector).length, 0);

  navigate(dom, '<p>Article</p>');
  assert.equal(sdk.api.remove.mock.callCount(), 1);
  assert.equal(sdk.api.remove.mock.calls[0].arguments[0], '1');
  assert.equal(dom.window.blogrollCaptcha.getToken(originalForm), '');

  navigate(dom, markup());
  assert.equal(sdk.api.render.mock.callCount(), 2);
  assert.equal(dom.window.document.querySelectorAll(sdkSelector).length, 0);
});

test('waits for an existing SDK to become ready without injecting another script', t => {
  const dom = createDOM(t, markup());
  const sdk = createSDK(t);
  let ready;
  sdk.api.ready = t.mock.fn(callback => {ready = callback;});
  dom.window.turnstile = sdk.api;
  client.runInContext(dom.getInternalVMContext());
  dom.window.document.dispatchEvent(new dom.window.Event('pjax:success'));

  assert.equal(sdk.api.render.mock.callCount(), 0);
  assert.equal(dom.window.document.querySelectorAll(sdkSelector).length, 0);
  ready();
  assert.equal(sdk.api.render.mock.callCount(), 1);
});

test('keeps SDK load failures localized across PJAX without repeated requests', t => {
  const dom = createDOM(t, markup());
  client.runInContext(dom.getInternalVMContext());
  const script = dom.window.document.querySelector(sdkSelector);
  script.dispatchEvent(new dom.window.Event('error'));
  assert.equal(
    dom.window.document.querySelector('[data-blogroll-turnstile-status]').textContent,
    require('../../src/i18n/en.json').captcha.loadFailed,
  );

  for (const lang of ['zh-hans', 'zh-hant', 'en']) {
    navigate(dom, markup(lang));
    const form = dom.window.document.querySelector('form');
    const status = form.querySelector('[data-blogroll-turnstile-status]');
    assert.equal(status.textContent, require('../../src/i18n/' + lang + '.json').captcha.loadFailed, lang);
    assert.equal(status.hidden, false);
    assert.equal(form.querySelector('button').disabled, true);
    assert.equal(dom.window.document.querySelectorAll(sdkSelector).length, 1);
  }

  const sdk = createSDK(t);
  dom.window.turnstile = sdk.api;
  dom.window.onBlogrollTurnstileLoad();
  assert.equal(sdk.api.render.mock.callCount(), 1);
  assert.equal(dom.window.document.querySelector('[data-blogroll-turnstile-status]').hidden, true);
});

test('keeps validation and captcha state correct after lazy SDK initialization', t => {
  const dom = createDOM(t, markup());
  client.runInContext(dom.getInternalVMContext());
  const sdk = createSDK(t);
  dom.window.turnstile = sdk.api;
  dom.window.onBlogrollTurnstileLoad();
  dom.window.onBlogrollTurnstileLoad();
  assert.equal(sdk.api.render.mock.callCount(), 1);

  const form = dom.window.document.querySelector('form');
  const button = form.querySelector('button');
  const callback = sdk.options.get('1');
  fillForm(dom, form);
  assert.equal(button.disabled, true);

  sdk.tokens.set('1', 'token-1');
  callback.callback('token-1');
  assert.equal(button.disabled, false);

  form.elements.namedItem('siteUrl').value = 'invalid-url';
  form.dispatchEvent(new dom.window.Event('input', {bubbles: true}));
  assert.equal(button.disabled, true);
  fillForm(dom, form);
  assert.equal(button.disabled, false);

  sdk.expired.add('1');
  callback['expired-callback']();
  assert.equal(button.disabled, true);
  sdk.expired.delete('1');
  sdk.tokens.set('1', 'token-2');
  callback.callback('token-2');
  assert.equal(button.disabled, false);

  dom.window.blogrollCaptcha.reset(form);
  form.dispatchEvent(new dom.window.Event('input'));
  assert.equal(button.disabled, true);
});

test('submits the exact public JSON payload once and clears fields only after 201', async t => {
  const response = Promise.withResolvers();
  const {dom, form, input, submit, settle, confirmResult} = createSubmission(t, {
    fetch: () => response.promise,
  });
  const siteName = '🌍'.repeat(20);
  const siteDescription = '🌍'.repeat(100);
  const faviconUrl = 'https://example.com/'.padEnd(2048, 'a');
  input('siteName').value = ` ${siteName} `;
  input('siteDescription').value = ` ${siteDescription} `;
  input('siteUrl').value = 'HTTPS://EXAMPLE.COM/Blog';
  input('faviconUrl').value = faviconUrl;
  submit();
  assert.equal(form.querySelector('button').disabled, true);
  assert.equal(input('siteUrl').value, 'HTTPS://EXAMPLE.COM/Blog');
  submit();
  assert.equal(dom.window.fetch.mock.callCount(), 1);
  const [url, options] = dom.window.fetch.mock.calls[0].arguments;
  assert.equal(url.href, 'https://api.example.com/api/v1/submit');
  assert.deepEqual({...options, headers: {...options.headers}}, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({
      siteName,
      siteDescription,
      siteUrl: 'HTTPS://EXAMPLE.COM/Blog',
      faviconUrl,
      turnstileToken: 'public-token',
    }),
    credentials: 'omit',
    redirect: 'error',
  });

  response.resolve(Response.json({status: 'pending'}, {status: 201}));
  await settle();
  confirmResult(require('../../src/i18n/en.json').submission.success);
  for (const element of form.querySelectorAll('input')) assert.equal(element.value, '');
});

for (const [label, lang, fetch, message] of [
  ['duplicate', 'zh-hant', () => Response.json({error: {code: 'SITE_URL_EXISTS'}}, {status: 409}), 'duplicate'],
  ['network failure', 'zh-hans', () => Promise.reject(new TypeError('Failed to fetch')), 'networkError'],
  ['failed verification', 'zh-hans', () => Response.json({error: {code: 'INVALID_TURNSTILE'}}, {status: 400}), 'invalidTurnstile'],
  ['unavailable verification', 'en', () => Response.json({error: {code: 'TURNSTILE_UNAVAILABLE'}}, {status: 503}), 'turnstileUnavailable'],
  ['throttling', 'en', () => Response.json({error: {code: 'RATE_LIMITED'}}, {status: 429}), 'rateLimited'],
  ['unexpected HTTP success', 'en', () => Response.json({}, {status: 200}), 'failed'],
  ['non-JSON error response', 'en', () => new Response('<html>unavailable</html>', {status: 502}), 'failed'],
  ['unknown API code', 'zh-hans', () => Response.json({error: {code: 'INTERNAL_ERROR', message: 'private detail'}}, {status: 500}), 'failed'],
  ['unknown field', 'zh-hant', () => Response.json({error: {code: 'REQUIRED', field: 'privateField', message: 'private detail'}}, {status: 400}), 'failed'],
  ['missing length limit', 'en', () => Response.json({error: {code: 'TOO_LONG', field: 'siteName', message: 'private detail'}}, {status: 400}), 'failed'],
]) {
  test('keeps fields and resets Turnstile after ' + label, async t => {
    const {dom, form, input, submit, verify, settle, confirmResult} = createSubmission(t, {lang, fetch});
    submit();
    await settle();

    confirmResult(require('../../src/i18n/' + lang + '.json').submission[message]);
    assert.equal(dom.window.fetch.mock.callCount(), 1);
    assert.equal(input('siteName').value, 'Example');
    assert.equal(input('siteDescription').value, 'Description');
    assert.equal(input('siteUrl').value, 'https://example.com/');
    assert.equal(input('faviconUrl').value, 'https://example.com/icon.ico');
    verify();
    assert.equal(form.querySelector('button').disabled, false);
  });
}

for (const rawDelimiter of ['::', undefined]) {
  test('rejects the ' + (rawDelimiter ? 'configured delimiter' : 'fallback pipe') + ' in each site field', async t => {
    const {dom, form, input, submit, verify, settle, confirmResult, sdk} = createSubmission(t, {delimiter: rawDelimiter});
    if (!rawDelimiter) delete form.dataset.blogrollDelimiter;
    const delimiter = rawDelimiter ?? '|';
    for (const name of ['siteName', 'siteDescription', 'siteUrl', 'faviconUrl']) {
      fillForm(dom, form);
      verify();
      input(name).value += delimiter;
      submit();
      await settle();
      confirmResult(require('../../src/i18n/en.json').submission.delimiter.replace('%s', delimiter));
      assert.ok(input(name).value.endsWith(delimiter));
    }
    assert.equal(dom.window.fetch.mock.callCount(), 0);
    assert.equal(sdk.api.reset.mock.callCount(), 4);
  });
}

for (const [name, value, delimiter, comment] of [
  ['siteUrl', 'https://example.com/中文', '%', '#'],
  ['siteName', "Alice's Blog", ';', '#'],
  ['siteName', '#Alice', ';', '#'],
  ['siteName', '&Alice', '|', '&'],
]) {
  test('rejects a site that NexT could not render: ' + value, async t => {
    const {dom, input, submit, settle, confirmResult} = createSubmission(t, {delimiter, comment});
    input(name).value = value;
    submit();
    await settle();
    confirmResult(require('../../src/i18n/en.json').submission.linkgridFormat);
    assert.equal(dom.window.fetch.mock.callCount(), 0);
    assert.equal(input(name).value, value);
  });
}

for (const [name, value, expected] of [
  ['siteName', '', 'Site name is required.'],
  ['siteName', '🌍'.repeat(21), 'Site name can be up to 20 characters long.'],
  ['siteDescription', '🌍'.repeat(101), 'Site description can be up to 100 characters long.'],
  ['siteName', 'One\u2028Two', 'Site name must fit on a single line.'],
  ['siteDescription', '\uDFFF', 'Site description contains an invalid character. Remove it and try again.'],
  ['siteUrl', 'http://example.com/', 'Site URL must be an HTTPS address without a username or password.'],
  ['siteUrl', 'https://[bad/', 'Site URL must be an HTTPS address without a username or password.'],
  ['faviconUrl', 'https://user:password@example.com/icon.ico', 'Favicon URL must be an HTTPS address without a username or password.'],
  ['faviconUrl', 'https://example.com/\u2029icon.ico', 'Favicon URL must fit on a single line.'],
  ['faviconUrl', 'https://example.com/' + '中'.repeat(226), 'Favicon URL is too long. Use an address of up to 2048 bytes.'],
]) {
  test('blocks invalid ' + name + ' before sending (' + expected + ')', async t => {
    const {dom, input, submit, settle, confirmResult} = createSubmission(t);
    input(name).value = value;
    submit();
    await settle();
    confirmResult(expected);
    assert.equal(dom.window.fetch.mock.callCount(), 0);
  });
}

for (const [lang, expected] of [
  ['en', 'Site description can be up to 100 characters long.'],
  ['zh-hans', '网站简介最多可输入 100 个字符。'],
  ['zh-hant', '網站簡介最多可輸入 100 個字元。'],
]) {
  test('agrees on browser and API field errors in ' + lang, async t => {
    const {dom, input, submit, verify, settle, confirmResult} = createSubmission(t, {
      lang,
      fetch: async () => Response.json({
        error: {code: 'TOO_LONG', field: 'siteDescription', params: {max: 100}, message: 'private detail'},
      }, {status: 400}),
    });
    input('siteDescription').value = '🌍'.repeat(101);
    submit();
    await settle();
    confirmResult(expected);
    assert.equal(dom.window.fetch.mock.callCount(), 0);

    input('siteDescription').value = 'Description';
    verify();
    submit();
    await settle();
    confirmResult(expected);
    assert.equal(dom.window.fetch.mock.callCount(), 1);
    assert.equal(input('siteDescription').value, 'Description');
  });
}

for (const [error, expected] of [
  [{code: 'INVALID_TYPE', field: 'siteName'}, 'Site name must be text.'],
  [{code: 'INVALID_FORMAT', field: 'siteName'}, 'Check the format of “Site name”.'],
  [{code: 'TOO_SHORT', field: 'siteName', params: {min: 2}}, 'Site name must be at least 2 characters long.'],
  [{code: 'OUT_OF_RANGE', field: 'siteName', params: {min: 1, max: 20}}, 'Site name must be between 1 and 20.'],
  [{code: 'TOO_MANY_BYTES', field: 'siteUrl', params: {max: 2048}}, 'Site URL is too long. Use an address of up to 2048 bytes.'],
]) {
  test('shows localized API validation code ' + error.code, async t => {
    const {submit, settle, confirmResult} = createSubmission(t, {
      fetch: async () => Response.json({error}, {status: 400}),
    });
    submit();
    await settle();
    confirmResult(expected);
  });
}

test('resets an expired token without sending it', async t => {
  const {dom, sdk, submit, settle, confirmResult} = createSubmission(t);
  sdk.expired.add('1');
  submit();
  await settle();
  confirmResult(require('../../src/i18n/en.json').submission.invalidTurnstile);
  assert.equal(dom.window.fetch.mock.callCount(), 0);
});
