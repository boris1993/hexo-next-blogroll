'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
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

  const sourceMock = t.mock.method(
    LinkSource.prototype,
    'getBlogrollLinks',
    async () => links,
  );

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

  for (const name of versions) {
    links = [createLink(name)];

    // Re-generate with the same Hexo instance,
    // without editing any source files and executing hexo clean
    await hexo.load();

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

    // Keep exactly one filter per stage across repeated builds.
    assert.deepEqual(
      stages.map(stage => hexo.extend.filter.list(stage).length),
      baseline.map(count => count + 1),
    );
  }

  assert.equal(sourceMock.mock.callCount(), 3);

  assert.equal(
    await fs.readFile(sourceFile, 'utf8'),
    markdown,
  );
});

test('does not fetch links or register a render filter when disabled', async t => {
  const sourceMock = t.mock.method(
    LinkSource.prototype,
    'getBlogrollLinks',
    async () => {
      throw new Error('The data source must not be called when disabled');
    },
  );

  const {hexo} = await createSite(t, {enable: false});

  const stages = ['before_post_render', 'after_post_render'];
  const baseline = stages.map(stage => hexo.extend.filter.list(stage).length);

  await hexo.load();

  assert.equal(sourceMock.mock.callCount(), 0);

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
const manualGrid = '{% linkgrid %}\n' + manualItem + '\n{% endlinkgrid %}';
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
    const sourceMarkdown = '---\ntitle: Friends\n---\n' + opening + '\n' + manualItem + '\n' + closing;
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
    '\n% Hidden Blog | https://hidden.example/ | Hidden | https://hidden.example/icon.ico\n{% endlinkgrid %}\n';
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
