'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {text: consume} = require('node:stream/consumers');
const Hexo = require('hexo');
const {JSDOM} = require('jsdom');

const LinkSource = require('../../src/sources/link-source');
const pluginPackage = require('../../package.json');

const pluginRoot = path.resolve(__dirname, '../..');

const markdown = [
  '---',
  'title: Friends',
  '---',
  '{% linkgrid %}',
  'Manual Blog | https://manual.example/ | Manual link | https://manual.example/favicon.ico',
  '{% generate_linkgrid %}',
  '{% endlinkgrid %}',
  '',
  '<!-- more -->',
  '',
  'Content after excerpt.',
  '',
].join('\n');

function createLink(siteName) {
  return {
    siteName,
    siteUrl: 'https://generated.example/',
    siteDescription: 'Generated description',
    faviconUrl: 'https://generated.example/favicon.ico',
  };
}

function setBuildSecret(t, secret) {
  const previous = process.env.BLOGROLL_BUILD_SECRET;
  process.env.BLOGROLL_BUILD_SECRET = secret;
  t.after(() => {
    if (previous === undefined) delete process.env.BLOGROLL_BUILD_SECRET;
    else process.env.BLOGROLL_BUILD_SECRET = previous;
  });
}

async function createSite(t, blogroll, sourceMarkdown = markdown) {
  const base = await fs.mkdtemp(
    path.join(os.tmpdir(), 'blogroll-test-'),
  );
  let hexo = new Hexo(base, {silent: true});

  t.after(async () => {
    try {
      await hexo.exit();
    } finally {
      await fs.rm(base, {recursive: true, force: true});
    }
  });

  await fs.mkdir(path.join(base, 'source/friends'), {
    recursive: true,
  });

  // install plugins, rendered and theme for the temporary site
  const packages = {
    [pluginPackage.name]: pluginRoot,
    'hexo-renderer-marked': path.dirname(
      require.resolve('hexo-renderer-marked/package.json'),
    ),
    'hexo-theme-next': path.dirname(
      require.resolve('hexo-theme-next/package.json'),
    ),
  };

  for (const [name, target] of Object.entries(packages)) {
    const destination = path.join(base, 'node_modules', name);

    await fs.mkdir(path.dirname(destination), {
      recursive: true,
    });

    await fs.symlink(
      target,
      destination,
      process.platform === 'win32' ? 'junction' : 'dir',
    );
  }

  await fs.writeFile(
    path.join(base, 'package.json'),
    JSON.stringify({
      name: 'blogroll-test-site',
      private: true,
      hexo: {version: Hexo.version},
      dependencies: Object.fromEntries(
        Object.keys(packages).map(name => [name, '*']),
      ),
    }),
  );

  await fs.writeFile(
    path.join(base, '_config.yml'),
    'theme: next\nurl: https://fixture.example/\nexternal_link:\n  enable: true\n  field: post\n',
  );

  await fs.writeFile(
    path.join(base, '_config.next.yml'),
    JSON.stringify({blogroll}),
  );

  const sourceFile = path.join(base, 'source/friends/index.md');
  await fs.writeFile(sourceFile, sourceMarkdown);

  await hexo.init();

  async function restart(blogroll) {
    await hexo.exit();
    await fs.writeFile(path.join(base, '_config.next.yml'), JSON.stringify({blogroll}));
    hexo = new Hexo(base, {silent: true});
    await hexo.init();
    return hexo;
  }

  return {hexo, sourceFile, restart};
}

test('refreshes cached links across builds without duplicate filters or entries', async t => {
  let links = [];

  t.mock.method(globalThis, 'fetch', async () => Response.json(links));
  setBuildSecret(t, '');

  const {hexo, sourceFile} = await createSite(t, {
    enable: true,
    serverURL: 'http://localhost:4000',
    blogrollPage: 'friends',
    turnstileSiteKey: '1x00000000000000000000AA',
  });

  // Record both filter counts before the first theme injection.
  const stages = ['before_post_render', 'after_post_render'];
  const baseline = stages.map(stage => hexo.extend.filter.list(stage).length);

  const versions = ['Generated A', 'Generated B', 'Generated C'];

  for (const [index, name] of versions.entries()) {
    links = [createLink(name)];
    const secret = `test-build-secret-${index}`;
    process.env.BLOGROLL_BUILD_SECRET = secret;

    // Re-generate with the same Hexo instance,
    // without editing any source files and executing hexo clean
    await hexo.load();
    const {calls} = globalThis.fetch.mock;
    assert.equal(calls.length, index + 1);
    const [endpoint, options] = calls.at(-1).arguments;
    assert.equal(endpoint.href, 'http://localhost:4000/api/v1/sites');
    assert.deepEqual(options, {
      headers: {Authorization: `Bearer ${secret}`},
      redirect: 'error',
    });
    const html = await consume(hexo.route.get('friends/index.html'));
    assert.ok(html.includes('Manual Blog'));
    assert.ok(html.includes(name));
    assert.ok(!html.includes(secret));

    const page = hexo.model('Page').findOne({
      source: 'friends/index.md',
    });

    for (const field of ['content', 'excerpt']) {
      assert.ok(page[field].includes(name), `${field} should contain the current generated link: ${name}`);

      const dom = new JSDOM(page[field]);
      t.after(() => dom.window.close());
      const link = dom.window.document.querySelector('a[href="https://generated.example/"]');
      assert.equal(link?.getAttribute('target'), '_blank');
      assert.ok(link.relList.contains('noopener'));

      for (const other of versions.filter(value => value !== name)) {
        assert.ok(!page[field].includes(other), `${field} should not contain a stale generated link: ${other}`);
      }
    }

    assert.ok(
      page.more.includes('Content after excerpt.'),
      'more should contain the content after the excerpt separator');

    for (const version of versions) {
      assert.ok(
        !page.more.includes(version),
        'more should not contain links from before the excerpt separator');
    }

    assert.ok(page.content.includes('Manual Blog'));

    // Expecting 2 items in the generated linkgrid - existing one and the generated one
    assert.equal(
      (page.content.match(/link-grid-container/g) ?? []).length,
      2,
    );

    // Keep one preprocessing filter and no HTML injection filter.
    assert.deepEqual(
      stages.map(stage => hexo.extend.filter.list(stage).length),
      baseline.map((count, index) => count + (index === 0 ? 1 : 0)),
    );
  }

  assert.equal(
    await fs.readFile(sourceFile, 'utf8'),
    markdown,
  );
});

