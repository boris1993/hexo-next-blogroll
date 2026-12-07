'use strict';

import { invalidField } from './http.js';

export function normalizeSiteField(field, raw) {
  if (typeof raw !== 'string' || !raw.trim()) throw invalidField(field, 'This field is required.');
  if (raw.includes('\0') || !raw.isWellFormed()) throw invalidField(field, 'Enter valid Unicode text.');
  if (/[\r\n\u2028\u2029]/u.test(raw)) throw invalidField(field, 'Use a single line.');
  const value = raw.trim();
  if (field === 'siteUrl' || field === 'faviconUrl') {
    const url = URL.parse(value);
    if (!/^https:\/\//i.test(value) || !url?.hostname || url.username || url.password) {
      throw invalidField(field, 'Enter an HTTPS URL without credentials.');
    }
    if (Buffer.byteLength(url.href) > 2048) throw invalidField(field, 'The URL exceeds 2048 bytes.');
    return url.href;
  }
  if ([...value].length > 20) throw invalidField(field, 'Use at most 20 characters.');
  return value;
}
