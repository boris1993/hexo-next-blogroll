'use strict';

import { invalidField, requiredText } from './http.js';

export function normalizeSiteField(field, raw) {
  requiredText(field, raw);
  if (/[\r\n\u2028\u2029]/u.test(raw)) throw invalidField(field, 'LINE_BREAK', 'Use a single line.');
  const value = raw.trim();
  if (!value) throw invalidField(field, 'REQUIRED', 'This field is required.');
  if (field === 'siteUrl' || field === 'faviconUrl') {
    const url = URL.parse(value);
    if (!/^https:\/\//i.test(value) || !url?.hostname || url.username || url.password) {
      throw invalidField(field, 'INVALID_HTTPS_URL', 'Enter an HTTPS URL without credentials.');
    }
    if (Buffer.byteLength(url.href) > 2048) throw invalidField(field, 'TOO_MANY_BYTES', 'The URL exceeds 2048 bytes.', { max: 2048 });
    return url.href;
  }
  const maxLength = field === 'siteDescription' ? 100 : 20;
  if ([...value].length > maxLength) throw invalidField(field, 'TOO_LONG', `Use at most ${maxLength} characters.`, { max: maxLength });
  return value;
}