test('does not fetch links or register a render filter when disabled', async t => {
  setBuildSecret(t, '');
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json([]));

  const {hexo} = await createSite(t, {enable: false});

  const stages = ['before_post_render', 'after_post_render'];
  const baseline = stages.map(stage => hexo.extend.filter.list(stage).length);

  await hexo.load();

  assert.equal(fetch.mock.callCount(), 0);

  assert.deepEqual(
    stages.map(stage => hexo.extend.filter.list(stage).length),
    baseline,
  );

  const page = hexo.model('Page').findOne({
    source: 'friends/index.md',
  });

  assert.ok(page.content.includes('Manual Blog'));
});

const enabledConfig = {
  enable: true,
  serverURL: 'https://api.example.com',
  blogrollPage: 'friends',
  turnstileSiteKey: '1x00000000000000000000AA',
};

function rendersFor(mock, source) {
  return mock.mock.calls.filter(call => call.arguments[1]?.source === source).length;
}

for (const [label, config] of [
  ['the configured manual page', enabledConfig],
  ['an ordinary non-target page', {...enabledConfig, blogrollPage: 'other'}],
]) {
  test('keeps cached content for ' + label + ' without plugin tags', async t => {
    const sourceMock = t.mock.method(LinkSource.prototype, 'getBlogrollLinks', async () => []);
    const sourceMarkdown = parameterMarkdown(grid([manualItem]));
    const {hexo, sourceFile} = await createSite(t, config, sourceMarkdown);
    const render = t.mock.method(hexo.post, 'render');

    await hexo.load();
    assert.equal(rendersFor(render, 'friends/index.md'), 1);
    const content = hexo.model('Page').findOne({source: 'friends/index.md'}).content;

    await hexo.load();

    assert.equal(rendersFor(render, 'friends/index.md'), 1);
    assert.equal(hexo.model('Page').findOne({source: 'friends/index.md'}).content, content);
    assert.equal(sourceMock.mock.callCount(), 0);
    assert.equal(await fs.readFile(sourceFile, 'utf8'), sourceMarkdown);
  });
}

test('refreshes form-only pages and applies language and disable changes after restart', async t => {
  const sourceMock = t.mock.method(LinkSource.prototype, 'getBlogrollLinks', async () => []);
  const sourceMarkdown = '---\ntitle: Friends\n---\n{% blogroll_submit_form %}';
  const site = await createSite(t, enabledConfig, sourceMarkdown);
  const render = t.mock.method(site.hexo.post, 'render');
  const formLanguage = hexo => {
    const page = hexo.model('Page').findOne({source: 'friends/index.md'});
    const dom = new JSDOM(page.content);
    t.after(() => dom.window.close());
    return dom.window.document.querySelector('form')?.lang;
  };

  await site.hexo.load();
  assert.equal(formLanguage(site.hexo), 'zh-hans');
  await site.hexo.load();
  assert.equal(rendersFor(render, 'friends/index.md'), 2);

  const english = await site.restart({...enabledConfig, lang: 'en'});
  await english.load();
  assert.equal(formLanguage(english), 'en');

  const disabled = await site.restart({enable: false});
  await disabled.load();
  assert.equal(formLanguage(disabled), undefined);
  assert.equal(sourceMock.mock.callCount(), 0);
  assert.equal(await fs.readFile(site.sourceFile, 'utf8'), sourceMarkdown);
});

test('does not statically inject the Turnstile SDK into ordinary page HTML', async t => {
  const {hexo} = await createSite(t, enabledConfig, '---\ntitle: Friends\n---\nManual page.');
  await hexo.load();
  const html = await consume(hexo.route.get('friends/index.html'));
  const dom = new JSDOM(html);
  t.after(() => dom.window.close());

  assert.equal(
    dom.window.document.querySelector('script[src^="https://challenges.cloudflare.com/turnstile/v0/api.js"]'),
    null,
  );
  assert.ok(html.includes('window.blogrollCaptcha'));
});

test('preserves an authored excerpt while refreshing generated content', async t => {
  let name = 'Generated A';
  t.mock.method(LinkSource.prototype, 'getBlogrollLinks', async () => [createLink(name)]);
  const sourceMarkdown = markdown.replace(
    'title: Friends',
    'title: Friends\nexcerpt: "<p>Authored summary.</p>"',
  );
  const {hexo, sourceFile} = await createSite(t, enabledConfig, sourceMarkdown);

  for (name of ['Generated A', 'Generated B']) {
    await hexo.load();
    const page = hexo.model('Page').findOne({source: 'friends/index.md'});
    assert.equal(page.excerpt, '<p>Authored summary.</p>');
    assert.ok(page.content.includes(name));
    assert.ok(page.more.includes(name));
    if (name === 'Generated B') assert.ok(!page.content.includes('Generated A'));
  }

  assert.equal(await fs.readFile(sourceFile, 'utf8'), sourceMarkdown);
});

