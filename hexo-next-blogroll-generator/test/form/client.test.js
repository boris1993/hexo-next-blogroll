'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {JSDOM} = require('jsdom');
const renderForm = require('../../src/form/render-form');

const client = fs.readFileSync(require.resolve('../../src/form/client.js'), 'utf8');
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

test('does not request the SDK on pages without a form', t => {
  const dom = createDOM(t, '<p>Article</p>');
  dom.window.eval(client);
  navigate(dom, '<p>Another article</p>');
  assert.equal(dom.window.document.querySelectorAll(sdkSelector).length, 0);
});

test('requests one explicit SDK script when a form first appears', t => {
  const dom = createDOM(t, markup());
  dom.window.eval(client);
  const script = dom.window.document.querySelector(sdkSelector);
  assert.ok(script);
  assert.equal(script.parentNode, dom.window.document.head);
  assert.equal(new URL(script.src).searchParams.get('render'), 'explicit');
  assert.equal(new URL(script.src).searchParams.get('onload'), 'onBlogrollTurnstileLoad');
  assert.equal(script.async, true);
  assert.equal(script.defer, true);

  dom.window.document.dispatchEvent(new dom.window.Event('pjax:success'));
  dom.window.document.dispatchEvent(new dom.window.Event('pjax:success'));
  dom.window.eval(client);
  assert.equal(dom.window.document.querySelectorAll(sdkSelector).length, 1);
  assert.equal(dom.window.document.querySelector('button').disabled, true);
});

test('loads on PJAX entry and reuses the request after navigating away during loading', t => {
  const dom = createDOM(t);
  dom.window.eval(client);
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
  dom.window.eval(client);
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
  dom.window.eval(client);
  dom.window.document.dispatchEvent(new dom.window.Event('pjax:success'));

  assert.equal(sdk.api.render.mock.callCount(), 0);
  assert.equal(dom.window.document.querySelectorAll(sdkSelector).length, 0);
  ready();
  assert.equal(sdk.api.render.mock.callCount(), 1);
});

test('keeps SDK load failures localized across PJAX without repeated requests', t => {
  const dom = createDOM(t, markup());
  dom.window.eval(client);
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
  dom.window.eval(client);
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
