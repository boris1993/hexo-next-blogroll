'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {renderLinkgridItems, appendLinkgridItems} = require('../../src/injection/render-linkgrid-items');

function createHexo() {
  const warnings = [];
  return {
    hexo: {
      log: {
        warn(message) {
          warnings.push(message);
        },
      },
    },
    warnings,
  };
}

function createLink(overrides = {}) {
  return {
    siteName: 'Example Blog',
    siteUrl: 'https://example.com',
    siteDescription: 'A blog about examples',
    faviconUrl: 'https://example.com/favicon.ico',
    ...overrides,
  };
}

test('renders linkgrid items with trimmed text and normalized URLs', () => {
  const {hexo} = createHexo();

  assert.equal(
    renderLinkgridItems(hexo, [createLink()]),
    'Example Blog | https://example.com/ | A blog about examples | https://example.com/favicon.ico',
  );
});

test('renders multiple linkgrid items in order, separated by newlines', () => {
  const {hexo} = createHexo();
  const first = createLink();
  const second = createLink({
    siteName: 'Second Blog',
    siteUrl: 'https://second.example/blog',
    siteDescription: 'Second description',
    faviconUrl: 'https://second.example/icon.png',
  });

  assert.equal(
    renderLinkgridItems(hexo, [first, second]),
    [
      'Example Blog | https://example.com/ | A blog about examples | https://example.com/favicon.ico',
      'Second Blog | https://second.example/blog | Second description | https://second.example/icon.png',
    ].join('\n'),
  );
});

test('renders an empty string when there are no links', () => {
  const {hexo} = createHexo();

  assert.equal(renderLinkgridItems(hexo, []), '');
});

test('skips invalid links, logs each error, and continues rendering', () => {
  const {hexo, warnings} = createHexo();
  const invalidLink = createLink({siteUrl: 'http://example.com'});

  assert.equal(
    renderLinkgridItems(hexo, [invalidLink, createLink({siteName: 'Valid Blog'})]),
    'Valid Blog | https://example.com/ | A blog about examples | https://example.com/favicon.ico',
  );
  assert.deepEqual(warnings, [
    'Error processing blogroll link for Example Blog, cause: siteUrl only accepts HTTPS URL',
  ]);
});

test('throws when links is not an array', () => {
  const {hexo} = createHexo();

  assert.throws(() => renderLinkgridItems(hexo, null), {
    name: 'TypeError',
    message: 'Links must be an array',
  });
});

test('skips links with missing, empty, or reserved text fields', () => {
  const {hexo, warnings} = createHexo();
  const links = [
    createLink({siteName: undefined}),
    createLink({siteDescription: '   '}),
    createLink({siteName: 'Name | injected'}),
    createLink({siteDescription: 'Line one\nLine two'}),
    null,
  ];

  assert.equal(renderLinkgridItems(hexo, links), '');
  assert.equal(warnings.length, links.length);
  assert.match(warnings[0], /siteName must be a string$/);
  assert.match(warnings[1], /Value for field siteDescription cannot be empty$/);
  assert.match(warnings[2], /siteName cannot contain vertical bar or line break$/);
  assert.match(warnings[3], /siteDescription cannot contain vertical bar or line break$/);
  assert.match(warnings[4], /Error processing blogroll link for undefined, cause: Cannot read properties of null/);
});

test('skips links with invalid, non-HTTPS, or credentialed URLs', () => {
  const {hexo, warnings} = createHexo();
  const links = [
    createLink({siteUrl: 'not a URL'}),
    createLink({faviconUrl: 'http://example.com/favicon.ico'}),
    createLink({siteUrl: 'https://user:password@example.com'}),
  ];

  assert.equal(renderLinkgridItems(hexo, links), '');
  assert.equal(warnings.length, links.length);
  assert.match(warnings[0], /siteUrl can only contain a valid URL$/);
  assert.match(warnings[1], /faviconUrl only accepts HTTPS URL$/);
  assert.match(warnings[2], /siteUrl cannot contain username or password$/);
});

test('appends rendered items while preserving existing linkgrid items and surrounding content', () => {
  const content = [
    'Content before.',
    '{% linkgrid %}',
    'Existing Blog | https://existing.example/ | Existing description | https://existing.example/favicon.ico',
    '{% endlinkgrid %}',
    'Content after.',
  ].join('\n');
  const renderedItems = 'New Blog | https://new.example/ | New description | https://new.example/favicon.ico';

  assert.equal(
    appendLinkgridItems(content, renderedItems),
    [
      'Content before.',
      '{% linkgrid %}',
      'Existing Blog | https://existing.example/ | Existing description | https://existing.example/favicon.ico',
      renderedItems,
      '{% endlinkgrid %}',
      'Content after.',
    ].join('\n'),
  );
});

test('appends to an empty linkgrid block and normalizes tag casing and whitespace', () => {
  assert.equal(
    appendLinkgridItems(
      'Before\n{%   LINKGRID   %}\n\n{%   endlinkgrid   %}\nAfter',
      'New Blog | https://new.example/ | Description | https://new.example/favicon.ico',
    ),
    [
      'Before',
      '{%   LINKGRID   %}',
      'New Blog | https://new.example/ | Description | https://new.example/favicon.ico',
      '{%   endlinkgrid   %}',
      'After',
    ].join('\n'),
  );
});

test('does not add blank lines when either existing or generated items are empty', () => {
  assert.equal(
    appendLinkgridItems('{% linkgrid %}\nExisting item\n{% endlinkgrid %}', ''),
    '{% linkgrid %}\nExisting item\n{% endlinkgrid %}',
  );
  assert.equal(
    appendLinkgridItems('{% linkgrid %}\n{% endlinkgrid %}', 'Generated item'),
    '{% linkgrid %}\nGenerated item\n{% endlinkgrid %}',
  );
  assert.equal(
    appendLinkgridItems('{% linkgrid %}\n{% endlinkgrid %}', ''),
    '{% linkgrid %}\n\n{% endlinkgrid %}',
  );
});

test('throws when page content is not a string or has no linkgrid block', () => {
  assert.throws(() => appendLinkgridItems(null, ''), {
    name: 'TypeError',
    message: 'Page content must be a string',
  });
  assert.throws(() => appendLinkgridItems('No linkgrid here', ''), {
    name: 'Error',
    message: 'Couldn\'t find {% linkgrid %} block on the page',
  });
});