for (const [name, nextConfig] of [
  ['disabling the plugin', {enable: false}],
  ['changing the target page', {...enabledConfig, blogrollPage: 'links'}],
]) {
  test('clears cached generated links after restarting and ' + name, async t => {
    const sourceMock = t.mock.method(
      LinkSource.prototype,
      'getBlogrollLinks',
      async () => [createLink('Generated Blog')],
    );
    const site = await createSite(t, enabledConfig);

    await site.hexo.load();
    const originalPage = site.hexo.model('Page').findOne({source: 'friends/index.md'});
    assert.ok(originalPage.content.includes('Generated Blog'));
    assert.equal(originalPage._blogrollGenerated, true);

    if (nextConfig.enable) {
      const newSource = path.join(site.hexo.source_dir, 'links/index.md');
      await fs.mkdir(path.dirname(newSource), {recursive: true});
      await fs.writeFile(newSource, markdown);
    }

    const restarted = await site.restart(nextConfig);
    await restarted.load();

    const oldPage = restarted.model('Page').findOne({source: 'friends/index.md'});
    for (const field of ['content', 'excerpt', 'more']) {
      assert.ok(!oldPage[field].includes('Generated Blog'));
    }
    assert.ok(oldPage.content.includes('Manual Blog'));
    assert.equal(oldPage._blogrollGenerated, false);
    assert.equal(sourceMock.mock.callCount(), nextConfig.enable ? 2 : 1);
    assert.equal(await fs.readFile(site.sourceFile, 'utf8'), markdown);

    if (nextConfig.enable) {
      const newPage = restarted.model('Page').findOne({source: 'links/index.md'});
      assert.ok(newPage.content.includes('Generated Blog'));
      assert.ok(newPage.excerpt.includes('Generated Blog'));
      assert.equal(newPage._blogrollGenerated, true);
    }
  });
}

const manualItem = 'Manual Blog | https://manual.example/ | Manual link | https://manual.example/favicon.ico';
const manualGrid = '{% linkgrid %}\n' + manualItem + '\n{% generate_linkgrid %}\n{% endlinkgrid %}';
const exampleCases = [
  ['HTML comments', '<!--\n' + manualGrid + '\n-->'],
  ['Nunjucks comments', '{#\n' + manualGrid + '\n#}'],
  ['raw blocks', '{% raw %}\n' + manualGrid + '\n{% endraw %}'],
  ['verbatim blocks', '{% verbatim %}\n' + manualGrid + '\n{% endverbatim %}'],
  ['highlighted backtick fences', '```\n' + manualGrid + '\n```'],
  ['unhighlighted backtick fences', '```\n' + manualGrid + '\n```'],
  ['unhighlighted tilde fences', '~~~\n' + manualGrid + '\n~~~'],
  ['unhighlighted longer closing fences', '```\n' + manualGrid + '\n````'],
  ['inline code spans', '`' + manualGrid + '`'],
  ['HTML code elements', '<pre><code>' + manualGrid + '</code></pre>'],
];

for (const [name, example] of exampleCases) {
  test('renders generated links in the active grid after ' + name, async t => {
    t.mock.method(LinkSource.prototype, 'getBlogrollLinks', async () => [createLink('Generated Blog')]);
    const sourceMarkdown = '---\ntitle: Friends\n---\n' + example + '\n\n' + manualGrid + '\n';
    const {hexo, sourceFile} = await createSite(t, enabledConfig, sourceMarkdown);
    if (name.startsWith('unhighlighted')) hexo.config.syntax_highlighter = '';

    await hexo.load();

    const page = hexo.model('Page').findOne({source: 'friends/index.md'});
    const dom = new JSDOM(page.content);
    t.after(() => dom.window.close());

    assert.deepEqual(
      [...dom.window.document.querySelectorAll('.link-grid-container > p:first-of-type')]
        .map(node => node.textContent),
      ['Manual Blog', 'Generated Blog'],
    );
    assert.equal((page.content.match(/Generated Blog/g) ?? []).length, 1);
    assert.equal(await fs.readFile(sourceFile, 'utf8'), sourceMarkdown);
  });
}

for (const [opening, closing] of [
  ['{%- linkgrid -%}', '{%- endlinkgrid -%}'],
  ['{%- linkgrid %}', '{% endlinkgrid -%}'],
  ['{% linkgrid -%}', '{%- endlinkgrid %}'],
  ['{%-linkgrid-%}', '{%-endlinkgrid-%}'],
]) {
  test('renders NexT linkgrid with whitespace control: ' + opening + ' ' + closing, async t => {
    t.mock.method(LinkSource.prototype, 'getBlogrollLinks', async () => [createLink('Generated Blog')]);
    const sourceMarkdown = '---\ntitle: Friends\n---\n' + opening + '\n' + manualItem + '\n{% generate_linkgrid %}\n' + closing;
    const {hexo, sourceFile} = await createSite(t, enabledConfig, sourceMarkdown);

    await hexo.load();

    const page = hexo.model('Page').findOne({source: 'friends/index.md'});
    const dom = new JSDOM(page.content);
    t.after(() => dom.window.close());

    assert.deepEqual(
      [...dom.window.document.querySelectorAll('.link-grid-container > p:first-of-type')]
        .map(node => node.textContent),
      ['Manual Blog', 'Generated Blog'],
    );
    assert.equal(await fs.readFile(sourceFile, 'utf8'), sourceMarkdown);
  });
}

