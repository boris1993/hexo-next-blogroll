'use strict';

const RESERVED_LINKGRID_CHARACTERS = /[|\r\n]/;
const LINKGRID_BLOCK = /({%\s*linkgrid\s*%})([\s\S]*?)({%\s*endlinkgrid\s*%})/i;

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

function encodeLinkgridField(value) {
  // Matching & < > " ' { }
  // and replace them to the corresponding char code point
  // eg: < => &#60;
  // for preventing HTML injection and server-side template injection
  return value.replace(/[&<>"'{}]/g, char => `&#${char.charCodeAt(0)};`);
}

function renderLinkgridItem(link) {
  return [
    readText(link.siteName, 'siteName'),
    readHttpsUrl(link.siteUrl, 'siteUrl'),
    readText(link.siteDescription, 'siteDescription'),
    readHttpsUrl(link.faviconUrl, 'faviconUrl'),
  ].map(encodeLinkgridField).join(' | ');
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

function appendLinkgridItems(content, renderedItems) {
  if (typeof content !== 'string') {
    throw new TypeError('Page content must be a string');
  }

  const match = content.match(LINKGRID_BLOCK);
  if (!match) {
    throw new Error('Couldn\'t find {% linkgrid %} block on the page');
  }

  const [currentLinkgridBlock, openingTag, currentBody, closingTag] = match;
  const existingItems = currentBody.trim();
  const generatedItems = renderedItems.trim();

  const nextBody = [existingItems, generatedItems].filter(Boolean).join('\n');
  const newLinkgridBlock = `${openingTag}\n${nextBody}\n${closingTag}`;

  return content.replace(
    currentLinkgridBlock,
    // Returning the newLinkgridBlock in an empty function
    // for letting the replace function use the replacer as-is.
    // Because the replacer $& means "what was matched", and replacer $$ means $.
    // In this case, the "$&" and "$$" in the content can be kept as-is (though not really possible).
    () => newLinkgridBlock
  );
}

module.exports = {
  renderLinkgridItems,
  appendLinkgridItems,
};
