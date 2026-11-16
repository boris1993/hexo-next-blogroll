/* global hexo */
'use strict';

const Util = require('@next-theme/utils');
const resolveConfig = require('./src/config/config');
const registerFilter = require('./src/injection/register-filter');
const LinkSource = require('./src/sources/link-source');

const util = new Util(hexo, __dirname);

let currentConfig = resolveConfig();
let unregisterFilter;

hexo.extend.filter.register('theme_inject', () => {
  currentConfig = resolveConfig(util.defaultConfigFile('blogroll', 'default.yml'));

  // Remove the already registered one.
  // When running `hexo generate --watch` or `hexo server`,
  // Hexo will re-run the theme_inject hook each time you update the post content,
  // causing the plugin be registered multiple times.
  unregisterFilter?.();
  unregisterFilter = undefined;

  if (currentConfig.enable) {
    unregisterFilter = registerFilter(hexo, currentConfig, new LinkSource());
  }
});

// Clean the cached blogroll page and regenerate.
// Hexo only generates the content when
// - the page has no rendered content
// - Markdown content updated
// - the cache in the database is cleared after hexo clean
// - called $unset on the content by a plugin
// Priority 5 makes this hook registers between Hexo initialization (0) and rendering (10).
hexo.extend.filter.register('before_generate', async () => {
  if (!currentConfig.enable) {
    return;
  }

  const source = `${currentConfig.blogrollPage}/index.md`;
  const page = hexo.model('Page').findOne({source});
  if (page) {
    await page.update({
      $unset: {
        content: true,
        excerpt: true,
        more: true,
      },
    });
  }
}, 5);
