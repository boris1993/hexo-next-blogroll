'use strict';

import lexer from 'nunjucks/src/lexer.js';
import { HttpError, invalidField, requiredText } from '../http.js';

const closing = { linkgrid: 'endlinkgrid', lg: 'endlg' };
const invalidGrid = () => new HttpError(400, 'INVALID_LINKGRID', 'Paste complete linkgrid or lg blocks.');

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
  if (fields.length > 4) throw invalidField('source', 'TOO_MANY_COLUMNS', 'Use at most four columns.', { max: 4 }, line);
  if (!siteName || !siteUrl) throw invalidField(siteName ? 'siteUrl' : 'siteName', 'REQUIRED', 'This field is required.', undefined, line);
  for (const [field, value] of Object.entries({ siteName, siteUrl, siteDescription, faviconUrl })) {
    if ((field === 'siteName' || field === 'siteDescription') && /[\u2028\u2029]/u.test(value)) {
      throw invalidField(field, 'LINE_BREAK', 'Use a single line.', undefined, line);
    }
    if ((field === 'siteUrl' || field === 'faviconUrl') && Buffer.byteLength(value) > 2048) {
      throw invalidField(field, 'TOO_MANY_BYTES', 'The field exceeds 2048 bytes.', { max: 2048 }, line);
    }
  }
  return { siteName, siteUrl, siteDescription, faviconUrl };
}

export function parseLinkgridImport(body) {
  const source = requiredText('source', body?.source);
  if (!source.trim()) throw invalidField('source', 'REQUIRED', 'Paste a linkgrid block.');

  const sites = [];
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
