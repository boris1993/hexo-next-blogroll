(() => {
  'use strict';

  if (window.blogrollCaptcha) {
    return;
  }

  const widgets = new Map();
  let sdkLoadFailed = false;
  let sdkLoading = false;

  function getMessages(form) {
    return JSON.parse(form.dataset.blogrollI18n);
  }

  function showLoadFailure() {
    for (const form of document.querySelectorAll('[data-blogroll-form]')) {
      const messages = getMessages(form);
      const status = form.querySelector('[data-blogroll-turnstile-status]');
      status.textContent = messages.captchaLoadFailed;
      status.hidden = false;
      form.querySelector('[data-blogroll-submit]').disabled = true;
    }
  }

  function loadSDK() {
    if (sdkLoading || sdkLoadFailed) return;
    sdkLoading = true;
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=onBlogrollTurnstileLoad';
    script.async = true;
    script.defer = true;
    script.addEventListener('error', () => window.blogrollCaptcha.failLoad(), {once: true});
    document.head.appendChild(script);
  }

  function init() {
    if (!window.turnstile || sdkLoading) {
      if (!document.querySelector('[data-blogroll-form]')) return;
      if (sdkLoadFailed) {
        showLoadFailure();
      } else {
        loadSDK();
      }

      return;
    }

    // Remove widgets belonging to pages replaced by PJAX.
    for (const [form, id] of widgets) {
      if (!form.isConnected) {
        window.turnstile.remove(id);
        widgets.delete(form);
      }
    }

    for (const form of document.querySelectorAll('[data-blogroll-form]')) {
      if (widgets.has(form)) {
        continue;
      }

      const container = form.querySelector('[data-blogroll-turnstile]');
      const status = form.querySelector('[data-blogroll-turnstile-status]');
      const messages = getMessages(form);

      const submitButton = form.querySelector('[data-blogroll-submit]');
      const inputs = [
        'siteName',
        'siteDescription',
        'siteUrl',
        'faviconUrl',
      ].map(name => form.elements.namedItem(name));

      let captchaPassed = false;

      const updateButton = () => {
        const allValid = inputs.every(input => input.value.trim() !== '' && input.validity.valid);
        submitButton.disabled = !allValid || !captchaPassed || !window.blogrollCaptcha.getToken(form);
      };

      const invalidateCaptcha = () => {
        captchaPassed = false;
        submitButton.disabled = true;
      };

      const show = message => {
        status.textContent = message;
        status.hidden = false;
      };

      try {
        let turnstileLang;
        switch (form.lang) {
          case 'zh-hans':
            turnstileLang = 'zh-cn';
            break;
          case 'zh-hant':
            turnstileLang = 'zh-tw';
            break;
          case 'en':
            turnstileLang = 'en';
            break;
          default:
            turnstileLang = 'en';
        }

        const id = window.turnstile.render(container, {
          sitekey: container.dataset.sitekey,
          action: 'blogroll_submit',
          size: 'normal',
          language: turnstileLang,
          'response-field-name': 'turnstileToken',
          retry: 'auto',
          'retry-interval': 8000,
          'refresh-expired': 'auto',
          'refresh-timeout': 'auto',
          callback: token => {
            captchaPassed = Boolean(token);
            updateButton();
          },
          'expired-callback': invalidateCaptcha,
          'timeout-callback': invalidateCaptcha,
          'unsupported-callback': invalidateCaptcha,

          'error-callback': code => {
            invalidateCaptcha();
            console.warn(messages.turnstileError, code);
            return true;
          },
        });
        widgets.set(form, id);

        form.addEventListener('input', updateButton);
        form.addEventListener('change', updateButton);
        form.addEventListener('submit', event => {
          // TODO handle the form submit
          event.preventDefault();
        });

        updateButton();

        status.hidden = true;
      } catch (error) {
        show(messages.captchaInitFailed);
        console.error(messages.turnstileInitFailed, error);
      }
    }
  }

  window.blogrollCaptcha = {
    getToken(form) {
      const id = widgets.get(form);
      if (id == null || !form.isConnected || window.turnstile.isExpired(id)) {
        return '';
      }

      return window.turnstile.getResponse(id);
    },
    reset(form) {
      const id = widgets.get(form);
      if (id == null || !form.isConnected) {
        return;
      }

      form.querySelector('[data-blogroll-turnstile-status]').hidden = true;
      form.querySelector('[data-blogroll-submit]').disabled = true;
      window.turnstile.reset(id);
    },
    failLoad() {
      sdkLoading = false;
      sdkLoadFailed = true;
      showLoadFailure();
    },
  };

  window.onBlogrollTurnstileLoad = () => {
    sdkLoading = false;
    sdkLoadFailed = false;
    init();
  };
  document.addEventListener('pjax:success', init);

  if (window.turnstile) {
    sdkLoading = true;
    window.turnstile.ready(window.onBlogrollTurnstileLoad);
  } else {
    init();
  }
})();