test('renders percent-prefixed names while preserving handwritten NexT comments', async t => {
  t.mock.method(LinkSource.prototype, 'getBlogrollLinks', async () => [
    createLink('%Percent Blog'),
    createLink('Normal Blog'),
  ]);
  const sourceMarkdown = '---\ntitle: Friends\n---\n{% linkgrid %}\n' + manualItem +
    '\n{% generate_linkgrid %}\n% Hidden Blog | https://hidden.example/ | Hidden | https://hidden.example/icon.ico\n{% endlinkgrid %}\n';
  const {hexo, sourceFile} = await createSite(t, enabledConfig, sourceMarkdown);

  await hexo.load();

  const page = hexo.model('Page').findOne({source: 'friends/index.md'});
  const dom = new JSDOM(page.content);
  t.after(() => dom.window.close());

  assert.deepEqual(
    [...dom.window.document.querySelectorAll('.link-grid-container > p:first-of-type')]
      .map(node => node.textContent),
    ['Manual Blog', '%Percent Blog', 'Normal Blog'],
  );
  assert.equal(await fs.readFile(sourceFile, 'utf8'), sourceMarkdown);
});

const generationMarker = '{% generate_linkgrid %}';

function grid(items) {
  return '{% linkgrid %}\n' + items.join('\n') + '\n{% endlinkgrid %}';
}

function renderedGridNames(t, content) {
  const dom = new JSDOM(content);
  t.after(() => dom.window.close());
  return [...dom.window.document.querySelectorAll('.link-grid')].map(element =>
    [...element.querySelectorAll('.link-grid-container > p:first-of-type')]
      .map(node => node.textContent),
  );
}

const beforeItem = manualItem.replace('Manual Blog', 'Before Blog');
const afterItem = manualItem.replace('Manual Blog', 'After Blog');

for (const [position, items, expected] of [
  ['beginning', [generationMarker, beforeItem, afterItem], ['Generated Blog', 'Before Blog', 'After Blog']],
  ['middle', [beforeItem, generationMarker, afterItem], ['Before Blog', 'Generated Blog', 'After Blog']],
  ['end', [beforeItem, afterItem, generationMarker], ['Before Blog', 'After Blog', 'Generated Blog']],
  ['empty grid', [generationMarker], ['Generated Blog']],
]) {
  test('renders generated entries at the marker position: ' + position, async t => {
    const sourceMock = t.mock.method(LinkSource.prototype, 'getBlogrollLinks', async () => [createLink('Generated Blog')]);
    const sourceMarkdown = '---\ntitle: Friends\n---\n' + grid(items);
    const {hexo, sourceFile} = await createSite(t, enabledConfig, sourceMarkdown);

    await hexo.load();

    const page = hexo.model('Page').findOne({source: 'friends/index.md'});
    assert.deepEqual(renderedGridNames(t, page.content), [expected]);
    assert.equal(sourceMock.mock.callCount(), 1);
    assert.ok(!page.content.includes(generationMarker));
    assert.equal(await fs.readFile(sourceFile, 'utf8'), sourceMarkdown);
  });
}

test('renders only into the marked grid and preserves the other grids', async t => {
  t.mock.method(LinkSource.prototype, 'getBlogrollLinks', async () => [createLink('Generated Blog')]);
  const first = grid([beforeItem]);
  const second = '{%- linkgrid -%}\n' + manualItem + '\n' + generationMarker + '\n{%- endlinkgrid -%}';
  const third = '{%- linkgrid -%}\n' + afterItem + '\n{%- endlinkgrid -%}';
  const sourceMarkdown = '---\ntitle: Friends\n---\n' + first + '\n\n' + second + '\n\n' + third;
  const {hexo, sourceFile} = await createSite(t, enabledConfig, sourceMarkdown);

  await hexo.load();

  const page = hexo.model('Page').findOne({source: 'friends/index.md'});
  assert.deepEqual(renderedGridNames(t, page.content), [
    ['Before Blog'],
    ['Manual Blog', 'Generated Blog'],
    ['After Blog'],
  ]);
  assert.equal(await fs.readFile(sourceFile, 'utf8'), sourceMarkdown);
});

for (const [name, body, expected] of [
  ['a grid without a marker', grid([manualItem]), [['Manual Blog']]],
  ['a page without a grid', 'An ordinary Markdown page.', []],
]) {
  test('does not fetch or append entries for ' + name, async t => {
    setBuildSecret(t, '');
    const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json([]));
    const sourceMarkdown = '---\ntitle: Friends\n---\n' + body;
    const {hexo, sourceFile} = await createSite(t, enabledConfig, sourceMarkdown);

    await hexo.load();

    const page = hexo.model('Page').findOne({source: 'friends/index.md'});
    assert.deepEqual(renderedGridNames(t, page.content), expected);
    assert.equal(fetch.mock.callCount(), 0);
    assert.equal(page._blogrollGenerated, false);
    assert.equal(await fs.readFile(sourceFile, 'utf8'), sourceMarkdown);
  });
}

test('preserves a fenced marker example without requesting links', async t => {
  const sourceMock = t.mock.method(LinkSource.prototype, 'getBlogrollLinks', async () => []);
  const fence = String.fromCharCode(96).repeat(3);
  const sourceMarkdown = '---\ntitle: Friends\n---\n' + fence + '\n' + generationMarker + '\n' + fence +
    '\n\n' + grid([manualItem]);
  const {hexo} = await createSite(t, enabledConfig, sourceMarkdown);
  hexo.config.syntax_highlighter = '';

  await hexo.load();

  const page = hexo.model('Page').findOne({source: 'friends/index.md'});
  const dom = new JSDOM(page.content);
  t.after(() => dom.window.close());
  assert.equal(dom.window.document.querySelector('code').textContent.trim(), generationMarker);
  assert.equal(sourceMock.mock.callCount(), 0);
  assert.deepEqual(renderedGridNames(t, page.content), [['Manual Blog']]);
});

