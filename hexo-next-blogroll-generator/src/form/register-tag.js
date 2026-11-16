'use strict';

const renderForm = require('./render-form');

const TAG_NAME = 'blogroll_submit_form';

function registerTag(hexo, config) {
  // Replace the previous registered tag on each generation cycle
  hexo.extend.tag.unregister(TAG_NAME);

  const handler = config.enable ?
    () => renderForm({
      serverURL: config.serverURL,
      turnstileSiteKey: config.turnstileSiteKey,
    }) :
    () => '';

  hexo.extend.tag.register(TAG_NAME, handler);
}

module.exports = registerTag;
