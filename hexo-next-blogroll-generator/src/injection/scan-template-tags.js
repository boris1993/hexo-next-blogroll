'use strict';

const CONTENT_TOKEN = /<!--|\{#|\{\{|\{%|<code\b[^>]*>|^[ \t]{0,3}(?<fence>`{3,}|~{3,})[^\r\n]*(?:\r?\n|$)|(?<codeSpan>`+)/gim;
const RAW_TAG = /^\{%-?\s*(raw|verbatim)\s*-?%\}$/i;

function afterDelimiter(content, start, delimiter) {
  const end = content.indexOf(delimiter, start);
  return end === -1 ? content.length : end + delimiter.length;
}

function afterTemplate(content, start, delimiter) {
  let quote;

  for (let index = start; index < content.length; index++) {
    const char = content[index];
    if (quote) {
      if (char === '\\') index++;
      else if (char === quote) quote = undefined;
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (content.startsWith(delimiter, index)) {
      return index + delimiter.length;
    }
  }

  return content.length;
}

function afterRawBlock(content, start, name) {
  const tags = new RegExp('\\{%-?\\s*(end)?' + name + '\\s*-?%\\}', 'gi');
  tags.lastIndex = start;
  let depth = 1;
  let match;

  while ((match = tags.exec(content))) {
    depth += match[1] ? -1 : 1;
    if (depth === 0) return tags.lastIndex;
  }

  return content.length;
}

function afterCodeSpan(content, start, length) {
  const endings = /`+|\r?\n[ \t]*\r?\n/g;
  endings.lastIndex = start;
  let match;

  while ((match = endings.exec(content))) {
    if (match[0][0] !== '`') break;
    if (match[0].length === length) return endings.lastIndex;
  }

  // An unmatched backtick run is ordinary Markdown text.
  return start;
}

function afterFence(content, start, fence) {
  const closing = new RegExp(
    '^ {0,3}' + fence[0] + '{' + fence.length + ',}[ \\t]*(?:\\r?\\n|$)',
    'gm',
  );
  closing.lastIndex = start;
  return closing.exec(content) ? closing.lastIndex : content.length;
}

function* scanTemplateTags(content) {
  if (typeof content !== 'string') throw new TypeError('Page content must be a string');
  const tokens = new RegExp(CONTENT_TOKEN.source, CONTENT_TOKEN.flags);
  let match;

  while ((match = tokens.exec(content))) {
    const start = match.index;
    const end = tokens.lastIndex;

    if (match[0] === '<!--') {
      tokens.lastIndex = afterDelimiter(content, end, '-->');
    } else if (match[0] === '{#') {
      tokens.lastIndex = afterDelimiter(content, end, '#}');
    } else if (match[0] === '{{') {
      tokens.lastIndex = afterTemplate(content, end, '}}');
    } else if (match[0].startsWith('<')) {
      const closing = /<\/code\s*>/gi;
      closing.lastIndex = end;
      tokens.lastIndex = closing.exec(content) ? closing.lastIndex : content.length;
    } else if (match.groups.fence) {
      const fence = match.groups.fence;
      const openingEnd = start + match[0].indexOf(fence) + fence.length;
      const info = content.slice(openingEnd, end);
      tokens.lastIndex = fence[0] === '`' && info.includes('`') ?
        afterCodeSpan(content, openingEnd, fence.length) :
        afterFence(content, end, fence);
    } else if (match.groups.codeSpan) {
      if (content[start - 1] !== '\\') {
        tokens.lastIndex = afterCodeSpan(content, end, match.groups.codeSpan.length);
      }
    } else {
      const tagEnd = afterTemplate(content, end, '%}');
      const text = content.slice(start, tagEnd);
      const raw = text.match(RAW_TAG);
      tokens.lastIndex = raw ? afterRawBlock(content, tagEnd, raw[1].toLowerCase()) : tagEnd;
      if (!raw) yield {start, end: tagEnd, text};
    }
  }
}

module.exports = scanTemplateTags;