for (const [label, body] of [
  ['one grid', grid([generationMarker, manualItem, generationMarker])],
  ['separate grids', grid([generationMarker]) + '\n\n' + grid([generationMarker])],
]) {
  test('rejects duplicate active markers across ' + label + ' before fetching', async t => {
    const sourceMock = t.mock.method(LinkSource.prototype, 'getBlogrollLinks', async () => []);
    const sourceMarkdown = '---\ntitle: Friends\n---\n' + body;
    const {hexo, sourceFile} = await createSite(t, enabledConfig, sourceMarkdown);

    await assert.rejects(hexo.load(), /Only one \{% generate_linkgrid %\} is allowed per page friends\/index\.md/);

    assert.equal(sourceMock.mock.callCount(), 0);
    assert.equal(await fs.readFile(sourceFile, 'utf8'), sourceMarkdown);
  });
}

for (const [name, config] of [
  ['disabled', {enable: false}],
  ['outside the configured page', {...enabledConfig, blogrollPage: 'other'}],
]) {
  test('omits generation tags without fetching when ' + name, async t => {
    const sourceMock = t.mock.method(LinkSource.prototype, 'getBlogrollLinks', async () => []);
    const sourceMarkdown = '---\ntitle: Friends\n---\n' + grid([manualItem, generationMarker, generationMarker]);
    const {hexo, sourceFile} = await createSite(t, config, sourceMarkdown);

    await hexo.load();

    const page = hexo.model('Page').findOne({source: 'friends/index.md'});
    assert.equal(sourceMock.mock.callCount(), 0);
    assert.deepEqual(renderedGridNames(t, page.content), [['Manual Blog']]);
    assert.ok(!page.content.includes(generationMarker));
    assert.equal(await fs.readFile(sourceFile, 'utf8'), sourceMarkdown);
  });
}

test('renders generated backticks inside a whitespace-controlled grid', async t => {
  const name = String.fromCharCode(96).repeat(3) + ' Blog';
  t.mock.method(LinkSource.prototype, 'getBlogrollLinks', async () => [createLink(name)]);
  const sourceMarkdown = '---\ntitle: Friends\n---\n{%- linkgrid -%}\n' + generationMarker + '\n{%- endlinkgrid -%}';
  const {hexo} = await createSite(t, enabledConfig, sourceMarkdown);

  await hexo.load();

  const page = hexo.model('Page').findOne({source: 'friends/index.md'});
  assert.deepEqual(renderedGridNames(t, page.content), [[name]]);
});

test('keeps handwritten entries when the data source returns no records', async t => {
  setBuildSecret(t, 'test-build-secret');
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json([]));
  const {hexo} = await createSite(t, enabledConfig);

  await hexo.load();

  const page = hexo.model('Page').findOne({source: 'friends/index.md'});
  assert.deepEqual(renderedGridNames(t, page.content), [['Manual Blog']]);
  assert.ok(!page.content.includes(generationMarker));
  assert.equal(page._blogrollGenerated, true);
  assert.equal(fetch.mock.callCount(), 1);
});

for (const [label, respond, message] of [
  ['a failed request', () => Promise.reject(new Error('Network unavailable')), /Could not request the approved blogroll links/],
  ['an unsuccessful HTTP response', () => new Response(null, {status: 401}), /HTTP 401/],
  ['invalid JSON', () => new Response('<html>upstream error</html>'), /invalid JSON/],
  ['a non-array JSON root', () => Response.json({sites: []}), /must be an array/],
]) {
  test('fails generation for ' + label, async t => {
    setBuildSecret(t, 'test-build-secret');
    const fetch = t.mock.method(globalThis, 'fetch', respond);
    const {hexo, sourceFile} = await createSite(t, enabledConfig);

    await assert.rejects(hexo.load(), message);
    assert.equal(fetch.mock.callCount(), 1);
    assert.equal(await fs.readFile(sourceFile, 'utf8'), markdown);
  });
}

test('requires a build secret only when the configured page generates links', async t => {
  setBuildSecret(t, '');
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json([]));
  const {hexo, sourceFile} = await createSite(t, enabledConfig, '---\ntitle: Friends\n---\n{% blogroll_submit_form %}');

  await hexo.load();
  const html = await consume(hexo.route.get('friends/index.html'));
  assert.match(html, /data-blogroll-delimiter="\|"/);
  await fs.writeFile(sourceFile, markdown);
  await assert.rejects(hexo.load(), /BLOGROLL_BUILD_SECRET is required/);
  assert.equal(fetch.mock.callCount(), 0);
});

test('escapes generated text and skips invalid records before NexT renders it', async t => {
  const name = '% <script>alert(1)</script> {% invalid_tag %} $$ $&';
  t.mock.method(LinkSource.prototype, 'getBlogrollLinks', async () => [
    {...createLink('Invalid Blog'), siteUrl: 'javascript:alert(1)'},
    createLink(name),
  ]);
  const {hexo} = await createSite(t, enabledConfig);
  const warnings = t.mock.method(hexo.log, 'warn', () => {});

  await hexo.load();

  const page = hexo.model('Page').findOne({source: 'friends/index.md'});
  assert.deepEqual(renderedGridNames(t, page.content), [['Manual Blog', name]]);
  const dom = new JSDOM(page.content);
  t.after(() => dom.window.close());
  assert.equal(dom.window.document.querySelector('script'), null);
  assert.equal(warnings.mock.callCount(), 1);
  assert.match(warnings.mock.calls[0].arguments[0], /only accepts HTTP and HTTPS URLs or relative references/);
});

