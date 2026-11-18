'use strict';

const findLinkgridBlock = require('./find-linkgrid-block');

function normalizeLinkgridWhitespace(content) {
  if (typeof content !== 'string') {
    throw new TypeError('Page content must be a string');
  }

  // Ordinary pages need no source parsing.
  if (!content.includes('{%-') && !content.includes('-%}')) return content;

  const block = findLinkgridBlock(content);
  if (!block) return content;

  const {start, end, openingTag, body, closingTag} = block;
  if (!openingTag.includes('-') && !closingTag.includes('-')) return content;

  // Keep this workaround isolated from HTML injection: Hexo misreads a leading "-".
  const opening = openingTag.replace(/^\{%-/, '{%').replace(/-%\}$/, '%}');
  const closing = closingTag.replace(/^\{%-/, '{%').replace(/-%\}$/, '%}');
  const prefix = openingTag.startsWith('{%-') ? content.slice(0, start).trimEnd() : content.slice(0, start);
  const suffix = closingTag.endsWith('-%}') ? content.slice(end).trimStart() : content.slice(end);
  let normalizedBody = body;
  if (openingTag.endsWith('-%}')) normalizedBody = normalizedBody.trimStart();
  if (closingTag.startsWith('{%-')) normalizedBody = normalizedBody.trimEnd();

  return prefix + opening + normalizedBody + closing + suffix;
}

module.exports = normalizeLinkgridWhitespace;
