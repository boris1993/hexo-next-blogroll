/* global hexo */
'use strict';

const path = require('node:path');
const {parse: parseFrontMatter} = require('hexo-front-matter');
const Util = require('@next-theme/utils');
const resolveConfig = require('./src/config/config');
const registerFilter = require('./src/injection/register-filter');
const registerGeneratorTag = require('./src/injection/register-tag');
const registerTag = require('./src/form/register-tag');
const {encodeAttribute} = require('./src/helpers');
const formatLinkgridRow = require('./src/injection/format-linkgrid-row');
const LinkSource = require('./src/sources/link-source');
const scanTemplateTags = require('./src/injection/scan-template-tags');

hexo.model('Page').schema.add({
  _blogrollGenerated: {
    type: Boolean,
    default: false,
  },
});

const util = new Util(hexo, __dirname);

let currentConfig = resolveConfig();
let unregisterFilter;

hexo.extend.filter.register('theme_inject', (injects) => {
  currentConfig = resolveConfig(util.defaultConfigFile('blogroll', 'default.yml'));

  registerTag(hexo, currentConfig);
  registerGeneratorTag(hexo);

  // Remove the already registered one.
  // When running `hexo generate --watch` or `hexo server`,
  // Hexo will re-run the theme_inject hook each time you update the post content,
  // causing the plugin be registered multiple times.
  unregisterFilter?.();
  unregisterFilter = undefined;

  if (currentConfig.enable) {
    injects.style.push(path.join(__dirname, 'src/form/form.styl'));
    injects.bodyEnd.raw(
      'blogroll-form-client',
      `
<script>(${util.getFileContent('src/form/client.js')})(${encodeAttribute}, ${formatLinkgridRow});</script>
      `,
    );
    unregisterFilter = registerFilter(hexo, currentConfig, new LinkSource(currentConfig.serverURL));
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
  const formTag = /^\{%-?\s*blogroll_submit_form\b/;
  const generatorTag = /^\{%[ \t]*generate_linkgrid[ \t]*%\}$/;
  const blogrollPageSource = currentConfig.enable ? `${currentConfig.blogrollPage}/index.md` : null;

  for (const page of hexo.model('Page').toArray()) {
    const isBlogrollPage = page.source === blogrollPageSource;
    const content = page._content ?? '';
    let needsRefresh = page._blogrollGenerated === true;

    // Skip source scanning for pages without either plugin tag.
    if (!needsRefresh && (content.includes('blogroll_submit_form') ||
        (isBlogrollPage && content.includes('generate_linkgrid')))) {
      for (const tag of scanTemplateTags(content)) {
        if (formTag.test(tag.text) || (isBlogrollPage && generatorTag.test(tag.text))) {
          needsRefresh = true;
          break;
        }
      }
    }
    if (!needsRefresh) continue;

    const frontMatter = parseFrontMatter(page.raw);
    await page.update({
      content: {$unset: true},
      excerpt: Object.hasOwn(frontMatter, 'excerpt') ? frontMatter.excerpt : {$unset: true},
      more: {$unset: true},
      _blogrollGenerated: false,
    });
  }
}, 5);
