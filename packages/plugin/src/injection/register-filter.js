'use strict';

const {renderLinkgridItems} = require('./render-linkgrid-items');
const scanLinkgrids = require('./scan-linkgrids');
const {registerArgumentTag, parseGridArguments, formatGridOpening, resolveLinkgridOptions} = require('./linkgrid-options');
const normalizeLinkgridWhitespace = require('./normalize-linkgrid-whitespace');

function registerFilter(hexo, config, linkSource) {
  const expectedSource = `${config.blogrollPage}/index.md`;
  const unregisterArgumentTag = registerArgumentTag(hexo);

  async function filter(data) {
    const source = String(data.source ?? '').replaceAll('\\', '/');
    if (source !== expectedSource) return data;

    data._blogrollGridOptions = undefined;
    // Normalize authored delimiters before inserting data that may contain Markdown characters.
    let content = normalizeLinkgridWhitespace(data.content);
    const {grids, markers} = scanLinkgrids(content);
    if (markers.length > 1) {
      throw new Error(`Only one {% generate_linkgrid %} is allowed per page ${source}`);
    }

    if (markers.length === 1) {
      let marker = markers[0];
      let options;
      try {
        for (let grid = marker.grid; grid; grid = grid.parent) {
          if (grid.error) throw new Error(grid.error);
          if (!grid.closing) throw new Error('Unclosed ' + grid.name + ' block containing {% generate_linkgrid %}');
        }
        const args = marker.grid ? await parseGridArguments(hexo, marker.grid.opening.text) : [];
        options = resolveLinkgridOptions({delimiter: args[1], comment: args[2]});
        if (marker.grid && /\\["']/.test(marker.grid.opening.text)) {
          const {opening, name} = marker.grid;
          content = content.slice(0, opening.start) + formatGridOpening(name, args) + content.slice(opening.end);
          marker = scanLinkgrids(content).markers[0];
        }
      } catch (error) {
        throw new Error('Invalid grid on ' + source + ': ' + error.message, {cause: error});
      }

      const links = await linkSource.getBlogrollLinks();
      data._blogrollGridOptions = options;
      const newline = data.content.includes('\r\n') ? '\r\n' : '\n';
      const items = renderLinkgridItems(hexo, links, options).replaceAll('\n', newline);
      const {start, end} = marker;

      // Splice by position to preserve examples and literal replacement tokens.
      data.content = content.slice(0, start) + items + content.slice(end);
      data._blogrollGenerated = true;
    } else {
      // An unterminated argument can absorb a standalone marker into the opening tag.
      const markerLine = /^[ \t]*\{%[ \t]*generate_linkgrid[ \t]*%\}[ \t]*\r?$/m;
      for (const grid of grids) {
        if (!markerLine.test(grid.opening.text)) continue;
        try {
          await parseGridArguments(hexo, grid.opening.text);
        } catch (error) {
          throw new Error('Invalid grid on ' + source + ': ' + error.message, {cause: error});
        }
      }

      const [grid] = grids;
      if (grids.length === 1 && grid.closing && !grid.error && content.includes('blogroll_submit_form')) {
        try {
          const [, delimiter, comment] = await parseGridArguments(hexo, grid.opening.text);
          data._blogrollGridOptions = resolveLinkgridOptions({delimiter, comment});
        } catch {
          // A form without a recognizable target grid uses NexT's defaults.
        }
      }
      data.content = content;
    }

    return data;
  }

  hexo.extend.filter.register('before_post_render', filter);
  return () => {
    hexo.extend.filter.unregister('before_post_render', filter);
    unregisterArgumentTag();
  };
}

module.exports = registerFilter;
