'use strict';

import assert from 'node:assert/strict';
import test from 'node:test';
import { parseLinkgridImport } from '../../core/admin/linkgrid-import.js';

test('imports both NexT tags with positional arguments, custom delimiters, comments, and relative images', () => {
  const source = [
    '{% linkgrid %}',
    '{% generate_linkgrid %}',
    '% Ignore this row',
    'First & Second | https://EXAMPLE.test/Path?a=1&b=2 | Example | https://example.test/icon.svg',
    '{% endlinkgrid %}',
    '{% generate_linkgrid %}',
    '{%- lg "/images/friend.png" " %} " "!" -%}',
    '! Ignore this row too',
    '第三个 %} http://third.test/ %} 简介 %} /a.png',
    '  {% generate_linkgrid %}',
    '{%- endlg -%}',
    '{% lg %} Default | https://default.test/ | Ab{% generate_linkgrid %}out {% endlg %}',
  ].join('\r\n');
  assert.deepEqual(parseLinkgridImport({ source }), [
    { siteName: 'First & Second', siteDescription: 'Example', siteUrl: 'https://EXAMPLE.test/Path?a=1&b=2', faviconUrl: 'https://example.test/icon.svg' },
    { siteName: '第三个', siteDescription: '简介', siteUrl: 'http://third.test/', faviconUrl: '/a.png' },
    { siteName: 'Default', siteDescription: 'About', siteUrl: 'https://default.test/', faviconUrl: '' },
  ]);
});

test('rejects incomplete, mismatched, nested and active template tags without evaluating them', () => {
  const validRow = 'Site | https://site.test/ | About | https://site.test/icon';
  for (const source of [
    validRow,
    '{% endlg %}',
    '{% lg %}' + validRow + '{% endlinkgrid %}',
    '{% lg %}' + validRow,
    '{% lg %}{% linkgrid %}' + validRow + '{% endlinkgrid %}{% endlg %}',
    '{% lg %}{{ name }}' + validRow + '{% endlg %}',
    '{% lg %}\n{#',
    '{% lg "unterminated',
    '{% lg \'/icon.png\' " " %}' + validRow + '{% endlg %}',
    '{% lg %}\n% no links\n{% endlg %}',
    '{% lg %}\n{% generate_linkgrid %}\n{% endlg %}',
  ]) {
    assert.throws(() => parseLinkgridImport({ source }), { code: 'INVALID_LINKGRID' }, source);
  }
});

test('preserves pasted values and leaves omitted description and favicon blank', () => {
  const name = 'A name that is longer than twenty characters';
  const description = 'A description that is longer than twenty characters';
  const source = `{% lg %}\n${name} | http://EXAMPLE.test/Path | ${description} | ./icon.png\nShort | /friends/A\n{% endlg %}`;
  assert.deepEqual(parseLinkgridImport({ source }), [
    { siteName: name, siteUrl: 'http://EXAMPLE.test/Path', siteDescription: description, faviconUrl: './icon.png' },
    { siteName: 'Short', siteUrl: '/friends/A', siteDescription: '', faviconUrl: '' },
  ]);
});

test('reports the source line and field or bound for malformed rows', () => {
  const wrap = row => ['{% lg %}', '', row, '{% endlg %}'].join('\n');
  for (const [row, field, code, params] of [
    ['Name | ', 'siteUrl', 'REQUIRED'],
    [' | /site', 'siteName', 'REQUIRED'],
    ['Name | /site | Desc | Icon | Extra', 'source', 'TOO_MANY_COLUMNS', { max: 4 }],
    ['Name | /site | one\u2028two', 'siteDescription', 'LINE_BREAK'],
    ['Name | ' + '🌍'.repeat(513), 'siteUrl', 'TOO_MANY_BYTES', { max: 2048 }],
  ]) {
    assert.throws(() => parseLinkgridImport({ source: wrap(row) }), { field, code, params, line: 3 });
  }
  assert.throws(() => parseLinkgridImport(null), { field: 'source', code: 'REQUIRED' });
});
