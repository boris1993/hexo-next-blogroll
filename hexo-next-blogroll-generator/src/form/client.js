(() => {
  'use strict';

  if (window.blogrollCaptcha) {
    return;
  }

  const widgets = new Map();
  let sdkLoadFailed = false;

  function showLoadFailure() {
    for (const form of document.querySelectorAll('[data-blogroll-form]')) {
      const status = document.querySelector('[data-blogroll-turnstile-status]');
      status.textContent = '验证码加载失败，请检查网络后刷新页面。';
      status.hidden = false;
      form.querySelector('[data-blogroll-submit]').disabled = true;
    }
  }

  function init() {
    if (!window.turnstile) {
      if (sdkLoadFailed) {
        showLoadFailure();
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
        const id = window.turnstile.render(container, {
          sitekey: container.dataset.sitekey,
          action: 'blogroll_submit',
          size: 'normal',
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
            console.warn('[blogroll] Turnstile error:', code);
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
        show('验证码初始化失败，请刷新页面。');
        console.error('Failed to initialize Turnstile', error);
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
      sdkLoadFailed = true;
      showLoadFailure();
    },
  };

  window.onBlogrollTurnstileLoad = () => {
    sdkLoadFailed = false;
    init();
  };
  document.addEventListener('pjax:success', init);

  if (window.turnstile) {
    window.turnstile.ready(window.onBlogrollTurnstileLoad);
  }
})();
