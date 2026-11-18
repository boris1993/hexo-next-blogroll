'use strict';

const renderForm = require('./render-form');

const TAG_NAME = 'blogroll_submit_form';

function registerTag(hexo, config) {
  // Replace the previous registered tag on each generation cycle
  hexo.extend.tag.unregister(TAG_NAME);

  const renderedContexts = new WeakSet();

  const handler = config.enable ?
    function renderSubmitForm() {
      if (renderedContexts.has(this)) {
        throw new Error(`Only one {% ${TAG_NAME} %} is allowed per page ${this.source ?? '(unknown source)'}`);
      }

      renderedContexts.add(this);

      return renderForm({
        serverURL: config.serverURL,
        lang: config.lang,
        turnstileSiteKey: config.turnstileSiteKey,
      });
    } :
    () => '';

  hexo.extend.tag.register(TAG_NAME, handler);
}

module.exports = registerTag;
