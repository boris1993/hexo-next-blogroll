'use strict';

const {parseFragment} = require('parse5');

function findGrid(node) {
  if (['code', 'pre', 'template'].includes(node.tagName)) return null;

  if (node.attrs?.some(attribute =>
    attribute.name === 'class' && attribute.value.split(/\s+/).includes('link-grid'))) {
    return node;
  }

  for (const child of node.childNodes ?? []) {
    const grid = findGrid(child);
    if (grid) return grid;
  }

  return null;
}

function getGridLocation(html, missingMessage) {
  const root = parseFragment(html, {sourceCodeLocationInfo: true});
  const grid = findGrid(root);
  if (!grid) throw new Error(missingMessage);

  const location = grid.sourceCodeLocation;
  if (!location?.startTag || !location.endTag) {
    throw new Error('Rendered linkgrid must have explicit opening and closing tags');
  }

  return location;
}

function appendLinkgridItems(content, generatedHTML) {
  if (typeof content !== 'string') {
    throw new TypeError('Page content must be a string');
  }
  if (typeof generatedHTML !== 'string') {
    throw new TypeError('Generated linkgrid HTML must be a string');
  }

  const target = getGridLocation(content, 'Couldn\'t find rendered linkgrid on the page');
  const generated = getGridLocation(generatedHTML, 'Couldn\'t find generated linkgrid HTML');
  const items = generatedHTML.slice(generated.startTag.endOffset, generated.endTag.startOffset);
  const offset = target.endTag.startOffset;

  // Use source offsets to preserve all HTML outside the insertion.
  return content.slice(0, offset) + items + content.slice(offset);
}

module.exports = appendLinkgridItems;
