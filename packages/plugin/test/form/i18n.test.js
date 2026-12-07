'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {Script} = require('node:vm');
const {JSDOM} = require('jsdom');
const renderForm = require('../../src/form/render-form');
const {encodeAttribute} = require('../../src/helpers');
const formatLinkgridRow = require('../../src/injection/format-linkgrid-row');

const locales = {
  'zh-hans': {
    text: require('../../src/i18n/zh-hans.json'),
    widget: 'zh-cn',
  },
  'zh-hant': {
    text: require('../../src/i18n/zh-hant.json'),
    widget: 'zh-tw',
  },
  en: {
    text: require('../../src/i18n/en.json'),
    widget: 'en',
  },
};

const config = {
  serverURL: 'https://api.example.com',
  turnstileSiteKey: '1x00000000000000000000AA',
};

const filename = require.resolve('../../src/form/client.js');
const client = new Script(`(${fs.readFileSync(filename, 'utf8')})(${encodeAttribute}, ${formatLinkgridRow});`, {filename});

function createDOM(t, lang, options = {}) {
  const dom = new JSDOM(renderForm({...config, lang}), options);
  t.after(() => dom.window.close());
  return dom;
}

for (const [lang, {text, widget}] of Object.entries(locales)) {
  test('renders translated form content and client messages for ' + lang, t => {
    const dom = createDOM(t, lang);
    const form = dom.window.document.querySelector('form');

    assert.equal(form.lang, lang);
    assert.equal(form.getAttribute('aria-label'), text.form.title);
    assert.equal(form.querySelector('h2').textContent, text.form.title);

    assert.deepEqual(
      [...form.querySelectorAll('label span')].map(node => node.textContent),
      ['siteName', 'siteDescription', 'siteUrl', 'faviconUrl']
        .map(key => text.form[key]),
    );

    assert.equal(form.querySelector('button').textContent, text.form.submit);

    assert.equal(
      form.querySelector('[data-blogroll-turnstile-status]').textContent,
      text.captcha.loading,
    );

    assert.equal(
      form.querySelector('noscript p').textContent,
      text.form.enableJavaScript,
    );

    assert.deepEqual(JSON.parse(form.dataset.blogrollI18n), {
      captchaLoadFailed: text.captcha.loadFailed,
      captchaInitFailed: text.captcha.initFailed,
      turnstileError: text.logs.turnstileError,
      turnstileInitFailed: text.logs.turnstileInitFailed,
      submission: {
        success: text.submission.success,
        failed: text.submission.failed,
        networkError: text.submission.networkError,
        delimiter: text.submission.delimiter,
        linkgridFormat: text.submission.linkgridFormat,
        fields: {
          siteName: text.form.siteName,
          siteDescription: text.form.siteDescription,
          siteUrl: text.form.siteUrl,
          faviconUrl: text.form.faviconUrl,
          turnstileToken: text.submission.verification,
        },
        errors: {
          REQUIRED: text.submission.required,
          INVALID_TYPE: text.submission.invalidType,
          INVALID_UNICODE: text.submission.invalidUnicode,
          LINE_BREAK: text.submission.lineBreak,
          INVALID_FORMAT: text.submission.invalidFormat,
          INVALID_HTTPS_URL: text.submission.invalidHttpsUrl,
          TOO_SHORT: text.submission.tooShort,
          TOO_LONG: text.submission.tooLong,
          TOO_MANY_BYTES: text.submission.tooManyBytes,
          OUT_OF_RANGE: text.submission.outOfRange,
          INVALID_TURNSTILE: text.submission.invalidTurnstile,
          TURNSTILE_UNAVAILABLE: text.submission.turnstileUnavailable,
          SITE_URL_EXISTS: text.submission.duplicate,
          RATE_LIMITED: text.submission.rateLimited,
        },
      },
    });
  });

  test('configures the widget and browser warning for ' + lang, t => {
    const dom = createDOM(t, lang, {runScripts: 'outside-only'});
    const warnings = [];
    let options;

    dom.window.console.warn = (...args) => warnings.push(args);
    dom.window.turnstile = {
      ready(callback) {
        callback();
      },
      render(container, parameters) {
        options = parameters;
        return 'widget-1';
      },
    };

    client.runInContext(dom.getInternalVMContext());

    assert.equal(options.language, widget);

    options['error-callback']('110200');

    assert.deepEqual(warnings, [
      [text.logs.turnstileError, '110200'],
    ]);
  });

  test('shows localized initialization failure and browser error for ' + lang, t => {
    const dom = createDOM(t, lang, {runScripts: 'outside-only'});
    const failure = new Error('Simulated widget initialization failure');
    const errors = [];

    dom.window.console.error = (...args) => errors.push(args);
    dom.window.turnstile = {
      ready(callback) {
        callback();
      },
      render() {
        throw failure;
      },
    };

    client.runInContext(dom.getInternalVMContext());

    const status = dom.window.document.querySelector(
      '[data-blogroll-turnstile-status]',
    );

    assert.equal(status.textContent, text.captcha.initFailed);
    assert.equal(status.hidden, false);
    assert.deepEqual(errors, [
      [text.logs.turnstileInitFailed, failure],
    ]);
  });
}
