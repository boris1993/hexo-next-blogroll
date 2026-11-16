'use strict';

const {
  renderLinkgridItems,
  appendLinkgridItems,
} = require('./render-linkgrid-items');

function registerFilter(hexo, config, linkSource) {
  const expectedSource = `${config.blogrollPage}/index.md`;

  async function filter(data) {
    const source = String(data.source ?? '').replaceAll('\\', '/');
    if (source !== expectedSource) {
      return data;
    }

    const links = await linkSource.getBlogrollLinks();
    const renderedItems = renderLinkgridItems(hexo, links);

    data.content = appendLinkgridItems(data.content, renderedItems);
    data._blogrollGenerated = true;
    return data;
  }

  hexo.extend.filter.register('before_post_render', filter);
  return () => {
    hexo.extend.filter.unregister('before_post_render', filter);
  };
}

module.exports = registerFilter;
