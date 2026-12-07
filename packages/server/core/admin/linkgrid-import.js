'use strict';

import renderLinkGrid from 'hexo-theme-next/scripts/tags/link-grid.js';
import lexer from 'nunjucks/src/lexer.js';
import { parseFragment } from 'parse5';
import { HttpError } from '../http.js';
import { normalizeSiteField } from '../site-fields.js';

const closing = { linkgrid: 'endlinkgrid', lg: 'endlg' };
const invalidGrid = () => new HttpError(400, 'INVALID_LINKGRID', 'Paste complete linkgrid or lg blocks.');

function invalidRow(line, cause) {
  const error = new HttpError(400, 'INVALID_IMPORT_ROW', cause?.message ?? 'Use plain text and URLs.', cause?.field);
  error.line = line;
  return error;
}

function readTag(nextToken) {
  let token = nextToken();
  while (token?.type === lexer.TOKEN_WHITESPACE) token = nextToken();
  if (token?.type !== lexer.TOKEN_SYMBOL) throw invalidGrid();
  const name = token.value;
  const args = [];
  let argument = '';
  // Match Hexo's tag argument grouping over the Nunjucks lexer without rendering a template.
  while ((token = nextToken())) {
    if ([lexer.TOKEN_WHITESPACE, lexer.TOKEN_BLOCK_END].includes(token.type)) {
      if (argument) args.push(argument.trim());
      argument = '';
      if (token.type === lexer.TOKEN_BLOCK_END) return { name, args };
    } else {
      if (typeof token.value !== 'string') throw invalidGrid();
      argument += token.value;
    }
  }
  throw invalidGrid();
}

const children = node => node.childNodes.filter(child => child.nodeName !== '#text' || child.value.trim());
const attribute = (node, name) => node.attrs.find(attr => attr.name === name)?.value;
const harmlessTextErrors = new Set(['invalid-first-character-of-tag-name', 'unknown-named-character-reference']);

function plainText(node, html) {
  const { startTag, endTag } = node.sourceCodeLocation ?? {};
  if (!startTag || !endTag || node.childNodes.some(child => child.nodeName !== '#text')) return false;
  // The HTML parser can silently discard unmatched closing tags.
  return !/<(?:\/?[a-z]|[!?])/i.test(html.slice(startTag.endOffset, endTag.startOffset));
}

function readRow(args, row, line, blogUrl) {
  // NexT owns field splitting, comment handling and defaults. Parse its output
  // into inert nodes, accepting only the stock row structure and plain text.
  const html = renderLinkGrid(args, row);
  const fragment = parseFragment(html, {
    sourceCodeLocationInfo: true,
    onParseError: ({ code }) => {
      if (!harmlessTextErrors.has(code)) throw invalidRow(line);
    },
  });
  const [grid, ...extra] = children(fragment);
  if (extra.length || grid?.tagName !== 'div' || attribute(grid, 'class') !== 'link-grid') throw invalidRow(line);
  const rows = children(grid);
  if (!rows.length) return null;
  const [entry] = rows;
  if (rows.length !== 1 || entry.tagName !== 'div' || attribute(entry, 'class') !== 'link-grid-container') {
    throw invalidRow(line);
  }
  const fields = children(entry);
  const [image, name, description, link] = fields;
  if (fields.map(field => field.tagName).join(' ') !== 'object p p a'
    || image.attrs.some(attr => !['class', 'data', 'type'].includes(attr.name)) || image.childNodes.length
    || name.attrs.length || description.attrs.length || !plainText(name, html) || !plainText(description, html)
    || link.attrs.length !== 1 || link.childNodes.length) throw invalidRow(line);

  const imageSource = attribute(image, 'data');
  let faviconUrl = imageSource;
  if (blogUrl && imageSource && !/^[a-z][a-z0-9+.-]*:/i.test(imageSource) && !/[\r\n\u2028\u2029]/u.test(imageSource)) {
    faviconUrl = URL.parse(imageSource, blogUrl)?.href;
  }
  const fieldsByName = {
    siteName: name.childNodes.map(node => node.value).join(''),
    siteDescription: description.childNodes.map(node => node.value).join(''),
    siteUrl: attribute(link, 'href'),
    faviconUrl,
  };
  try {
    return Object.fromEntries(Object.entries(fieldsByName).map(([key, value]) => [key, normalizeSiteField(key, value)]));
  } catch (error) {
    if (!(error instanceof HttpError)) throw error;
    throw invalidRow(line, error);
  }
}

export function parseLinkgridImport(body) {
  const { source, blogUrl: base } = body ?? {};
  if (typeof source !== 'string' || !source.trim() || source.includes('\0') || !source.isWellFormed()) throw invalidGrid();
  let blogUrl;
  if (base !== undefined && base !== '') {
    try {
      blogUrl = normalizeSiteField('siteUrl', base);
    } catch (error) {
      if (!(error instanceof HttpError)) throw error;
      throw new HttpError(400, 'INVALID_BLOG_URL', 'Enter an HTTPS blog URL without credentials.', 'blogUrl');
    }
  }

  const sites = [];
  const seen = new Set();
  const tokens = lexer.lex(source.replace(/\r\n?/g, '\n'));
  function nextToken() {
    try {
      return tokens.nextToken();
    } catch {
      throw invalidGrid();
    }
  }
  let block;
  let token;
  while ((token = nextToken())) {
    if (token.type === lexer.TOKEN_BLOCK_START) {
      const { name, args } = readTag(nextToken);
      if (!block && Object.hasOwn(closing, name) && args.length <= 3 && args[1] !== ''
        && !/[\r\n]/.test(args[1] ?? '')) {
        block = { end: closing[name], args, offset: sites.length };
      } else if (name === block?.end && !args.length && sites.length > block.offset) {
        block = undefined;
      } else {
        throw invalidGrid();
      }
      continue;
    }
    if (token.type !== lexer.TOKEN_DATA) throw invalidGrid();
    if (!token.value.trim()) continue;
    if (!block) throw invalidGrid();
    for (const [index, row] of token.value.split('\n').entries()) {
      if (!row.trim()) continue;
      const line = token.lineno + index + 1;
      const site = readRow(block.args, row, line, blogUrl);
      if (!site) continue;
      if (seen.has(site.siteUrl)) {
        const error = new HttpError(409, 'SITE_URL_EXISTS', 'This site URL appears more than once.', 'siteUrl');
        error.line = line;
        throw error;
      }
      seen.add(site.siteUrl);
      sites.push(site);
    }
  }
  if (block || !sites.length) throw invalidGrid();
  return sites;
}
