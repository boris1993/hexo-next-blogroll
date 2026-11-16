'use strict';

/**
 * Encode & < > " ' { } in the content to their corresponding character code point
 * * @param value The content
 * @returns {string} The content with the characters replaced
 */
function encodeAttribute(value) {
  // Matching & < > " ' { }
  // and replace them to the corresponding char code point
  // eg: < => &#60;
  // for preventing HTML injection and server-side template injection
  return value.replace(
    /[&<>"'{}]/g,
    char => `&#${char.charCodeAt(0)};`,
  );
}

module.exports = {
  encodeAttribute,
};