test('renders imported URLs and applies the active NexT defaults for blank fields', async t => {
  const links = [
    {
      siteName: 'Imported relative links',
      siteUrl: '../博客',
      siteDescription: '',
      faviconUrl: '../icons/图标.png',
    },
    {
      siteName: 'Imported HTTP link',
      siteUrl: 'http://EXAMPLE.com:80',
      siteDescription: '',
      faviconUrl: '',
    },
  ];
  t.mock.method(LinkSource.prototype, 'getBlogrollLinks', async () => links);
  const sourceMarkdown = parameterMarkdown(parameterGrid('lg', ' /img/custom.gif', [generationMarker]));
  const {hexo, sourceFile} = await createSite(t, enabledConfig, sourceMarkdown);

  await hexo.load();

  const page = hexo.model('Page').findOne({source: 'friends/index.md'});
  assert.deepEqual(renderedRecords(t, page.content), [[
    {...links[0], siteDescription: links[0].siteUrl},
    {...links[1], siteDescription: links[1].siteUrl, faviconUrl: '/img/custom.gif'},
  ]]);
  assert.equal(await fs.readFile(sourceFile, 'utf8'), sourceMarkdown);
});

test('renders multiple generated entries from CRLF Markdown without changing the file', async t => {
  t.mock.method(LinkSource.prototype, 'getBlogrollLinks', async () => [
    createLink('Generated A'),
    createLink('Generated B'),
  ]);
  const sourceMarkdown = markdown.replaceAll('\n', '\r\n');
  const {hexo, sourceFile} = await createSite(t, enabledConfig, sourceMarkdown);

  await hexo.load();

  const page = hexo.model('Page').findOne({source: 'friends/index.md'});
  assert.deepEqual(renderedGridNames(t, page.content), [['Manual Blog', 'Generated A', 'Generated B']]);
  assert.equal(await fs.readFile(sourceFile, 'utf8'), sourceMarkdown);
});

test('keeps generated links after the excerpt separator in the more field', async t => {
  t.mock.method(LinkSource.prototype, 'getBlogrollLinks', async () => [createLink('Generated Blog')]);
  const sourceMarkdown = '---\ntitle: Friends\n---\n' + grid([manualItem]) + '\n\n<!-- more -->\n\n' +
    grid([generationMarker]);
  const {hexo} = await createSite(t, enabledConfig, sourceMarkdown);

  await hexo.load();

  const page = hexo.model('Page').findOne({source: 'friends/index.md'});
  assert.ok(page.excerpt.includes('Manual Blog'));
  assert.ok(!page.excerpt.includes('Generated Blog'));
  assert.ok(page.more.includes('Generated Blog'));
});

test('stops fetching and clears generated content when the marker is removed', async t => {
  const sourceMock = t.mock.method(LinkSource.prototype, 'getBlogrollLinks', async () => [createLink('Generated Blog')]);
  const {hexo, sourceFile} = await createSite(t, enabledConfig);
  const render = t.mock.method(hexo.post, 'render');

  await hexo.load();
  assert.equal(sourceMock.mock.callCount(), 1);
  assert.ok(hexo.model('Page').findOne({source: 'friends/index.md'}).content.includes('Generated Blog'));

  const withoutMarker = markdown.replace('  ' + generationMarker, '').replace(generationMarker + '\n', '');
  await fs.writeFile(sourceFile, withoutMarker);
  await hexo.load();

  const page = hexo.model('Page').findOne({source: 'friends/index.md'});
  assert.equal(sourceMock.mock.callCount(), 1);
  assert.deepEqual(renderedGridNames(t, page.content), [['Manual Blog']]);
  assert.ok(!page.excerpt.includes('Generated Blog'));
  assert.equal(page._blogrollGenerated, false);
  assert.equal(await fs.readFile(sourceFile, 'utf8'), withoutMarker);
  await hexo.load();
  assert.equal(rendersFor(render, 'friends/index.md'), 2);
  assert.equal(sourceMock.mock.callCount(), 1);
});

function parameterGrid(name, args, rows, controlled = false) {
  const opening = controlled ? '{%- ' + name + args + ' -%}' : '{% ' + name + args + ' %}';
  const closing = controlled ? '{%- end' + name + ' -%}' : '{% end' + name + ' %}';
  return opening + '\n' + rows.join('\n') + '\n' + closing;
}

function parameterMarkdown(body) {
  return '---\ntitle: Friends\n---\n' + body + '\n\n<!-- more -->\n\nTail content.\n';
}

function renderedRecords(t, content) {
  const dom = new JSDOM(content);
  t.after(() => dom.window.close());
  return [...dom.window.document.querySelectorAll('.link-grid')].map(element =>
    [...element.querySelectorAll('.link-grid-container')].map(row => ({
      siteName: row.querySelectorAll('p')[0].textContent,
      siteDescription: row.querySelectorAll('p')[1].textContent,
      siteUrl: row.querySelector('a').getAttribute('href'),
      faviconUrl: row.querySelector('object').getAttribute('data'),
    })),
  );
}

const parameterCases = [
  [
    "both quote characters",
    " \"/images/a\\\"b'c.gif\" \",\" \"#\"",
    ",",
    "#",
    "#Generated Blog",
    "Description"
  ],
  [
    "blank comment",
    " /img.gif \",\" \" \"",
    ",",
    "",
    "%Generated Blog",
    "Description"
  ],
  [
    "defaults",
    "",
    "|",
    "%",
    "%Generated Blog",
    "Generated description"
  ],
  [
    "image only",
    " /img.gif",
    "|",
    "%",
    "%Generated Blog",
    "Generated description"
  ],
  [
    "comma and comment",
    " /img.gif , #",
    ",",
    "#",
    "#Generated | Blog",
    "Description | detail"
  ],
  [
    "quoted multi-character delimiter",
    " \"/images/a b.gif\" \"::\" \"#\"",
    "::",
    "#",
    "#Generated | Blog",
    "Description | detail"
  ],
  [
    "escaped quote",
    " \"/images/a\\\"b.gif\" \",\" \"#\"",
    ",",
    "#",
    "#Generated Blog",
    "Description"
  ],
  [
    "empty image token",
    " \"\" \",\"",
    "|",
    "%",
    "Generated Blog",
    "Description"
  ],
  [
    "empty delimiter token",
    " /img.gif \"\" \"#\"",
    "#",
    "%",
    "Generated Blog",
    "Description"
  ],
  [
    "delimiter containing spaces",
    " /img.gif \"a a\" \"##\"",
    "a a",
    "##",
    "##Generated Blog",
    "Description"
  ],
  [
    "closing tag delimiter literal",
    " /img.gif \"%}\" \"#\"",
    "%}",
    "#",
    "#Generated Blog",
    "Description"
  ]
];

