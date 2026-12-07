'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Hexo = require('hexo');

const registerFilter = require('../../src/injection/register-filter');
const registerTag = require('../../src/injection/register-tag');
const {parseGridArguments} = require('../../src/injection/linkgrid-options');

const marker = '{% generate_linkgrid %}';
const manualItem = 'Manual Blog | https://manual.example/ | Manual description | https://manual.example/icon.ico';
const generatedItem = 'Generated Blog | https://generated.example/ | Generated description | https://generated.example/icon.ico';

function createLink(overrides = {}) {
  return {
    siteName: 'Generated Blog',
    siteUrl: 'https://generated.example/',
    siteDescription: 'Generated description',
    faviconUrl: 'https://generated.example/icon.ico',
    ...overrides,
  };
}

function setup(t, getLinks = async () => [createLink()]) {
  const hexo = new Hexo('/tmp/blogroll-filter-test', {silent: true});
  const fetch = t.mock.fn(getLinks);
  const warn = t.mock.method(hexo.log, 'warn', () => {});
  const unregister = registerFilter(hexo, {blogrollPage: 'friends'}, {getBlogrollLinks: fetch});
  return {
    hexo,
    fetch,
    warn,
    unregister,
    render: data => hexo.execFilter('before_post_render', data, {context: hexo}),
  };
}

for (const newline of ['\n', '\r\n']) {
  test('replaces only the marker and preserves ' + JSON.stringify(newline) + ' line endings', async t => {
    const {render, fetch} = setup(t, async () => [
      createLink(),
      createLink({siteName: 'Second Blog'}),
    ]);
    const prefix = ['<!-- Preserve $& and $$ -->', '{% linkgrid %}', manualItem, '  '].join(newline);
    const suffix = ['  ', manualItem, '{% endlinkgrid %}', ''].join(newline);
    const content = prefix + marker + suffix;
    const data = {source: 'friends/index.md', content, _content: content, raw: content};

    assert.equal(await render(data), data);
    assert.equal(
      data.content,
      prefix + generatedItem + newline + generatedItem.replace('Generated Blog', 'Second Blog') + suffix,
    );
    assert.equal(data._content, content);
    assert.equal(data.raw, content);
    assert.equal(data._blogrollGenerated, true);
    assert.equal(fetch.mock.callCount(), 1);
  });
}

test('replaces a marker in a later grid without changing the first grid', async t => {
  const {render} = setup(t);
  const firstGrid = '{% linkgrid %}\n' + manualItem + '\n{% endlinkgrid %}';
  const content = firstGrid + '\n\n{% linkgrid %}\n' + marker + '\n{% endlinkgrid %}';
  const data = {source: 'friends/index.md', content};

  await render(data);

  assert.equal(
    data.content,
    firstGrid + '\n\n{% linkgrid %}\n' + generatedItem + '\n{% endlinkgrid %}',
  );
});

for (const name of ['linkgrid', 'lg']) {
  test('inherits delimiter and comment from ' + name, async t => {
    const {render} = setup(t, async () => [createLink({siteName: '#Name | detail'})]);
    const data = {
      source: 'friends/index.md',
      content: '{% ' + name + ' "/images/a b.gif" "::" "#" %}\n' + marker + '\n{% end' + name + ' %}',
    };
    await render(data);
    assert.ok(data.content.includes('&#35;Name | detail :: https://generated.example/ :: Generated description :: https://generated.example/icon.ico'));
  });

  test('uses the native default delimiter when ' + name + ' only specifies an image', async t => {
    const {render} = setup(t);
    const data = {source: 'friends/index.md', content: '{% ' + name + ' /img.gif %}\n' + marker + '\n{% end' + name + ' %}'};
    await render(data);
    assert.ok(data.content.includes(generatedItem));
  });
}

test('uses the marked grid parameters in a page containing both aliases', async t => {
  const {render} = setup(t, async () => [createLink({siteName: '#Generated'})]);
  const first = '{% linkgrid /img.gif , %}\nManual , https://manual.example/ , Description , /icon.ico\n{% endlinkgrid %}';
  const data = {source: 'friends/index.md', content: first + '\n\n{% lg /img.gif "::" "#" %}\n' + marker + '\n{% endlg %}'};
  await render(data);
  assert.ok(data.content.startsWith(first));
  assert.ok(data.content.includes('&#35;Generated :: https://generated.example/ :: Generated description :: https://generated.example/icon.ico'));
});

