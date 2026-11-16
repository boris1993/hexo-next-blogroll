'use strict';

function isLoopbackHostname(hostname) {
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '::1'
  );
}

function normalizeBlogrollPage(value) {
  if (typeof value !== 'string') {
    throw new TypeError('blogrollPage must be a string');
  }

  const page = value.trim().replaceAll('\\', '/');
  if (page.length === 0) {
    throw new TypeError('blogrollPage cannot be empty');
  }

  if (page.startsWith('/') || page.endsWith('/')) {
    throw new TypeError('blogrollPage can only be a folder name, not a path');
  }

  const segments = page.split('/');
  if (segments.length > 1) {
    throw new TypeError('blogrollPage can only be a folder name, not a path');
  }
  if (segments.some(segment => (segment.length === 0 || segment === '.' || segment === '..'))) {
    throw new TypeError('blogrollPage cannot be empty or current directory (.) or parent directory (..)');
  }

  return page;
}

function normalizeServerURL(value) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new TypeError('serverURL must be provided when blogroll plugin is enabled');
  }

  let url;
  try {
    url = new URL(value);
  } catch {
    throw new TypeError('serverURL must be a valid URL');
  }

  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new TypeError('serverURL can only be http or https');
  }

  if (url.username || url.password) {
    throw new TypeError('serverURL cannot contain username or password');
  }

  return url.toString().replace(/\/$/, '');
}

function validateConfig(config) {
  if (typeof config.enable !== 'boolean') {
    throw new TypeError('enable must be boolean');
  }

  const normalizedConfig = {
    enable: config.enable,
  };

  if (!normalizedConfig.enable) {
    return Object.freeze(normalizedConfig);
  }

  if (typeof config.turnstileSiteKey !== 'string' || config.turnstileSiteKey.trim().length === 0) {
    throw new TypeError('turnstileSiteKey must be provided when blogroll plugin is enabled');
  }

  normalizedConfig.serverURL = normalizeServerURL(config.serverURL);
  normalizedConfig.blogrollPage = normalizeBlogrollPage(config.blogrollPage);
  normalizedConfig.turnstileSiteKey = config.turnstileSiteKey.trim();

  return Object.freeze(normalizedConfig);
}

module.exports = validateConfig;
