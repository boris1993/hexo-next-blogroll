'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const createTranslator = require('../../src/i18n');

const resources = {
  'zh-hans': require('../../src/i18n/zh-hans.json'),
  'zh-hant': require('../../src/i18n/zh-hant.json'),
  en: require('../../src/i18n/en.json'),
};

function flatten(value, prefix = '') {
  return Object.entries(value).flatMap(([key, item]) => {
    const name = prefix + key;
    return item && typeof item === 'object' && !Array.isArray(item) ? flatten(item, name + '.') : [[name, item]];
  });
}

test('keeps resource keys consistent and translations non-empty', () => {
  const expectedKeys = flatten(resources['zh-hans'])
    .map(([key]) => key)
    .sort();

  for (const [lang, resource] of Object.entries(resources)) {
    const entries = flatten(resource);

    assert.deepEqual(
      entries.map(([key]) => key).sort(),
      expectedKeys,
      lang,
    );

    for (const [key, value] of entries) {
      assert.equal(typeof value, 'string', lang + ':' + key);
      assert.ok(value.trim(), lang + ':' + key);
    }
  }
});

for (const [lang, resource] of Object.entries(resources)) {
  test('translates all keys and formats log arguments for ' + lang, () => {
    const t = createTranslator(lang);

    for (const [key, value] of flatten(resource)) {
      assert.equal(t(key, '110200'), value.replace('%s', '110200'), key);
    }
  });
}

test('uses Simplified Chinese when no language is supplied', () => {
  assert.equal(
    createTranslator()('form.title'),
    resources['zh-hans'].form.title,
  );
});

test('keeps translators independent', () => {
  const english = createTranslator('en');
  const traditionalChinese = createTranslator('zh-hant');

  assert.equal(english('form.title'), resources.en.form.title);
  assert.equal(
    traditionalChinese('form.title'),
    resources['zh-hant'].form.title,
  );
  assert.equal(english('form.title'), resources.en.form.title);
});

test('falls back for a missing key in the selected language', () => {
  const english = structuredClone(resources.en);
  delete english.form.submit;

  const modules = {
    'hexo-i18n': require('hexo-i18n'),
    './zh-hans.json': resources['zh-hans'],
    './zh-hant.json': resources['zh-hant'],
    './en.json': english,
  };

  const sandbox = {
    module: {exports: {}},
    require(name) {
      assert.ok(Object.hasOwn(modules, name), name);
      return modules[name];
    },
  };

  const source = fs.readFileSync(
    require.resolve('../../src/i18n'),
    'utf8',
  );

  vm.runInNewContext(source, sandbox);

  const t = sandbox.module.exports('en');

  assert.equal(t('form.title'), resources.en.form.title);
  assert.equal(t('form.submit'), resources['zh-hans'].form.submit);
});