test('uses defaults for a form with an invalid or unclosed unmarked grid', async t => {
  const {render, fetch} = setup(t);
  for (const grid of ['{% lg /img.gif " " "#" %}\n{% endlg %}', '{% lg /img.gif , # %}']) {
    const data = {source: 'friends/index.md', content: '{% blogroll_submit_form %}\n' + grid};
    await render(data);
    assert.equal(data._blogrollGridOptions, undefined);
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test('uses the nearest grid context and restores the surrounding context after it closes', async t => {
  const {render} = setup(t);
  const data = {source: 'friends/index.md', content:
    '{% linkgrid /img.gif , %}\n{% lg /img.gif "::" %}\nInner\n{% endlg %}\n' + marker + '\n{% endlinkgrid %}'};
  await render(data);
  assert.ok(data.content.includes('Generated Blog , https://generated.example/ , Generated description , https://generated.example/icon.ico'));

  const nested = {source: 'friends/index.md', content:
    '{% linkgrid /img.gif , %}\n{% lg /img.gif "::" %}\n' + marker + '\n{% endlg %}\n{% endlinkgrid %}'};
  await render(nested);
  assert.ok(nested.content.includes('Generated Blog :: https://generated.example/ :: Generated description :: https://generated.example/icon.ico'));
});

test('does not retain grid parameters between renders', async t => {
  const {render} = setup(t);
  for (const [content, separator] of [
    ['{% lg /img.gif , # %}\n' + marker + '\n{% endlg %}', ' , '],
    ['{% linkgrid %}\n' + marker + '\n{% endlinkgrid %}', ' | '],
    [marker, ' | '],
  ]) {
    const data = {source: 'friends/index.md', content};
    await render(data);
    assert.ok(data.content.includes('Generated Blog' + separator + 'https://generated.example/'));
  }
});

test('ignores commented and quoted grid contexts', async t => {
  const {render} = setup(t);
  const examples = '<!-- {% lg /img.gif , # %} -->\n{{ "{% linkgrid /img.gif , # %}" }}\n';
  const data = {source: 'friends/index.md', content: examples + '{% lg /img.gif "::" %}\n' + marker + '\n{% endlg %}'};
  await render(data);
  assert.ok(data.content.startsWith(examples));
  assert.ok(data.content.includes('Generated Blog :: https://generated.example/'));
});

for (const delimiter of ['', '\n', '\r', '{{', '{%', '{#']) {
  test('rejects invalid resolved delimiter before fetching: ' + JSON.stringify(delimiter), async t => {
    const {render, fetch} = setup(t);
    // A quoted space survives Hexo token assembly and resolves to an empty argument.
    const argument = delimiter === '' ? '" "' : JSON.stringify(delimiter);
    const content = '{% lg /img.gif ' + argument + ' %}\n' + marker + '\n{% endlg %}';
    const data = {source: 'friends/index.md', content};
    await assert.rejects(render(data), /Invalid grid on friends\/index\.md: linkgrid delimiter/);
    assert.equal(fetch.mock.callCount(), 0);
    assert.equal(data.content, content);
  });
}

for (const [label, content] of [
  ['missing closer', '{% lg /img.gif , %}\n' + marker],
  ['wrong alias closer', '{% linkgrid %}\n' + marker + '\n{% endlg %}'],
  ['wrong long closer', '{% lg %}\n' + marker + '\n{% endlinkgrid %}'],
  ['malformed child', '{% linkgrid %}\n' + marker + '\n{% lg %}\n{% endlinkgrid %}\n{% endlinkgrid %}'],
  ['unclosed parent', '{% linkgrid %}\n{% lg %}\n' + marker + '\n{% endlg %}'],
]) {
  test('rejects a marked grid with a ' + label + ' before fetching', async t => {
    const {render, fetch} = setup(t);
    const data = {source: 'friends/index.md', content};
    await assert.rejects(render(data), /Invalid grid on friends\/index\.md/);
    assert.equal(fetch.mock.callCount(), 0);
    assert.equal(data.content, content);
  });
}

test('preserves a valid multiline argument containing a literal marker line', async t => {
  const {render, fetch} = setup(t);
  const content = '{% lg "first\n' + marker + '\nlast" "," %}\nManual\n{% endlg %}';
  const data = {source: 'friends/index.md', content};
  await render(data);
  assert.equal(data.content, content);
  assert.equal(fetch.mock.callCount(), 0);
});

test('reports unterminated grid quotes with a marker line before fetching', async t => {
  const {render, fetch} = setup(t);
  const content = '{% lg "unterminated %}\n' + marker + '\n{% endlg %}';
  const data = {source: 'friends/index.md', content};
  await assert.rejects(render(data), /Invalid grid on friends\/index\.md/);
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(data.content, content);
});

test('does not validate unused grid options', async t => {
  const {render, fetch} = setup(t);
  const content = '{% lg /img.gif " " %}\nManual entry\n{% endlg %}';
  const data = {source: 'friends/index.md', content};
  await render(data);
  assert.equal(data.content, content);
  assert.equal(fetch.mock.callCount(), 0);
});

test('preserves literal dollar signs in generated entries', async t => {
  const {render} = setup(t, async () => [createLink({siteName: 'Price $$ $& $1'})]);
  const data = {source: 'friends/index.md', content: marker};

  await render(data);

  assert.equal(data.content, generatedItem.replace('Generated Blog', () => 'Price $$ $&#38; $1'));
});

test('normalizes authored delimiters before inserting generated backticks', async t => {
  const name = String.fromCharCode(96).repeat(3) + ' Blog';
  const {render} = setup(t, async () => [createLink({siteName: name})]);
  const data = {source: 'friends/index.md', content: '{%- linkgrid -%}\n' + marker + '\n{%- endlinkgrid -%}'};
  await render(data);
  assert.equal(data.content, '{% linkgrid %}' + generatedItem.replace('Generated Blog', name) + '{% endlinkgrid %}');
});

test('does not fetch links when the target page has no marker or no grid', async t => {
  const {render, fetch} = setup(t);
  for (const content of [
    'An ordinary Markdown page.',
    '{% linkgrid %}\n' + manualItem + '\n{% endlinkgrid %}',
  ]) {
    const data = {source: 'friends/index.md', content};
    assert.equal(await render(data), data);
    assert.equal(data.content, content);
    assert.notEqual(data._blogrollGenerated, true);
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test('does not fetch links or change content on non-target pages', async t => {
  const {render, fetch} = setup(t);
  for (const source of ['other/index.md', '_posts/post.md', undefined]) {
    const data = {source, content: marker};
    assert.equal(await render(data), data);
    assert.equal(data.content, marker);
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test('matches target source paths with Windows separators', async t => {
  const {render, fetch} = setup(t);
  const data = {source: 'friends\\index.md', content: marker};
  await render(data);
  assert.equal(data.content, generatedItem);
  assert.equal(fetch.mock.callCount(), 1);
});

test('rejects duplicate active markers before requesting data', async t => {
  const {render, fetch} = setup(t);
  const content = '{% linkgrid %}\n' + marker + '\n' + marker + '\n{% endlinkgrid %}';
  const data = {source: 'friends/index.md', content};

  await assert.rejects(render(data), {
    message: 'Only one {% generate_linkgrid %} is allowed per page friends/index.md',
  });
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(data.content, content);
  assert.notEqual(data._blogrollGenerated, true);
});

test('removes the marker when the data source returns no links', async t => {
  const {render, fetch} = setup(t, async () => []);
  const data = {source: 'friends/index.md', content: 'Before\n' + marker + '\nAfter'};
  await render(data);
  assert.equal(data.content, 'Before\n\nAfter');
  assert.equal(data._blogrollGenerated, true);
  assert.equal(fetch.mock.callCount(), 1);
});

test('logs and skips invalid records while keeping valid generated entries', async t => {
  const {render, warn} = setup(t, async () => [
    createLink({siteUrl: 'javascript:alert(1)'}),
    createLink(),
  ]);
  const data = {source: 'friends/index.md', content: marker};
  await render(data);
  assert.equal(data.content, generatedItem);
  assert.equal(warn.mock.callCount(), 1);
  assert.match(warn.mock.calls[0].arguments[0], /only accepts HTTP and HTTPS URLs or relative references/);
});

test('propagates fetch failures without changing source content', async t => {
  const failure = new Error('Data source unavailable');
  const {render} = setup(t, async () => {throw failure;});
  const data = {source: 'friends/index.md', content: marker};
  await assert.rejects(render(data), error => error === failure);
  assert.equal(data.content, marker);
  assert.notEqual(data._blogrollGenerated, true);
});

test('unregisters the preprocessing filter', async t => {
  const {hexo, render, fetch, unregister} = setup(t);
  assert.equal(hexo.extend.filter.list('before_post_render').length, 1);
  assert.equal(hexo.extend.filter.list('after_post_render').length, 0);
  unregister();
  const data = {source: 'friends/index.md', content: marker};
  await render(data);
  assert.equal(data.content, marker);
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(hexo.extend.filter.list('before_post_render').length, 0);
  await assert.rejects(parseGridArguments(hexo, '{% lg %}'), /unknown block tag/);
});

test('registers a synchronous empty tag and replaces it safely on later builds', async () => {
  const hexo = new Hexo('/tmp/blogroll-tag-test', {silent: true});
  for (let build = 0; build < 3; build++) {
    registerTag(hexo);
    assert.equal(await hexo.extend.tag.render('Before' + marker + marker + 'After'), 'BeforeAfter');
  }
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
  test('preserves marker examples inside ' + name + ' and replaces the active marker', async t => {
    const {render, fetch} = setup(t);
    const example = wrap(marker);
    const data = {source: 'friends/index.md', content: example + '\n\n' + marker};
    await render(data);
    assert.equal(data.content, example + '\n\n' + generatedItem);
    assert.equal(fetch.mock.callCount(), 1);
  });

  test('does not fetch links for markers found only in ' + name, async t => {
    const {render, fetch} = setup(t);
    const content = wrap(marker);
    const data = {source: 'friends/index.md', content};
    await render(data);
    assert.equal(data.content, content);
    assert.equal(fetch.mock.callCount(), 0);
  });
}

test('preserves markers inside unterminated literal regions', async t => {
  const {render, fetch} = setup(t);
  for (const prefix of ['<!--\n', '{#\n', '{% raw %}\n', '{% verbatim %}\n', '<code>']) {
    const content = prefix + marker;
    const data = {source: 'friends/index.md', content};
    await render(data);
    assert.equal(data.content, content);
  }
  assert.equal(fetch.mock.callCount(), 0);
});
