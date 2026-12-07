'use strict';

import lexer from 'nunjucks/src/lexer.js';
import { HttpError } from '../http.js';

const closing = { linkgrid: 'endlinkgrid', lg: 'endlg' };
const invalidGrid = () => new HttpError(400, 'INVALID_LINKGRID', 'Paste complete linkgrid or lg blocks.');

function invalidRow(line, message, field) {
  const error = new HttpError(400, 'INVALID_IMPORT_ROW', message, field);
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

function readRow([, delimiter = '|', comment = '%'], row, line) {
  // Use NexT's delimited row format but leave rendering defaults to the theme.
  const fields = row.split(delimiter).map(field => field.trim());
  const [siteName, siteUrl, siteDescription = '', faviconUrl = ''] = fields;
  if (siteName[0] === comment) return null;
  if (!siteName || !siteUrl || fields.length > 4) {
    throw invalidRow(line, 'Enter a name and site URL, followed by an optional description and favicon.');
  }
  if (/[\u2028\u2029]/u.test(siteName + siteDescription)) throw invalidRow(line, 'Use a single line for the name and description.');
  for (const [key, value] of [['siteUrl', siteUrl], ['faviconUrl', faviconUrl]]) {
    if (Buffer.byteLength(value) > 2048) throw invalidRow(line, 'The field exceeds 2048 bytes.', key);
  }
  return { siteName, siteUrl, siteDescription, faviconUrl };
}

export function parseLinkgridImport(body) {
  const { source } = body ?? {};
  if (typeof source !== 'string' || !source.trim() || source.includes('\0') || !source.isWellFormed()) throw invalidGrid();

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
      if (name === 'generate_linkgrid' && !args.length) continue;
      if (!block && Object.hasOwn(closing, name) && args.length <= 3 && args[1] !== ''
        && !/[\r\n]/.test(args[1] ?? '')) {
        block = { end: closing[name], args, rows: new Map() };
      } else if (name === block?.end && !args.length) {
        for (const [line, row] of block.rows) {
          if (!row.trim()) continue;
          const site = readRow(block.args, row, line);
          if (!site) continue;
          if (seen.has(site.siteUrl)) {
            const error = new HttpError(409, 'SITE_URL_EXISTS', 'This site URL appears more than once.', 'siteUrl');
            error.line = line;
            throw error;
          }
          seen.add(site.siteUrl);
          sites.push(site);
        }
        block = undefined;
      } else {
        throw invalidGrid();
      }
      continue;
    }
    if (token.type !== lexer.TOKEN_DATA) throw invalidGrid();
    if (!block) {
      if (token.value.trim()) throw invalidGrid();
      continue;
    }
    for (const [index, row] of token.value.split('\n').entries()) {
      const line = token.lineno + index + 1;
      // An ignored generator tag can split the lexer's data token mid-line.
      block.rows.set(line, (block.rows.get(line) ?? '') + row);
    }
  }
  if (block || !sites.length) throw invalidGrid();
  return sites;
}
