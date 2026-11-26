'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Hexo = require('hexo');

const registerTag = require('../../src/form/register-tag');

const FORM_TAG = '{% blogroll_submit_form %}';
const DUPLICATE_ERROR =
  /Only one \{% blogroll_submit_form %\} is allowed per page.*friends\/index\.md/;

const ENABLED_CONFIG = {
  enable: true,
  blogrollPage: 'friends',
  serverURL: 'https://api.example.com',
  turnstileSiteKey: '1x00000000000000000000AA',
  lang: 'zh-hans'
};

function createHexo(config = ENABLED_CONFIG) {
  const hexo = new Hexo(process.cwd(), {silent: true});
  registerTag(hexo, config);
  return hexo;
}

function assertSingleForm(html) {
  assert.equal((html.match(/<form\b/g) ?? []).length, 1);
  assert.match(html, /\bdata-blogroll-form\b/);
}

test('renders one form for a single tag', async () => {
  const hexo = createHexo();

  const html = await hexo.extend.tag.render(FORM_TAG, {
    source: 'friends/index.md',
  });

  assertSingleForm(html);
});

test('rejects duplicate tags and allows a corrected page to render', async () => {
  const hexo = createHexo();
  const page = {source: 'friends/index.md'};

  await assert.rejects(
    hexo.extend.tag.render(FORM_TAG + '\n' + FORM_TAG, page),
    DUPLICATE_ERROR,
  );

  assertSingleForm(await hexo.extend.tag.render(FORM_TAG, page));
});

test('allows repeated rendering with the same page object', async () => {
  const hexo = createHexo();
  const page = {source: 'friends/index.md'};

  for (let i = 0; i < 3; i++) {
    assertSingleForm(await hexo.extend.tag.render(FORM_TAG, page));
  }
});

test('omits form tags outside the configured page', async () => {
  const hexo = createHexo();

  const results = await Promise.all([
    hexo.extend.tag.render(FORM_TAG, {source: 'friends/index.md'}),
    hexo.extend.tag.render(FORM_TAG + '\n' + FORM_TAG, {source: 'about/index.md'}),
  ]);

  assertSingleForm(results[0]);
  assert.equal(results[1].trim(), '');
});

test('rejects a tag executed more than once inside a loop', async () => {
  const hexo = createHexo();

  await assert.rejects(
    hexo.extend.tag.render(
      '{% for i in [1, 2] %}' + FORM_TAG + '{% endfor %}',
      {source: 'friends/index.md'},
    ),
    DUPLICATE_ERROR,
  );
});

test('omits forms for duplicate tags when disabled', async () => {
  const hexo = createHexo({enable: false});

  const html = await hexo.extend.tag.render(
    FORM_TAG + '\n' + FORM_TAG,
    {source: 'friends/index.md'},
  );

  assert.equal(html.trim(), '');
});