for (const name of ['linkgrid', 'lg']) {
  for (const [label, args, delimiter, comment, siteName, siteDescription] of parameterCases) {
    test('renders all four fields with ' + name + ': ' + label, async t => {
      const record = {
        ...createLink(siteName),
        siteDescription,
        siteUrl: delimiter === '#' ? 'https://generated.example/blog?q=1' : 'https://generated.example/blog?q=1&lang=en',
      };
      const sourceMock = t.mock.method(LinkSource.prototype, 'getBlogrollLinks', async () => [record]);
      const sourceMarkdown = parameterMarkdown(parameterGrid(name, args, [generationMarker]));
      const {hexo, sourceFile} = await createSite(t, enabledConfig, sourceMarkdown);

      await hexo.load();

      const page = hexo.model('Page').findOne({source: 'friends/index.md'});
      assert.deepEqual(renderedRecords(t, page.content), [[record]]);
      assert.deepEqual(renderedRecords(t, page.excerpt), [[record]]);
      assert.equal(sourceMock.mock.callCount(), 1);
      assert.equal(await fs.readFile(sourceFile, 'utf8'), sourceMarkdown);
    });
  }

  for (const newline of ['\n', '\r\n']) {
    test('renders controlled ' + name + ' arguments with ' + JSON.stringify(newline), async t => {
      const record = createLink('#Generated');
      t.mock.method(LinkSource.prototype, 'getBlogrollLinks', async () => [record]);
      const sourceMarkdown = parameterMarkdown(
        parameterGrid(name, ' "/images/a b.gif" "::" "#"', [generationMarker], true),
      ).replaceAll('\n', newline);
      const {hexo, sourceFile} = await createSite(t, enabledConfig, sourceMarkdown);

      await hexo.load();

      const page = hexo.model('Page').findOne({source: 'friends/index.md'});
      assert.deepEqual(renderedRecords(t, page.content), [[record]]);
      assert.equal(await fs.readFile(sourceFile, 'utf8'), sourceMarkdown);
    });
  }

  test('rejects malformed ' + name + ' arguments without requesting links', async t => {
    const sourceMock = t.mock.method(LinkSource.prototype, 'getBlogrollLinks', async () => []);
    const sourceMarkdown = parameterMarkdown(
      '{% ' + name + ' /img.gif "unterminated %}\n' + generationMarker + '\n{% end' + name + ' %}',
    );
    const {hexo} = await createSite(t, enabledConfig, sourceMarkdown);

    await assert.rejects(hexo.load(), error => {
      assert.match(error.message, /friends\/index\.md/);
      return true;
    });

    assert.equal(sourceMock.mock.callCount(), 0);
  });

  test('rejects a mismatched closer for marked ' + name + ' without requesting links', async t => {
    const sourceMock = t.mock.method(LinkSource.prototype, 'getBlogrollLinks', async () => []);
    const wrongCloser = name === 'lg' ? 'endlinkgrid' : 'endlg';
    const sourceMarkdown = parameterMarkdown('{% ' + name + ' %}\n' + generationMarker + '\n{% ' + wrongCloser + ' %}');
    const {hexo} = await createSite(t, enabledConfig, sourceMarkdown);

    await assert.rejects(hexo.load(), /Invalid grid on friends\/index\.md: Expected/);

    assert.equal(sourceMock.mock.callCount(), 0);
  });
}

test('produces identical generated HTML for both aliases with the same options', async t => {
  const secret = 'build-secret-only-for-hexo';
  setBuildSecret(t, secret);
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json([createLink('#Generated')]));
  const contents = [];
  for (const name of ['linkgrid', 'lg']) {
    const {hexo} = await createSite(t, enabledConfig, parameterMarkdown(
      parameterGrid(name, ' /img.gif "," "#"', [generationMarker]) + '\n\n{% blogroll_submit_form %}',
    ));
    await hexo.load();
    contents.push(hexo.model('Page').findOne({source: 'friends/index.md'}).content);
    const html = await consume(hexo.route.get('friends/index.html'));
    const dom = new JSDOM(html);
    t.after(() => dom.window.close());
    const form = dom.window.document.querySelector('[data-blogroll-form]');
    assert.equal(form.dataset.blogrollDelimiter, ',');
    assert.equal(form.dataset.blogrollComment, '#');
    assert.equal(form.dataset.serverUrl, enabledConfig.serverURL);
    assert.ok(!html.includes(secret));
  }
  assert.equal(contents[0], contents[1]);
  assert.equal(fetch.mock.callCount(), 2);
});

for (const [label, gridNames, delimiter, comment] of [
  ['one linkgrid', ['linkgrid'], '::', '#'],
  ['one lg', ['lg'], '::', '#'],
  ['multiple unmarked grids', ['linkgrid', 'lg'], '|', '%'],
]) {
  test('uses the expected form delimiter with ' + label + ' and makes no API request', async t => {
    setBuildSecret(t, '');
    const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json([]));
    const grids = gridNames.map(name => parameterGrid(name, ' /img.gif "::" "#"', [manualItem.replaceAll(' | ', ' :: ')]));
    const source = parameterMarkdown(['{% blogroll_submit_form %}', ...grids].join('\n\n'));
    const {hexo} = await createSite(t, enabledConfig, source);
    await hexo.load();

    const html = await consume(hexo.route.get('friends/index.html'));
    const dom = new JSDOM(html);
    t.after(() => dom.window.close());
    const form = dom.window.document.querySelector('[data-blogroll-form]');
    assert.equal(form.dataset.blogrollDelimiter, delimiter);
    assert.equal(form.dataset.blogrollComment, comment);
    assert.equal(fetch.mock.callCount(), 0);
  });
}

