function initBlogrollClient(encodeAttribute, formatLinkgridRow) {
  'use strict';

  if (window.blogrollCaptcha) {
    return;
  }

  const widgets = new Map();
  const LINE_BREAK = /[\r\n\u2028\u2029]/;
  let sdkLoadFailed = false;
  let sdkLoading = false;

  function getMessages(form) {
    return JSON.parse(form.dataset.blogrollI18n);
  }

  function normalizeHttpsUrl(value) {
    if (!/^https:\/\//i.test(value)) return;

    try {
      const url = new URL(value);
      if (url.hostname && !url.username && !url.password) return url.href;
    } catch {
      // The URL is invalid.
    }
  }

  function validateFields(inputs, options, messages) {
    const {delimiter} = options;
    const normalized = {};
    for (const input of inputs) {
      const raw = input.value;
      const value = raw.trim();
      if (raw.includes(delimiter)) return messages.delimiter.replace('%s', () => delimiter);

      if (input.type === 'url') {
        const url = normalizeHttpsUrl(value);
        if (LINE_BREAK.test(raw) || !url) return messages.invalidUrl;
        normalized[input.name] = url;
      } else {
        if (!value || LINE_BREAK.test(raw) || [...value].length > 20) return messages.invalidText;
        normalized[input.name] = value;
      }
    }

    const {siteName, siteUrl, siteDescription, faviconUrl} = normalized;
    try {
      formatLinkgridRow([siteName, siteUrl, siteDescription, faviconUrl], options, encodeAttribute);
    } catch {
      return messages.linkgridFormat;
    }
  }

  async function getErrorMessage(response, messages) {
    try {
      const body = await response.json();
      const code = body?.error?.code;
      if (Object.hasOwn(messages.errors, code)) return messages.errors[code];
    } catch {
      // The upstream service may send a non-JSON error page.
    }
    return messages.failed;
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
    for (const [form, {id}] of widgets) {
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
      let submitting = false;

      const updateButton = () => {
        const allValid = inputs.every(input => input.value.trim() !== '' && input.validity.valid);
        submitButton.disabled = submitting || !allValid || !captchaPassed || !window.blogrollCaptcha.getToken(form);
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
        widgets.set(form, {id, invalidateCaptcha});

        form.addEventListener('input', updateButton);
        form.addEventListener('change', updateButton);
        form.addEventListener('submit', async event => {
          event.preventDefault();
          if (submitting) return;

          submitting = true;
          updateButton();
          const submissionMessages = messages.submission;
          const options = {
            delimiter: form.dataset.blogrollDelimiter || '|',
            comment: form.dataset.blogrollComment ?? '%',
          };
          let result;
          try {
            result = validateFields(inputs, options, submissionMessages);
            if (!result) {
              const turnstileToken = captchaPassed && window.blogrollCaptcha.getToken(form);
              if (!turnstileToken) {
                result = submissionMessages.errors.INVALID_TURNSTILE;
              } else {
                const fields = Object.fromEntries(inputs.map(input => [input.name, input.value.trim()]));
                const response = await window.fetch(new URL('/api/v1/submit', form.dataset.serverUrl), {
                  method: 'POST',
                  headers: {'Content-Type': 'application/json'},
                  body: JSON.stringify({...fields, turnstileToken}),
                  credentials: 'omit',
                  redirect: 'error',
                });
                if (response.status === 201) {
                  form.reset();
                  result = submissionMessages.success;
                } else {
                  result = await getErrorMessage(response, submissionMessages);
                }
              }
            }
          } catch {
            result = submissionMessages.networkError;
          } finally {
            submitting = false;
            window.blogrollCaptcha.reset(form);
          }

          if (form.isConnected) window.alert(result);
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
      const id = widgets.get(form)?.id;
      if (id == null || !form.isConnected || window.turnstile.isExpired(id)) {
        return '';
      }

      return window.turnstile.getResponse(id);
    },
    reset(form) {
      const widget = widgets.get(form);
      if (!widget || !form.isConnected) {
        return;
      }

      form.querySelector('[data-blogroll-turnstile-status]').hidden = true;
      widget.invalidateCaptcha();
      window.turnstile.reset(widget.id);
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
}
