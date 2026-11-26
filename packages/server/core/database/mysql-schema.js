'use strict';

import { sql } from 'drizzle-orm';
import {
  bigint, boolean, check, customType, datetime, index, int, json, mysqlTable, smallint, text, varchar,
} from 'drizzle-orm/mysql-core';
import { byteLength, flowBinding, flowPayload, singleLine, trimmedNonEmpty } from './schema-checks.js';

const varbinary = customType({ dataType: ({ length }) => `varbinary(${length})` });
const blob = customType({ dataType: () => 'blob' });
const mediumtext = customType({ dataType: () => 'mediumtext' });
const exactText = customType({ dataType: () => 'text COLLATE utf8mb4_0900_bin' });
const exactVarchar = customType({ dataType: ({ length }) => `varchar(${length}) COLLATE utf8mb4_0900_bin` });
const instant = name => datetime(name, { fsp: 6, mode: 'date' });
const signedBigint = name => bigint(name, { mode: 'bigint' });
const token = name => varbinary(name, { length: 32 });
const url = name => varbinary(name, { length: 2048 }).notNull();
const newline = code => {
  const utf8 = Buffer.from(String.fromCodePoint(code)).toString('hex');
  return sql.raw(`CONVERT(X'${utf8}' USING utf8mb4)`);
};
const booleanCheck = (table, column) => check(
  `${table}_${column.name}_check`,
  sql`${sql.identifier(column.name)} IN (TRUE, FALSE)`,
);

export const sites = mysqlTable('sites', {
  id: int('id').autoincrement().primaryKey(),
  siteName: varchar('site_name', { length: 20 }).notNull(),
  siteDescription: varchar('site_description', { length: 20 }).notNull(),
  siteUrl: url('site_url').unique('sites_site_url_key'),
  faviconUrl: url('favicon_url'),
  isApproved: boolean('is_approved').notNull().default(false),
  deletedAt: instant('deleted_at'),
}, t => [
  check('sites_site_name_check', singleLine(t.siteName, newline)),
  check('sites_site_description_check', singleLine(t.siteDescription, newline)),
  booleanCheck('sites', t.isApproved),
  index('sites_status_idx').on(t.deletedAt, t.isApproved, t.id),
]);

export const settings = mysqlTable('settings', {
  id: smallint('id').primaryKey(),
  webhooksEnabled: boolean('webhooks_enabled').notNull().default(false),
  sitesRevision: signedBigint('sites_revision').notNull().default(0),
}, t => [
  check('settings_id_check', sql`id = 1`),
  check('settings_sites_revision_check', sql`sites_revision >= 0`),
  booleanCheck('settings', t.webhooksEnabled),
]);

export const installationSecrets = mysqlTable('installation_secrets', {
  id: smallint('id').primaryKey(),
  buildSecret: mediumtext('build_secret').notNull(),
  totpEncryptionKey: token('totp_encryption_key').notNull(),
}, t => [
  check('installation_secrets_id_check', sql`id = 1`),
  check('installation_secrets_build_secret_check', sql`octet_length(build_secret) > 0`),
  check('installation_secrets_totp_encryption_key_check', byteLength(t.totpEncryptionKey, 32)),
]);

export const admins = mysqlTable('admins', {
  id: smallint('id').primaryKey(),
  username: exactVarchar('username', { length: 64 }).notNull(),
  passwordHash: text('password_hash').notNull(),
  webauthnUserHandle: token('webauthn_user_handle').notNull().unique(),
}, t => [
  check('admins_id_check', sql`id = 1`),
  check('admins_username_check', trimmedNonEmpty(t.username)),
  check('admins_webauthn_user_handle_check', byteLength(t.webauthnUserHandle, 32)),
]);

const adminId = () => smallint('admin_id').notNull().references(() => admins.id, { onDelete: 'cascade' });

export const adminSessions = mysqlTable('admin_sessions', {
  tokenHash: token('token_hash').primaryKey(),
  adminId: adminId(),
  expiresAt: instant('expires_at').notNull(),
}, t => [
  check('admin_sessions_token_hash_check', byteLength(t.tokenHash, 32)),
  index('sessions_admin_idx').on(t.adminId),
  index('sessions_expiry_idx').on(t.expiresAt),
]);

export const adminTotp = mysqlTable('admin_totp', {
  adminId: adminId().primaryKey(),
  secretEncrypted: blob('secret_encrypted').notNull(),
  lastUsedStep: signedBigint('last_used_step').notNull(),
  recoveryCode: exactText('recovery_code').notNull(),
});

export const passkeys = mysqlTable('passkeys', {
  id: int('id').autoincrement().primaryKey(),
  adminId: adminId(),
  name: text('name').notNull(),
  credentialId: varbinary('credential_id', { length: 1023 }).notNull().unique(),
  publicKey: blob('public_key').notNull(),
  signCount: signedBigint('sign_count').notNull(),
  uvInitialized: boolean('uv_initialized').notNull(),
  backupEligible: boolean('backup_eligible').notNull(),
  backupState: boolean('backup_state').notNull(),
  transports: json('transports').notNull().default(sql`(JSON_ARRAY())`),
}, t => [
  check('passkeys_name_check', sql`char_length(name) > 0`),
  check('passkeys_credential_id_check', sql`octet_length(credential_id) BETWEEN 1 AND 1023`),
  check('passkeys_sign_count_check', sql`sign_count >= 0`),
  booleanCheck('passkeys', t.uvInitialized),
  booleanCheck('passkeys', t.backupEligible),
  booleanCheck('passkeys', t.backupState),
  index('passkeys_admin_idx').on(t.adminId),
]);

export const authFlows = mysqlTable('auth_flows', {
  flowId: token('flow_id').primaryKey(),
  adminId: adminId(),
  purpose: exactVarchar('purpose', { length: 32 }).notNull(),
  sessionHash: token('session_hash').references(() => adminSessions.tokenHash, { onDelete: 'cascade' }),
  browserHash: token('browser_hash'),
  challenge: blob('challenge'),
  pendingSecretEncrypted: blob('pending_secret_encrypted'),
  expiresAt: instant('expires_at').notNull(),
}, t => [
  check('auth_flows_flow_id_check', byteLength(t.flowId, 32)),
  check('auth_flows_browser_hash_check', byteLength(t.browserHash, 32)),
  check('auth_flows_purpose_check', sql`purpose IN ('passkey_login', 'passkey_register', 'totp_setup')`),
  check('auth_flows_binding_check', flowBinding),
  check('auth_flows_payload_check', flowPayload),
  index('flows_admin_idx').on(t.adminId),
  index('flows_expiry_idx').on(t.expiresAt),
]);

export const webhooks = mysqlTable('webhooks', {
  id: int('id').autoincrement().primaryKey(),
  name: text('name').notNull(),
  url: exactText('url').notNull(),
}, () => [check('webhooks_name_check', sql`char_length(name) > 0`)]);
