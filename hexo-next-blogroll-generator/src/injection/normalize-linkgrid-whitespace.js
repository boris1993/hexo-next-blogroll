'use strict';

const scanLinkgrids = require('./scan-linkgrids');

function normalizeLinkgridWhitespace(content) {
  if (typeof content !== 'string') {
    throw new TypeError('Page content must be a string');
  }
  if (!content.includes('{%-') && !content.includes('-%}')) return content;

  const edits = [];
  for (const grid of scanLinkgrids(content).grids) {
    if (!grid.closing || grid.error) continue;
    for (const tag of [grid.opening, grid.closing]) {
      const trimLeft = tag.text.startsWith('{%-');
      const trimRight = tag.text.endsWith('-%}');
      if (!trimLeft && !trimRight) continue;

      const before = content.slice(0, tag.start);
      const after = content.slice(tag.end);
      edits.push({
        start: trimLeft ? before.trimEnd().length : tag.start,
        end: trimRight ? content.length - after.trimStart().length : tag.end,
        text: tag.text.replace(/^\{%-/, '{%').replace(/-%\}$/, '%}'),
      });
    }
  }

  // Adjacent controls may consume the same whitespace; emit each tag once.
  let result = '';
  let cursor = 0;
  for (const edit of edits.sort((left, right) => left.start - right.start)) {
    result += content.slice(cursor, Math.max(cursor, edit.start)) + edit.text;
    cursor = Math.max(cursor, edit.end);
  }
  return result + content.slice(cursor);
}

module.exports = normalizeLinkgridWhitespace;
