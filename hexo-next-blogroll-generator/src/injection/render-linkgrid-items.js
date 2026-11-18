'use strict';

const {encodeAttribute} = require('../helpers');

const {resolveLinkgridOptions} = require('./linkgrid-options');

const LINE_BREAK = /[\r\n]/;

function readText(value, fieldName) {
  if (typeof value !== 'string') {
    throw new TypeError(`The value for field ${fieldName} must be a string`);
  }

  const text = value.trim();
  if (text.length === 0) {
    throw new TypeError(`Value for field ${fieldName} cannot be empty`);
  }

  if (LINE_BREAK.test(text)) {
    throw new TypeError(`${fieldName} cannot contain line break`);
  }

  return text;
}

function readHttpsUrl(value, fieldName) {
  const rawUrl = readText(value, fieldName);

  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new TypeError(`${fieldName} can only contain a valid URL`);
  }

  if (url.protocol !== 'https:') {
    throw new TypeError(`${fieldName} only accepts HTTPS URL`);
  }

  if (url.username || url.password) {
    throw new TypeError(`${fieldName} cannot contain username or password`);
  }

  return url.toString();
}

function renderLinkgridItem(link, {delimiter, comment}) {
  const fields = [
    readText(link.siteName, 'siteName'),
    readHttpsUrl(link.siteUrl, 'siteUrl'),
    readText(link.siteDescription, 'siteDescription'),
    readHttpsUrl(link.faviconUrl, 'faviconUrl'),
  ].map(encodeAttribute);

  // Match NexT's single-code-unit comparison after field escaping.
  if (fields[0][0] === comment) {
    fields[0] = '&#' + fields[0].charCodeAt(0) + ';' + fields[0].slice(1);
  }
  if (fields[0][0] === comment) {
    throw new TypeError('siteName cannot be protected from the selected linkgrid comment marker');
  }

  const item = fields.join(' ' + delimiter + ' ');
  const recovered = item.split(delimiter).map(value => value.trim());
  if (recovered.length !== fields.length || recovered.some((value, index) => value !== fields[index])) {
    throw new TypeError('Linkgrid fields conflict with delimiter ' + JSON.stringify(delimiter));
  }
  return item;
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
