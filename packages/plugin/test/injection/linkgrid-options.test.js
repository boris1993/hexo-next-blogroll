'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Hexo = require('hexo');

const {
  registerArgumentTag,
  parseGridArguments,
  formatGridOpening,
  resolveLinkgridOptions,
} = require('../../src/injection/linkgrid-options');

function createParser(t) {
  const hexo = new Hexo('/tmp/blogroll-argument-test', {silent: true});
  t.after(registerArgumentTag(hexo));
  return hexo;
}

const cases = [
  [
    "defaults",
    "",
    []
  ],
  [
    "image only",
    " /img.gif",
    [
      "/img.gif"
    ]
  ],
  [
    "comma and comment",
    " /img.gif , #",
    [
      "/img.gif",
      ",",
      "#"
    ]
  ],
  [
    "quoted image and delimiter",
    " \"/images/a b.gif\" \"::\" \"#\"",
    [
      "/images/a b.gif",
      "::",
      "#"
    ]
  ],
  [
    "single quotes",
    " '/images/a b.gif' ',' '#'",
    [
      "/images/a b.gif",
      ",",
      "#"
    ]
  ],
  [
    "escaped quote",
    " \"/images/a\\\"b.gif\" \",\" \"#\"",
    [
      "/images/a\"b.gif",
      ",",
      "#"
    ]
  ],
  [
    "escaped backslash",
    " \"/images/a\\\\b.gif\" \",\" \"#\"",
    [
      "/images/a\\b.gif",
      ",",
      "#"
    ]
  ],
  [
    "empty image",
    " \"\" \",\"",
    [
      ","
    ]
  ],
  [
    "empty delimiter token",
    " /img.gif \"\" \"#\"",
    [
      "/img.gif",
      "#"
    ]
  ],
  [
    "blank delimiter",
    " /img.gif \" \" \"#\"",
    [
      "/img.gif",
      "",
      "#"
    ]
  ],
  [
    "blank comment",
    " /img.gif \",\" \" \"",
    [
      "/img.gif",
      ",",
      ""
    ]
  ],
  [
    "spaces in delimiter",
    " /img.gif \"a a\" \"##\"",
    [
      "/img.gif",
      "a a",
      "##"
    ]
  ],
  [
    "closing delimiter in argument",
    " /img.gif \"%}\" \"#\"",
    [
      "/img.gif",
      "%}",
      "#"
    ]
  ],
  [
    "literal template expression",
    " \"{{ must_not_run() }}\" \",\" \"#\"",
    [
      "{{ must_not_run() }}",
      ",",
      "#"
    ]
  ]
];

for (const name of ['linkgrid', 'lg']) {
  for (const [label, args, expected] of cases) {
    test('parses native ' + name + ' arguments: ' + label, async t => {
      const hexo = createParser(t);
      assert.deepEqual(await parseGridArguments(hexo, '{% ' + name + args + ' %}'), expected);
    });
  }

  test('parses whitespace-controlled ' + name + ' arguments', async t => {
    const hexo = createParser(t);
    assert.deepEqual(
      await parseGridArguments(hexo, '{%- ' + name + ' "/images/a b.gif" "::" "#" -%}'),
      ['/images/a b.gif', '::', '#'],
    );
  });
}

test('preserves Hexo empty-token behavior and resolved defaults', async t => {
  const hexo = createParser(t);
  const args = await parseGridArguments(hexo, '{% lg "" "," %}');
  assert.deepEqual(args, [',']);
  assert.deepEqual(resolveLinkgridOptions({delimiter: args[1], comment: args[2]}), {
    delimiter: '|', comment: '%',
  });
});

test('reformats escaped quote arguments without changing their native values', async t => {
  const hexo = createParser(t);
  const args = ['a"b\'c\\d', ',', '', 'control\fcharacter'];
  for (const name of ['linkgrid', 'lg']) {
    assert.deepEqual(await parseGridArguments(hexo, formatGridOpening(name, args)), args);
  }
});

test('rejects malformed opening tags asynchronously', async t => {
  const hexo = createParser(t);
  for (const text of ['{% linkgrid /img ","', '{% lg "unterminated %}', '{% other %}', 'ordinary text', null]) {
    await assert.rejects(parseGridArguments(hexo, text));
  }
});

test('keeps concurrent native parses independent', async t => {
  const hexo = createParser(t);
  const values = Array.from({length: 20}, (_, index) => ({
    name: index % 2 ? 'linkgrid' : 'lg',
    expected: ['/images/site ' + index + '.gif', 'delimiter-' + index, '#'],
  }));
  const results = await Promise.all(values.map(({name, expected}) =>
    parseGridArguments(hexo, formatGridOpening(name, expected)),
  ));
  assert.deepEqual(results, values.map(value => value.expected));
});

test('does not invoke or replace the original NexT tag handlers', async t => {
  const hexo = createParser(t);
  for (const name of ['linkgrid', 'lg']) {
    const renderGrid = t.mock.fn(() => 'native grid');
    hexo.extend.tag.register(name, renderGrid, {ends: true});
    assert.deepEqual(await parseGridArguments(hexo, '{% ' + name + ' /img.gif , # %}'), ['/img.gif', ',', '#']);
    assert.equal(renderGrid.mock.callCount(), 0);
    assert.equal(await hexo.extend.tag.render('{% ' + name + ' %}{% end' + name + ' %}'), 'native grid');
    assert.equal(renderGrid.mock.callCount(), 1);
  }
});

test('registers and removes the helper across generation cycles', async () => {
  const hexo = new Hexo('/tmp/blogroll-argument-lifecycle-test', {silent: true});
  for (let cycle = 0; cycle < 3; cycle++) {
    const unregister = registerArgumentTag(hexo);
    try {
      assert.deepEqual(await parseGridArguments(hexo, '{% lg /img.gif "," %}'), ['/img.gif', ',']);
    } finally {
      unregister();
    }
    await assert.rejects(parseGridArguments(hexo, '{% lg %}'), /unknown block tag/);
  }
});

test('keeps helper registration local to each Hexo instance', async t => {
  const first = new Hexo('/tmp/blogroll-argument-first', {silent: true});
  const unregisterFirst = registerArgumentTag(first);
  const second = createParser(t);
  unregisterFirst();
  await assert.rejects(parseGridArguments(first, '{% linkgrid %}'), /unknown block tag/);
  assert.deepEqual(await parseGridArguments(second, '{% linkgrid /img.gif "::" %}'), ['/img.gif', '::']);
});

test('validates delimiters before processing records', () => {
  for (const delimiter of ['', null, 1, '\n', '\r', 'a\nb', '{{', 'x{%y', '{#']) {
    assert.throws(() => resolveLinkgridOptions({delimiter}), /linkgrid delimiter/);
  }
  for (const delimiter of [',', '::', ';', 'a a', '|']) {
    assert.equal(resolveLinkgridOptions({delimiter}).delimiter, delimiter);
  }
  assert.deepEqual(resolveLinkgridOptions(), {delimiter: '|', comment: '%'});
  assert.deepEqual(resolveLinkgridOptions({comment: ''}), {delimiter: '|', comment: ''});
  assert.throws(() => resolveLinkgridOptions({comment: null}), /linkgrid comment must be a string/);
});
