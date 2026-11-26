'use strict';

function formatLinkgridRow(fields, {delimiter, comment}, encodeAttribute) {
  const encoded = fields.map(encodeAttribute);

  // Match NexT's single-code-unit comparison after field escaping.
  if (encoded[0][0] === comment) {
    encoded[0] = '&#' + encoded[0].charCodeAt(0) + ';' + encoded[0].slice(1);
  }
  if (encoded[0][0] === comment) {
    throw new TypeError('siteName cannot be protected from the selected linkgrid comment marker');
  }

  const row = encoded.join(' ' + delimiter + ' ');
  const recovered = row.split(delimiter).map(value => value.trim());
  if (recovered.length !== encoded.length || recovered.some((value, index) => value !== encoded[index])) {
    throw new TypeError('Linkgrid fields conflict with delimiter ' + JSON.stringify(delimiter));
  }
  return row;
}

module.exports = formatLinkgridRow;
