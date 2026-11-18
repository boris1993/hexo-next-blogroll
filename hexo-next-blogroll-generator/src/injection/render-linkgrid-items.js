'use strict';

const {encodeAttribute} = require('../helpers');

const RESERVED_LINKGRID_CHARACTERS = /[|\r\n]/;

function readText(value, fieldName) {
  if (typeof value !== 'string') {
    throw new TypeError(`The value for field ${fieldName} must be a string`);
  }

  const text = value.trim();
  if (text.length === 0) {
    throw new TypeError(`Value for field ${fieldName} cannot be empty`);
  }

  if (RESERVED_LINKGRID_CHARACTERS.test(text)) {
    throw new TypeError(`${fieldName} cannot contain vertical bar or line break`);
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

function renderLinkgridItem(link) {
  const item = [
    readText(link.siteName, 'siteName'),
    readHttpsUrl(link.siteUrl, 'siteUrl'),
    readText(link.siteDescription, 'siteDescription'),
    readHttpsUrl(link.faviconUrl, 'faviconUrl'),
  ].map(encodeAttribute).join(' | ');

  // NexT treats lines beginning with "%" as comments.
  return item.replace(/^%/, '&#37;');
}

function renderLinkgridItems(hexo, links) {
  if (!Array.isArray(links)) {
    throw new TypeError('Links must be an array');
  }

  return links
    .map((link) => {
      try {
        return renderLinkgridItem(link);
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
