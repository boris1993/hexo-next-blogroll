'use strict';

const hexoI18n = require('hexo-i18n');

const i18n = new hexoI18n({languages: ['zh-hans']});
i18n.set('zh-hans', require('./zh-hans.json'));
i18n.set('zh-hant', require('./zh-hant.json'));
i18n.set('en', require('./en.json'));

module.exports = lang => i18n.__([lang, 'zh-hans']);
