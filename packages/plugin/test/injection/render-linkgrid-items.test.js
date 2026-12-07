'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {renderLinkgridItems} = require('../../src/injection/render-linkgrid-items');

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

test('renders trimmed text and preserves URL spelling', () => {
  const {hexo} = createHexo();

  assert.equal(
    renderLinkgridItems(hexo, [createLink({
      siteName: '  Example Blog  ',
      siteUrl: '  HTTP://EXAMPLE.com:80/中文  ',
      siteDescription: '  A blog about examples  ',
      faviconUrl: '  https://example.com:443/favicon.ico  ',
    })]),
    'Example Blog | HTTP://EXAMPLE.com:80/中文 | A blog about examples | https://example.com:443/favicon.ico',
  );
});

test('renders relative URLs and leaves optional fields empty for NexT defaults', () => {
  const {hexo, warnings} = createHexo();

  assert.equal(
    renderLinkgridItems(hexo, [
      createLink({siteUrl: '../Example Blog', siteDescription: '', faviconUrl: ' '}),
      createLink({siteUrl: '//EXAMPLE.com', faviconUrl: '/images/图标.ico'}),
    ]),
    [
      'Example Blog | ../Example Blog |  | ',
      'Example Blog | //EXAMPLE.com | A blog about examples | /images/图标.ico',
    ].join('\n'),
  );
  assert.deepEqual(warnings, []);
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
      'Example Blog | https://example.com | A blog about examples | https://example.com/favicon.ico',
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
  const invalidLink = createLink({siteUrl: 'javascript:alert(1)'});

  assert.equal(
    renderLinkgridItems(hexo, [invalidLink, createLink({siteName: 'Valid Blog'})]),
    'Valid Blog | https://example.com | A blog about examples | https://example.com/favicon.ico',
  );
  assert.deepEqual(warnings, [
    'Error processing blogroll link for Example Blog, cause: siteUrl only accepts HTTP and HTTPS URLs or relative references',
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
    createLink({siteName: '   '}),
    createLink({siteName: 'Name | injected'}),
    createLink({siteDescription: 'Line one\nLine two'}),
    null,
  ];

  assert.equal(renderLinkgridItems(hexo, links), '');
  assert.equal(warnings.length, links.length);
  assert.match(warnings[0], /siteName must be a string$/);
  assert.match(warnings[1], /Value for field siteName cannot be empty$/);
  assert.match(warnings[2], /Linkgrid fields conflict with delimiter/);
  assert.match(warnings[3], /siteDescription cannot contain line break$/);
  assert.match(warnings[4], /Error processing blogroll link for undefined, cause: Cannot read properties of null/);
});

test('skips links with invalid, non-web, credentialed, or control-character URLs', () => {
  const {hexo, warnings} = createHexo();
  const links = [
    createLink({siteUrl: 'https://'}),
    createLink({faviconUrl: 'data:image/svg+xml,invalid'}),
    createLink({siteUrl: 'https://user:password@example.com'}),
    createLink({faviconUrl: '//user:password@example.com/icon.ico'}),
    createLink({siteUrl: '/\\user:password@example.com'}),
    createLink({siteUrl: 'java\tscript:alert(1)'}),
  ];

  assert.equal(renderLinkgridItems(hexo, links), '');
  assert.equal(warnings.length, links.length);
  assert.match(warnings[0], /siteUrl can only contain a valid URL$/);
  assert.match(warnings[1], /faviconUrl only accepts HTTP and HTTPS URLs or relative references$/);
  assert.match(warnings[2], /siteUrl cannot contain username or password$/);
  assert.match(warnings[3], /faviconUrl cannot contain username or password$/);
  assert.match(warnings[4], /siteUrl cannot contain username or password$/);
  assert.match(warnings[5], /siteUrl cannot contain URL control characters$/);
});



test('uses the selected delimiter and permits ordinary vertical bars', () => {
  const {hexo, warnings} = createHexo();
  assert.equal(
    renderLinkgridItems(hexo, [createLink({siteName: 'Name | detail'})], {delimiter: ','}),
    'Name | detail , https://example.com , A blog about examples , https://example.com/favicon.ico',
  );
  assert.deepEqual(warnings, []);
});

test('supports multi-character delimiters and literal dollar signs', () => {
  const {hexo} = createHexo();
  assert.equal(
    renderLinkgridItems(hexo, [createLink({siteName: 'Cost $$ $&'})], {delimiter: '::'}),
    'Cost $$ $&#38; :: https://example.com :: A blog about examples :: https://example.com/favicon.ico',
  );
});

for (const [label, delimiter, invalid] of [
  ['text collision', ',', {siteName: 'Name, extra'}],
  ['URL collision', ':', {siteName: 'Name'}],
  ['percent escape collision', '%', {siteUrl: 'https://example.com/%E4%B8%AD'}],
  ['IPv6 URL collision', '::', {siteUrl: 'https://[::1]/'}],
  ['escaped entity collision', ';', {siteName: 'Name & detail'}],
  ['comment entity collision', ';', {siteName: '%Name'}],
  ['separator boundary collision', 'a a', {siteName: 'Site a'}],
]) {
  test('warns and skips records with a ' + label, () => {
    const {hexo, warnings} = createHexo();
    assert.equal(renderLinkgridItems(hexo, [createLink(invalid)], {delimiter}), '');
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /Linkgrid fields conflict with delimiter/);
  });
}

test('keeps valid records after a delimiter conflict', () => {
  const {hexo, warnings} = createHexo();
  const result = renderLinkgridItems(hexo, [
    createLink({siteName: 'Invalid, Name'}),
    createLink({siteName: 'Valid Name'}),
  ], {delimiter: ','});
  assert.equal(
    result,
    'Valid Name , https://example.com , A blog about examples , https://example.com/favicon.ico',
  );
  assert.equal(warnings.length, 1);
});

test('protects the actual comment marker after escaping', () => {
  const {hexo, warnings} = createHexo();
  assert.equal(
    renderLinkgridItems(hexo, [createLink({siteName: '#Blog'})], {delimiter: ',', comment: '#'}),
    '&#35;Blog , https://example.com , A blog about examples , https://example.com/favicon.ico',
  );
  assert.deepEqual(warnings, []);
});

test('does not treat a multi-character or empty comment as a single-character marker', () => {
  const {hexo, warnings} = createHexo();
  for (const comment of ['##', '']) {
    assert.ok(renderLinkgridItems(hexo, [createLink({siteName: '##Blog'})], {comment}).startsWith('##Blog | '));
  }
  assert.deepEqual(warnings, []);
});

test('does not protect the default comment character when a different comment is selected', () => {
  const {hexo} = createHexo();
  assert.ok(renderLinkgridItems(hexo, [createLink({siteName: '%Blog'})], {comment: '#'}).startsWith('%Blog | '));
});

for (const siteName of ['&Blog', '<b>Blog</b>']) {
  test('warns when escaped siteName cannot avoid an ampersand comment: ' + siteName, () => {
    const {hexo, warnings} = createHexo();
    assert.equal(renderLinkgridItems(hexo, [createLink({siteName})], {comment: '&'}), '');
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /cannot be protected/);
  });
}

test('escapes a leading NexT comment marker without changing URL percent escapes', () => {
  const {hexo, warnings} = createHexo();

  assert.equal(
    renderLinkgridItems(hexo, [createLink({
      siteName: '%Percent Blog',
      siteUrl: 'https://example.com/100%25',
      siteDescription: '100% independent',
    })]),
    '&#37;Percent Blog | https://example.com/100%25 | 100% independent | https://example.com/favicon.ico',
  );
  assert.deepEqual(warnings, []);
});
