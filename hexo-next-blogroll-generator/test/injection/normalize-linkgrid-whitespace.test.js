'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const normalizeLinkgridWhitespace = require('../../src/injection/normalize-linkgrid-whitespace');

const item = 'Manual Blog | https://manual.example/ | Description | https://manual.example/icon.ico';
const controlledGrid = '{%- linkgrid -%}\n' + item + '\n{%- endlinkgrid -%}';
const normalizedGrid = '{% linkgrid %}' + item + '{% endlinkgrid %}';

test('leaves ordinary linkgrid source unchanged', () => {
  const input = '# Friends\n\n{% linkgrid %}\n' + item + '\n{% endlinkgrid %}\n';
  assert.equal(normalizeLinkgridWhitespace(input), input);
});

test('leaves unrelated whitespace-controlled tags unchanged', () => {
  const input = '{%- set example = "value" -%}\n{% linkgrid %}\n' + item + '\n{% endlinkgrid %}';
  assert.equal(normalizeLinkgridWhitespace(input), input);
});

test('normalizes all whitespace-controlled linkgrid delimiters', () => {
  for (const [opening, closing] of [
    ['{%- linkgrid -%}', '{%- endlinkgrid -%}'],
    ['{%-linkgrid-%}', '{%-endlinkgrid-%}'],
  ]) {
    assert.equal(
      normalizeLinkgridWhitespace(opening + '\n' + item + '\n' + closing),
      opening.replaceAll('-', '') + item + closing.replaceAll('-', ''),
    );
  }
});

test('applies outer whitespace control while preserving inner whitespace', () => {
  assert.equal(
    normalizeLinkgridWhitespace('Before \n\t{%- linkgrid %}\r\n' + item + '\r\n{% endlinkgrid -%} \n\tAfter'),
    'Before{% linkgrid %}\r\n' + item + '\r\n{% endlinkgrid %}After',
  );
});

test('applies inner whitespace control while preserving outer whitespace', () => {
  assert.equal(
    normalizeLinkgridWhitespace('Before \n\t{% linkgrid -%}\r\n' + item + '\r\n{%- endlinkgrid %} \n\tAfter'),
    'Before \n\t' + normalizedGrid + ' \n\tAfter',
  );
});

test('normalizes only the first active linkgrid', () => {
  assert.equal(
    normalizeLinkgridWhitespace(controlledGrid + '\n\n' + controlledGrid),
    normalizedGrid + controlledGrid,
  );
});

test('preserves source without a complete active linkgrid', () => {
  for (const input of ['No grid', '{%- linkgrid -%}\nIncomplete', '{%- endlinkgrid -%}']) {
    assert.equal(normalizeLinkgridWhitespace(input), input);
  }
});

test('rejects non-string source', () => {
  assert.throws(() => normalizeLinkgridWhitespace(null), {
    name: 'TypeError',
    message: 'Page content must be a string',
  });
});

const literalExamples = [
  ['HTML comments', block => '<!--\n' + block + '\n-->'],
  ['Nunjucks comments', block => '{#\n' + block + '\n#}'],
  ['raw blocks', block => '{% raw %}\n' + block + '\n{% endraw %}'],
  ['verbatim blocks', block => '{% verbatim %}\n' + block + '\n{% endverbatim %}'],
  ['nested raw blocks', block => '{% raw %}\n{% raw %}\n' + block + '\n{% endraw %}\n' + block + '\n{% endraw %}'],
  ['backtick code fences', block => '```\n' + block + '\n```'],
  ['tilde code fences', block => '~~~\n' + block + '\n~~~'],
  ['longer closing fences', block => '```\n' + block + '\n````'],
  ['Windows code fences', block => '```\r\n' + block.replace(/\n/g, '\r\n') + '\r\n```'],
  ['inline code spans', block => '`' + block + '`'],
  ['code spans containing shorter backtick runs', block => '``example ` ' + block + ' example``'],
  ['same-line triple-backtick spans', block => '``` ' + block.replace(/\n/g, ' ') + ' ```'],
  ['HTML code elements', block => '<code>' + block + '</code>'],
  ['HTML preformatted code', block => '<pre><code>' + block + '</code></pre>'],
  ['quoted template variables', block => '{{ "' + block + '" }}'],
  ['quoted template tag arguments', block => '{% set example = "' + block + '" %}'],
];

for (const [name, wrap] of literalExamples) {
  test('preserves controlled examples inside ' + name + ' while normalizing the active grid', () => {
    const example = wrap(controlledGrid);
    assert.equal(
      normalizeLinkgridWhitespace(example + '\n\n' + controlledGrid),
      example + normalizedGrid,
    );
  });

  test('leaves source unchanged when only ' + name + ' contains a controlled grid', () => {
    const example = wrap(controlledGrid);
    assert.equal(normalizeLinkgridWhitespace(example), example);
  });
}
