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

for (const name of ['linkgrid', 'lg']) {
  test('normalizes ' + name + ' with quoted arguments and whitespace controls', () => {
    const opening = '{%- ' + name + ' "/images/a-b c.gif" "::" "#" -%}';
    const closing = '{%- end' + name + ' -%}';
    assert.equal(
      normalizeLinkgridWhitespace('Before \n' + opening + '\nItem\n' + closing + '\n After'),
      'Before{% ' + name + ' "/images/a-b c.gif" "::" "#" %}Item{% end' + name + ' %}After',
    );
  });

  test('handles overlapping whitespace controls in an empty ' + name + ' block', () => {
    assert.equal(
      normalizeLinkgridWhitespace('{%-' + name + '-%}\n \t\n{%-end' + name + '-%}'),
      '{%' + name + '%}{%end' + name + '%}',
    );
  });
}

test('normalizes mixed and nested aliases without losing source offsets', () => {
  assert.equal(
    normalizeLinkgridWhitespace('{%- linkgrid /img.gif , -%}\n{%- lg /img.gif "::" -%}\nItem\n{%- endlg -%}\n{%- endlinkgrid -%}'),
    '{% linkgrid /img.gif , %}{% lg /img.gif "::" %}Item{% endlg %}{% endlinkgrid %}',
  );
});

test('preserves mismatched alias pairs for the framework error', () => {
  for (const content of [
    '{%- linkgrid -%}\nItem\n{%- endlg -%}',
    '{%- lg -%}\nItem\n{%- endlinkgrid -%}',
  ]) assert.equal(normalizeLinkgridWhitespace(content), content);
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

test('normalizes all active linkgrid blocks', () => {
  assert.equal(
    normalizeLinkgridWhitespace(controlledGrid + '\n\n' + controlledGrid),
    normalizedGrid + normalizedGrid,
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


test('normalizes controlled blocks after an ordinary block', () => {
  const ordinary = '{% linkgrid %}\n' + item + '\n{% endlinkgrid %}';
  assert.equal(
    normalizeLinkgridWhitespace(ordinary + '\n\n' + controlledGrid),
    ordinary + normalizedGrid,
  );
});

test('leaves ordinary blocks unchanged between controlled blocks', () => {
  const ordinary = '{% linkgrid %}\n' + item + '\n{% endlinkgrid %}';
  assert.equal(
    normalizeLinkgridWhitespace(controlledGrid + '\n\n' + ordinary + '\n\n' + controlledGrid),
    normalizedGrid + ordinary + normalizedGrid,
  );
});
