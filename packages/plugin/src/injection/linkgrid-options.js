'use strict';

const ARG_TAG = '__blogroll_parse_args';
const GRID_OPENING = /^(\{%-?\s*)(?:linkgrid|lg)(?=\s|-?%\}|$)/;

function registerArgumentTag(hexo) {
  hexo.extend.tag.unregister(ARG_TAG);
  // A block tag also makes Hexo reject unterminated opening tags.
  hexo.extend.tag.register(ARG_TAG, args => JSON.stringify(args), {ends: true});
  return () => hexo.extend.tag.unregister(ARG_TAG);
}

async function parseGridArguments(hexo, text) {
  if (typeof text !== 'string' || !GRID_OPENING.test(text)) {
    throw new Error('Expected a linkgrid or lg opening tag');
  }

  const opening = text.replace(GRID_OPENING, (_, prefix) => prefix + ARG_TAG);
  const result = await hexo.extend.tag.render(opening + '{% end' + ARG_TAG + ' %}');
  return JSON.parse(result);
}

function formatGridOpening(name, args) {
  const escapes = {'\\': '\\\\', '\n': '\\n', '\r': '\\r', '\t': '\\t'};
  const quote = value => '"' + value.replace(/[\\\n\r\t]/g, char => escapes[char]) + '"';
  // Adjacent quoted tokens form one Hexo argument and avoid escaped quotes
  // that its Markdown preprocessor cannot track correctly.
  const formatted = args.map(value => value === '' ? '" "' : value.split('"').map(quote).join("'\"'"));
  return '{% ' + name + (formatted.length ? ' ' + formatted.join(' ') : '') + ' %}';
}

function resolveLinkgridOptions({delimiter = '|', comment = '%'} = {}) {
  if (typeof delimiter !== 'string' || delimiter.length === 0) {
    throw new TypeError('linkgrid delimiter must be a non-empty string');
  }
  if (/[\r\n]/.test(delimiter) || ['{{', '{%', '{#'].some(value => delimiter.includes(value))) {
    throw new TypeError('linkgrid delimiter cannot contain line breaks or template opening delimiters');
  }
  if (typeof comment !== 'string') {
    throw new TypeError('linkgrid comment must be a string');
  }
  return {delimiter, comment};
}

module.exports = {registerArgumentTag, parseGridArguments, formatGridOpening, resolveLinkgridOptions};
