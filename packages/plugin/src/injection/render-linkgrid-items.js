'use strict';

const {encodeAttribute} = require('../helpers');

const formatLinkgridRow = require('./format-linkgrid-row');
const {resolveLinkgridOptions} = require('./linkgrid-options');

const LINE_BREAK = /[\r\n\u2028\u2029]/u;
const URL_SCHEME = /^[a-z][a-z0-9+.-]*:/i;
const URL_AUTHORITY = /^[\\/]{2}/;
const URL_CONTROL_CHARACTER = /[\u0000-\u001f\u007f]/u;

function readText(value, fieldName, {optional = false} = {}) {
  if (typeof value !== 'string') {
    throw new TypeError(`The value for field ${fieldName} must be a string`);
  }

  if (LINE_BREAK.test(value)) {
    throw new TypeError(`${fieldName} cannot contain line break`);
  }
  const text = value.trim();
  if (!optional && text.length === 0) {
    throw new TypeError(`Value for field ${fieldName} cannot be empty`);
  }
  return text;
}

function readWebUrl(value, fieldName, options) {
  const rawUrl = readText(value, fieldName, options);
  if (URL_CONTROL_CHARACTER.test(rawUrl)) {
    throw new TypeError(`${fieldName} cannot contain URL control characters`);
  }

  const scheme = URL_SCHEME.exec(rawUrl)?.[0].toLowerCase();
  if (scheme && scheme !== 'http:' && scheme !== 'https:') {
    throw new TypeError(`${fieldName} only accepts HTTP and HTTPS URLs or relative references`);
  }
  // Browsers treat a pair of leading slashes or backslashes as an authority.
  // Validate that authority with a web scheme and keep the original spelling.
  const hasAuthority = URL_AUTHORITY.test(rawUrl);
  if (!scheme && !hasAuthority) return rawUrl;

  let url;
  try {
    url = new URL(scheme ? rawUrl : 'https:' + rawUrl);
  } catch {
    throw new TypeError(`${fieldName} can only contain a valid URL`);
  }

  if (url.username || url.password) {
    throw new TypeError(`${fieldName} cannot contain username or password`);
  }

  return rawUrl;
}

function renderLinkgridItem(link, options) {
  return formatLinkgridRow([
    readText(link.siteName, 'siteName'),
    readWebUrl(link.siteUrl, 'siteUrl'),
    readText(link.siteDescription, 'siteDescription', {optional: true}),
    readWebUrl(link.faviconUrl, 'faviconUrl', {optional: true}),
  ], options, encodeAttribute);
}

function renderLinkgridItems(hexo, links, options = {}) {
  if (!Array.isArray(links)) {
    throw new TypeError('Links must be an array');
  }

  const normalizedOptions = resolveLinkgridOptions(options);

  return links
    .map((link) => {
      try {
        return renderLinkgridItem(link, normalizedOptions);
      } catch (e) {
        hexo.log.warn(`Error processing blogroll link for ${link?.siteName}, cause: ${e.message}`);
      }
    })
    .filter(Boolean)
    .join('\n');
}

module.exports = {
  renderLinkgridItems,
};
