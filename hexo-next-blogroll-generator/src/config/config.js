'use strict';

const {validateConfig} = require('./validate');

const DEFAULT = Object.freeze({
  enable: false,
});

function resolveConfig(rawConfig) {
  const userConfig = rawConfig ?? {};

  if (typeof userConfig !== 'object' || Array.isArray(userConfig)) {
    throw new TypeError('blogroll config can only be an object');
  }

  return validateConfig({
    ...DEFAULT,
    ...userConfig,
  });
}

module.exports = {
  DEFAULT,
  resolveConfig,
};
