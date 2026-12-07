'use strict';

import assert from 'node:assert/strict';
import test from 'node:test';
import { parseLinkgridImport } from '../../core/admin/linkgrid-import.js';

test('imports both NexT tags with positional arguments, custom delimiters, comments, and relative images', () => {
  const source = [
    '{% linkgrid %}',
    '% Ignore this row',
    'First & Second | https://EXAMPLE.test/Path?a=1&b=2 | Example | https://example.test/icon.svg',
    '{% endlinkgrid %}',
    '{%- lg "/images/friend.png" " %} " "!" -%}',
    '! Ignore this row too',
    '第三个 %} https://third.test/ %} 简介',
    '{%- endlg -%}',
    '{% lg %} Default | https://default.test/ | About {% endlg %}',
  ].join('\r\n');
  assert.deepEqual(parseLinkgridImport({ source, blogUrl: 'https://blog.test/posts/' }), [
    { siteName: 'First & Second', siteDescription: 'Example', siteUrl: 'https://example.test/Path?a=1&b=2', faviconUrl: 'https://example.test/icon.svg' },
    { siteName: '第三个', siteDescription: '简介', siteUrl: 'https://third.test/', faviconUrl: 'https://blog.test/images/friend.png' },
    { siteName: 'Default', siteDescription: 'About', siteUrl: 'https://default.test/', faviconUrl: 'https://blog.test/images/avatar.gif' },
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
    '{% lg %}{% endlg %}{% lg %}' + validRow + '{% endlg %}',
  ]) {
    assert.throws(() => parseLinkgridImport({ source }), { code: 'INVALID_LINKGRID' }, source);
  }
});

test('preserves source line numbers on invalid plain text, invalid URL and duplicate rows', () => {
  const wrap = rows => ['{% lg %}', '', ...rows, '{% endlg %}'].join('\n');
  const valid = 'Site | https://site.test/ | About | https://site.test/icon';
  const invalid = '<b>Site</b> | https://site.test/ | About | https://site.test/icon';
  assert.throws(() => parseLinkgridImport({ source: wrap([invalid]) }), { code: 'INVALID_IMPORT_ROW', line: 3 });
  assert.throws(() => parseLinkgridImport({ source: wrap([valid.replace('Site |', 'Site</xyz> |')]) }),
    { code: 'INVALID_IMPORT_ROW', line: 3 });
  assert.equal(parseLinkgridImport({ source: wrap([valid.replace('Site |', 'A < B &broken; |')]) })[0].siteName, 'A < B &broken;');
  for (const image of ['https:bad', 'https://site.test/i&#10;con']) {
    assert.throws(() => parseLinkgridImport({ source: wrap([valid.replace('https://site.test/icon', image)]), blogUrl: 'https://blog.test/' }),
      { code: 'INVALID_IMPORT_ROW', field: 'faviconUrl', line: 3 });
  }
  assert.throws(() => parseLinkgridImport({ source: wrap([valid, 'Name | http://site.test/ | About']) }),
    { code: 'INVALID_IMPORT_ROW', field: 'siteUrl', line: 4 });
  assert.throws(() => parseLinkgridImport({ source: wrap([valid, valid.replace('https://site.test/', 'https://SITE.test')]) }),
    { code: 'SITE_URL_EXISTS', line: 4 });
  assert.throws(() => parseLinkgridImport({ source: wrap([valid]), blogUrl: 'http://blog.test/' }), { code: 'INVALID_BLOG_URL' });
  assert.throws(() => parseLinkgridImport(null), { code: 'INVALID_LINKGRID' });
});
