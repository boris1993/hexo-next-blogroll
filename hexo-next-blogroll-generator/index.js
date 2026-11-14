/* global hexo */
'use strict';

const {resolveConfig} = require('./src/config/config');
const {registerFilter} = require('./src/injection/register-filter');
const {LinkSource} = require('./src/sources/link-source');

const config = resolveConfig(hexo.config.blogroll);
if (config.enable) {
  registerFilter(hexo, config, new LinkSource());
}
