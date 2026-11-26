'use strict';

const createTranslator = require('../i18n');
const {encodeAttribute} = require('../helpers');
const {resolveLinkgridOptions} = require('../injection/linkgrid-options');

function renderForm({serverURL, lang, turnstileSiteKey, linkgridOptions}) {
  const t = createTranslator(lang);
  const clientMessages = {
    captchaLoadFailed: t('captcha.loadFailed'),
    captchaInitFailed: t('captcha.initFailed'),
    // Preserve the placeholder for browser console formatting.
    turnstileError: t('logs.turnstileError', '%s'),
    turnstileInitFailed: t('logs.turnstileInitFailed'),
    submission: {
      success: t('submission.success'),
      failed: t('submission.failed'),
      networkError: t('submission.networkError'),
      invalidText: t('submission.invalidText'),
      invalidUrl: t('submission.invalidUrl'),
      delimiter: t('submission.delimiter', '%s'),
      linkgridFormat: t('submission.linkgridFormat'),
      errors: {
        INVALID_FIELD: t('submission.invalidField'),
        INVALID_TURNSTILE: t('submission.invalidTurnstile'),
        TURNSTILE_UNAVAILABLE: t('submission.turnstileUnavailable'),
        SITE_URL_EXISTS: t('submission.duplicate'),
        RATE_LIMITED: t('submission.rateLimited'),
      },
    },
  };
  const {delimiter, comment} = resolveLinkgridOptions(linkgridOptions);

  return `
<form data-blogroll-form
      class="blogroll-form"
      method="post"
      lang="${encodeAttribute(lang)}"
      data-server-url="${encodeAttribute(serverURL)}"
      data-blogroll-delimiter="${encodeAttribute(delimiter)}"
      data-blogroll-comment="${encodeAttribute(comment)}"
      data-blogroll-i18n="${encodeAttribute(JSON.stringify(clientMessages))}"
      aria-label="${encodeAttribute(t('form.title'))}"
>
    <h2>${encodeAttribute(t('form.title'))}</h2>
    <div class="blogroll-form__fields">
        <p class="blogroll-form__field">
            <label>
                <span>${encodeAttribute(t('form.siteName'))}</span>
                <input type="text" name="siteName" required>
            </label>
        </p>
        <p class="blogroll-form__field">
            <label>
                <span>${encodeAttribute(t('form.siteDescription'))}</span>
                <input type="text" name="siteDescription" required>
            </label>
        </p>
        <p class="blogroll-form__field">
            <label>
                <span>${encodeAttribute(t('form.siteUrl'))}</span>
                <input type="url"
                       name="siteUrl"
                       placeholder="https://example.com/"
                       required>
            </label>
        </p>
        <p class="blogroll-form__field">
            <label>
                <span>${encodeAttribute(t('form.faviconUrl'))}</span>
                <input type="url"
                       name="faviconUrl"
                       placeholder="https://example.com/favicon.ico"
                       required>
            </label>
        </p>
    </div>

    <div class="blogroll-form__actions">
        <div class="blogroll-form__captcha">
            <div data-blogroll-turnstile data-sitekey="${encodeAttribute(turnstileSiteKey)}"></div>
            <p data-blogroll-turnstile-status role="status" aria-live="polite">${encodeAttribute(t('captcha.loading'))}</p>
        </div>

        <button type="submit" data-blogroll-submit disabled>${encodeAttribute(t('form.submit'))}</button>
    </div>

    <p data-blogroll-status role="status" aria-live="polite"></p>
    <noscript>
        <p>${encodeAttribute(t('form.enableJavaScript'))}</p>
    </noscript>
</form>
  `;
}

module.exports = renderForm;
