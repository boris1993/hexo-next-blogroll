'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const Hexo = require('hexo');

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

async function createSite(t, blogroll) {
  const base = await fs.mkdtemp(
    path.join(os.tmpdir(), 'blogroll-test-'),
  );
  const hexo = new Hexo(base, {silent: true});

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
    'theme: next\nurl: https://fixture.example/\n',
  );

  await fs.writeFile(
    path.join(base, '_config.next.yml'),
    JSON.stringify({blogroll}),
  );

  const sourceFile = path.join(base, 'source/friends/index.md');
  await fs.writeFile(sourceFile, markdown);

  await hexo.init();

  return {hexo, sourceFile};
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

  // record the baseline - number of plugins already registered
  const baseline = hexo.extend.filter.list('before_post_render').length;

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

    // There should always be only one new plugin registered
    assert.equal(
      hexo.extend.filter.list('before_post_render').length,
      baseline + 1,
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

  const baseline = hexo.extend.filter
    .list('before_post_render')
    .length;

  await hexo.load();

  assert.equal(sourceMock.mock.callCount(), 0);

  assert.equal(
    hexo.extend.filter.list('before_post_render').length,
    baseline,
  );

  const page = hexo.model('Page').findOne({
    source: 'friends/index.md',
  });

  assert.ok(page.content.includes('Manual Blog'));
});
