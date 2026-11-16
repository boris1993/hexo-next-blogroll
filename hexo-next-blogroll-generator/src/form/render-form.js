'use strict';

const {encodeAttribute} = require('../helpers');

function renderForm({serverURL, turnstileSiteKey}) {
  const normalizedServerURL = encodeAttribute(serverURL);

  return `
<form class="blogroll-form"
      aria-label="友链申请"
      data-blogroll-form
      data-server-url="${normalizedServerURL}"
      method="post"
>
    <h2>友链申请</h2>
    <div class="blogroll-form__fields">
        <p class="blogroll-form__field">
            <label>
                <span>网站名称</span>
                <input type="text" name="siteName" required>
            </label>
        </p>
        <p class="blogroll-form__field">
            <label>
                <span>网站简介</span>
                <input type="text" name="siteDescription" required>
            </label>
        </p>
        <p class="blogroll-form__field">
            <label>
                <span>网站地址</span>
                <input type="url"
                       name="siteUrl"
                       placeholder="https://example.com/"
                       required>
            </label>
        </p>
        <p class="blogroll-form__field">
            <label>
                <span>Favicon 地址</span>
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
            <p data-blogroll-turnstile-status role="status" aria-live="polite">正在加载验证组件。</p>
        </div>

        <button type="submit" data-blogroll-submit disabled>提交申请</button>
    </div>

    <p data-blogroll-status role="status" aria-live="polite"></p>
    <noscript>
        <p>请启用 JavaScript 后提交友链申请。</p>
    </noscript>
</form>
  `;
}

module.exports = renderForm;