test('inherits the marked alias options while preserving differently configured sibling grids', async t => {
  const before = {...createLink('Before'), siteUrl: 'https://before.example/'};
  const after = {...createLink('After'), siteUrl: 'https://after.example/'};
  const generated = createLink('#Generated | detail');
  const row = (record, delimiter) => [
    record.siteName, record.siteUrl, record.siteDescription, record.faviconUrl,
  ].join(' ' + delimiter + ' ');
  t.mock.method(LinkSource.prototype, 'getBlogrollLinks', async () => [generated]);
  const sourceMarkdown = parameterMarkdown([
    parameterGrid('linkgrid', ' /img.gif ","', [row(before, ',')]),
    parameterGrid('lg', ' /img.gif "::" "#"', [generationMarker], true),
    parameterGrid('linkgrid', '', [row(after, '|')]),
  ].join('\n\n'));
  const {hexo, sourceFile} = await createSite(t, enabledConfig, sourceMarkdown);

  await hexo.load();

  const page = hexo.model('Page').findOne({source: 'friends/index.md'});
  assert.deepEqual(renderedRecords(t, page.content), [[before], [generated], [after]]);
  assert.equal(await fs.readFile(sourceFile, 'utf8'), sourceMarkdown);
});

for (const [label, args, records, expected] of [
  ['comma conflict', ' /img.gif ","', [createLink('Bad, Name'), createLink('Valid')], [createLink('Valid')]],
  ['escaped entity conflict', ' /img.gif ";"', [createLink('Bad & Name'), createLink('Valid')], [createLink('Valid')]],
  ['comment protection failure', ' /img.gif "," "&"', [createLink('&Name'), createLink('Valid')], [createLink('Valid')]],
  ['URL conflict', ' /img.gif ":"', [createLink('Name')], []],
]) {
  test('warns and preserves only complete records after a ' + label, async t => {
    t.mock.method(LinkSource.prototype, 'getBlogrollLinks', async () => records);
    const {hexo} = await createSite(t, enabledConfig, parameterMarkdown(parameterGrid('lg', args, [generationMarker])));
    const warnings = t.mock.method(hexo.log, 'warn', () => {});

    await hexo.load();

    const page = hexo.model('Page').findOne({source: 'friends/index.md'});
    assert.deepEqual(renderedRecords(t, page.content), [expected]);
    assert.equal(warnings.mock.callCount(), 1);
    assert.match(warnings.mock.calls[0].arguments[0], /Error processing blogroll link/);
  });
}

for (const delimiter of ['', '\n', '{{', '{%', '{#']) {
  test('fails an invalid grid delimiter before fetching: ' + JSON.stringify(delimiter), async t => {
    const sourceMock = t.mock.method(LinkSource.prototype, 'getBlogrollLinks', async () => []);
    const argument = delimiter === '' ? '" "' : JSON.stringify(delimiter);
    const {hexo} = await createSite(t, enabledConfig, parameterMarkdown(
      parameterGrid('lg', ' /img.gif ' + argument, [generationMarker]),
    ));

    await assert.rejects(hexo.load(), /Invalid grid on friends\/index\.md: linkgrid delimiter/);

    assert.equal(sourceMock.mock.callCount(), 0);
  });
}

test('refreshes inherited parameters after editing the grid between builds', async t => {
  let record = createLink('%First');
  const sourceMock = t.mock.method(LinkSource.prototype, 'getBlogrollLinks', async () => [record]);
  const first = parameterMarkdown(parameterGrid('linkgrid', '', [generationMarker]));
  const {hexo, sourceFile} = await createSite(t, enabledConfig, first);

  await hexo.load();
  assert.deepEqual(renderedRecords(t, hexo.model('Page').findOne({source: 'friends/index.md'}).content), [[record]]);

  record = createLink('#Second | detail');
  const second = parameterMarkdown(parameterGrid('lg', ' /img.gif "::" "#"', [generationMarker], true));
  await fs.writeFile(sourceFile, second);
  await hexo.load();

  const page = hexo.model('Page').findOne({source: 'friends/index.md'});
  assert.deepEqual(renderedRecords(t, page.content), [[record]]);
  assert.deepEqual(renderedRecords(t, page.excerpt), [[record]]);
  assert.ok(!page.content.includes('%First'));
  assert.equal(sourceMock.mock.callCount(), 2);
  assert.equal(await fs.readFile(sourceFile, 'utf8'), second);
});

for (const [name, prefix, suffix] of [
  ['paragraph boundaries', 'An unmatched ` opener.\n\n', '\n\nA later ` character.'],
  ['escaped backticks', 'An escaped \\` character: ', ' followed by another ` character.'],
]) {
  test('keeps the active grid renderable around ' + name, async t => {
    t.mock.method(LinkSource.prototype, 'getBlogrollLinks', async () => [createLink('Generated Blog')]);
    const sourceMarkdown = '---\ntitle: Friends\n---\n' + prefix + manualGrid + suffix;
    const {hexo} = await createSite(t, enabledConfig, sourceMarkdown);

    await hexo.load();

    const page = hexo.model('Page').findOne({source: 'friends/index.md'});
    const dom = new JSDOM(page.content);
    t.after(() => dom.window.close());

    assert.deepEqual(
      [...dom.window.document.querySelectorAll('.link-grid-container > p:first-of-type')]
        .map(node => node.textContent),
      ['Manual Blog', 'Generated Blog'],
    );
  });
}
