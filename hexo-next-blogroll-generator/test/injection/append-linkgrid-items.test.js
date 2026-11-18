'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const appendLinkgridItems = require('../../src/injection/append-linkgrid-items');

const manualItem = '<div class="link-grid-container"><p>Manual Blog</p></div>';
const generatedItem = '<div class="link-grid-container"><p>Generated Blog</p></div>';
const manualGrid = '<div class="link-grid">' + manualItem + '</div>';
const generatedGrid = '<div class="link-grid">' + generatedItem + '</div>';
const updatedGrid = '<div class="link-grid">' + manualItem + generatedItem + '</div>';

test('appends generated items to the first grid without rewriting surrounding HTML', () => {
  const prefix = '<p title=\'A &amp; B\'>中文 😀</p>\r\n';
  const suffix = '\r\n<!-- Preserve this comment -->\r\n' + manualGrid;

  assert.equal(
    appendLinkgridItems(prefix + manualGrid + suffix, generatedGrid),
    prefix + updatedGrid + suffix,
  );
});

test('matches a complete class token with multiple classes and whitespace', () => {
  const opening = '<section class="custom\tlink-grid  wide">';
  const input = '<div class="link-grid-extra">Unrelated</div>' + opening + manualItem + '</section>';

  assert.equal(
    appendLinkgridItems(input, generatedGrid),
    '<div class="link-grid-extra">Unrelated</div>' + opening + manualItem + generatedItem + '</section>',
  );
});

test('handles nested elements with the same tag name', () => {
  const item = '<div><div><p>Nested manual item</p></div></div>';
  assert.equal(
    appendLinkgridItems('<div class="link-grid">' + item + '</div>', generatedGrid),
    '<div class="link-grid">' + item + generatedItem + '</div>',
  );
});

const literalExamples = [
  ['HTML comments', grid => '<!--' + grid + '-->'],
  ['code elements', grid => '<code>' + grid + '</code>'],
  ['preformatted elements', grid => '<pre>' + grid + '</pre>'],
  ['template elements', grid => '<template>' + grid + '</template>'],
  ['escaped HTML', grid => '<code>' + grid.replaceAll('<', '&lt;').replaceAll('>', '&gt;') + '</code>'],
];

for (const [name, wrap] of literalExamples) {
  test('ignores grids inside ' + name + ' before the active grid', () => {
    const example = wrap(manualGrid);
    assert.equal(
      appendLinkgridItems(example + manualGrid, generatedGrid),
      example + updatedGrid,
    );
  });

  test('rejects pages containing only grids inside ' + name, () => {
    assert.throws(
      () => appendLinkgridItems(wrap(manualGrid), generatedGrid),
      /Couldn't find rendered linkgrid on the page/,
    );
  });
}

test('leaves an existing grid unchanged when generated items are empty', () => {
  assert.equal(
    appendLinkgridItems(manualGrid, '<div class="link-grid"></div>'),
    manualGrid,
  );
});

test('appends generated items to an empty target grid', () => {
  assert.equal(
    appendLinkgridItems('<div class="link-grid"></div>', generatedGrid),
    generatedGrid,
  );
});

test('inserts dollar signs and HTML entities literally', () => {
  const item = '<p>$&amp; $$ &#123; 中文</p>';
  assert.equal(
    appendLinkgridItems(manualGrid, '<div class="link-grid">' + item + '</div>'),
    '<div class="link-grid">' + manualItem + item + '</div>',
  );
});

test('extracts only the generated grid contents', () => {
  assert.equal(
    appendLinkgridItems(manualGrid, '<!-- Generated wrapper -->' + generatedGrid + '<p>Outside</p>'),
    updatedGrid,
  );
});

test('rejects a missing target grid and a missing generated grid', () => {
  assert.throws(
    () => appendLinkgridItems('<p>No grid</p>', generatedGrid),
    /Couldn't find rendered linkgrid on the page/,
  );
  assert.throws(
    () => appendLinkgridItems(manualGrid, '<p>No generated grid</p>'),
    /Couldn't find generated linkgrid HTML/,
  );
});

test('rejects grids without an explicit closing tag', () => {
  for (const [content, generated] of [
    ['<div class="link-grid">' + manualItem, generatedGrid],
    [manualGrid, '<div class="link-grid">' + generatedItem],
  ]) {
    assert.throws(
      () => appendLinkgridItems(content, generated),
      /Rendered linkgrid must have explicit opening and closing tags/,
    );
  }
});

test('rejects non-string HTML arguments', () => {
  assert.throws(() => appendLinkgridItems(null, generatedGrid), {
    name: 'TypeError',
    message: 'Page content must be a string',
  });
  assert.throws(() => appendLinkgridItems(manualGrid, undefined), {
    name: 'TypeError',
    message: 'Generated linkgrid HTML must be a string',
  });
});
