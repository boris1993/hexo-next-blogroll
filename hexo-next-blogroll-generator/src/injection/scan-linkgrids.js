'use strict';

const scanTemplateTags = require('./scan-template-tags');

const GRID_TAG = /^\{%-?\s*(linkgrid|lg|endlinkgrid|endlg)(?=\s|-?%\}|$)/;
const CLOSING_TAG = /^\{%-?\s*end(linkgrid|lg)\s*-?%\}$/;
const GENERATE_TAG = /^\{%[ \t]*generate_linkgrid[ \t]*%\}$/;

function scanLinkgrids(content) {
  const grids = [];
  const markers = [];
  const stack = [];
  for (const tag of scanTemplateTags(content)) {
    if (GENERATE_TAG.test(tag.text)) {
      markers.push({...tag, grid: stack.at(-1)});
      continue;
    }

    const name = tag.text.match(GRID_TAG)?.[1];
    if (!name) continue;
    if (name === 'linkgrid' || name === 'lg') {
      const grid = {name, opening: tag, parent: stack.at(-1)};
      grids.push(grid);
      stack.push(grid);
    } else if (stack.length > 0) {
      const grid = stack.pop();
      if (name === 'end' + grid.name && CLOSING_TAG.test(tag.text)) {
        grid.closing = tag;
      } else {
        const error = 'Expected {% end' + grid.name + ' %}, found ' + tag.text;
        grid.error = error;
        // A malformed child also invalidates the enclosing grid.
        for (const parent of stack) parent.error = error;
      }
    }
  }

  return {grids, markers};
}

module.exports = scanLinkgrids;
