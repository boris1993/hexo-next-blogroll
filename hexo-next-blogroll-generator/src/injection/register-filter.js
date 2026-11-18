'use strict';

const {renderLinkgridItems} = require('./render-linkgrid-items');
const appendLinkgridItems = require('./append-linkgrid-items');
const normalizeLinkgridWhitespace = require('./normalize-linkgrid-whitespace');

function registerFilter(hexo, config, linkSource) {
  const expectedSource = `${config.blogrollPage}/index.md`;

  function isTargetPage(data) {
    const source = String(data.source ?? '').replaceAll('\\', '/');
    return source === expectedSource;
  }

  function normalizeFilter(data) {
    if (isTargetPage(data)) data.content = normalizeLinkgridWhitespace(data.content);
    return data;
  }

  async function injectFilter(data) {
    if (!isTargetPage(data)) return data;

    const links = await linkSource.getBlogrollLinks();
    const renderedItems = renderLinkgridItems(hexo, links);
    const generatedHTML = await hexo.extend.tag.render(
      '{% linkgrid %}\n' + renderedItems + '\n{% endlinkgrid %}',
      data,
    );

    data.content = appendLinkgridItems(data.content, generatedHTML);
    data._blogrollGenerated = true;
    return data;
  }

  hexo.extend.filter.register('before_post_render', normalizeFilter);
  // Insert before Hexo's external-link and excerpt filters (default priority 10).
  hexo.extend.filter.register('after_post_render', injectFilter, 5);
  return () => {
    hexo.extend.filter.unregister('before_post_render', normalizeFilter);
    hexo.extend.filter.unregister('after_post_render', injectFilter);
  };
}

module.exports = registerFilter;
