'use strict';

import { sql } from 'drizzle-orm';

const columnName = column => sql.identifier(column.name);

export function trimmedNonEmpty(column) {
  const name = columnName(column);
  return sql`char_length(${name}) > 0 AND char_length(${name}) = char_length(trim(${name}))`;
}

export function singleLine(column, newline, { allowEmpty = false } = {}) {
  const name = columnName(column);
  const trimmed = allowEmpty ? sql`char_length(${name}) = char_length(trim(${name}))` : trimmedNonEmpty(column);
  return sql`${trimmed}
    AND position(${newline(10)} IN ${name}) = 0 AND position(${newline(13)} IN ${name}) = 0
    AND position(${newline(0x2028)} IN ${name}) = 0 AND position(${newline(0x2029)} IN ${name}) = 0`;
}

export function byteLength(column, length) {
  return sql`octet_length(${columnName(column)}) = ${sql.raw(String(length))}`;
}

export const flowBinding = sql`(purpose = 'passkey_login' AND browser_hash IS NOT NULL AND session_hash IS NULL)
  OR (purpose IN ('passkey_register', 'totp_setup') AND browser_hash IS NULL AND session_hash IS NOT NULL)`;

export const flowPayload = sql`(purpose = 'totp_setup' AND challenge IS NULL AND pending_secret_encrypted IS NOT NULL)
  OR (purpose <> 'totp_setup' AND challenge IS NOT NULL AND pending_secret_encrypted IS NULL)`;
