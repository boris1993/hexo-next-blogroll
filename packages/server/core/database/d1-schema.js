'use strict';

import { sql } from 'drizzle-orm';
import { check, customType, index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { flowBinding, flowPayload } from './schema-checks.js';

// D1 returns BLOBs as byte arrays. Keep the binary contract used by all repositories.
const bytes = customType({
  dataType: () => 'blob',
  toDriver: value => Uint8Array.from(value).buffer,
  fromDriver: value => Buffer.from(value),
});
// Shared authentication code writes bigint counters. D1 accepts JS numbers.
const counter = customType({ dataType: () => 'integer', toDriver: Number });
const instant = name => integer(name, { mode: 'timestamp_ms' });
const boolean = name => integer(name, { mode: 'boolean' });
const identity = () => integer('id').primaryKey({ autoIncrement: true });
const byteLength = (column, size) =>
  sql`typeof(${column}) = 'blob' AND length(${column}) = ${sql.raw(String(size))}`;

function siteText(column) {
  return sql`length(${column}) BETWEEN 1 AND 20 AND ${column} = trim(${column})
    AND instr(${column}, char(0)) = 0 AND instr(${column}, char(10)) = 0 AND instr(${column}, char(13)) = 0
    AND instr(${column}, char(8232)) = 0 AND instr(${column}, char(8233)) = 0`;
}

export const sites = sqliteTable('sites', {
  id: identity(),
  siteName: text('site_name').notNull(),
  siteDescription: text('site_description').notNull(),
  siteUrl: text('site_url').notNull().unique('sites_site_url_key'),
  faviconUrl: text('favicon_url').notNull(),
  isApproved: boolean('is_approved').notNull().default(false),
  deletedAt: instant('deleted_at'),
}, t => [
  check('sites_site_name_check', siteText(t.siteName)),
  check('sites_site_description_check', siteText(t.siteDescription)),
  check('sites_site_url_check', sql`length(CAST(site_url AS BLOB)) <= 2048`),
  check('sites_favicon_url_check', sql`length(CAST(favicon_url AS BLOB)) <= 2048`),
  check('sites_approved_check', sql`is_approved IN (0, 1)`),
  index('sites_status_idx').on(t.deletedAt, t.isApproved, t.id),
]);

export const settings = sqliteTable('settings', {
  id: integer('id').primaryKey(),
  webhooksEnabled: boolean('webhooks_enabled').notNull().default(false),
  adminRevision: integer('admin_revision').notNull().default(0),
  sitesRevision: integer('sites_revision').notNull().default(0),
}, () => [
  check('settings_admin_revision_check', sql`admin_revision >= 0`),
  check('settings_enabled_check', sql`webhooks_enabled IN (0, 1)`),
  check('settings_id_check', sql`id = 1`),
  check('settings_sites_revision_check', sql`sites_revision >= 0`),
]);

export const installationSecrets = sqliteTable('installation_secrets', {
  id: integer('id').primaryKey(),
  buildSecret: text('build_secret').notNull(),
  totpEncryptionKey: bytes('totp_encryption_key').notNull(),
}, t => [
  check('installation_secrets_id_check', sql`id = 1`),
  check('installation_secrets_build_secret_check', sql`length(build_secret) > 0`),
  check('installation_secrets_totp_encryption_key_check', byteLength(t.totpEncryptionKey, 32)),
]);

export const admins = sqliteTable('admins', {
  id: integer('id').primaryKey(),
  username: text('username').notNull(),
  passwordHash: text('password_hash').notNull(),
  webauthnUserHandle: bytes('webauthn_user_handle').notNull().unique(),
}, t => [
  check('admins_id_check', sql`id = 1`),
  check('admins_username_check', sql`length(username) BETWEEN 1 AND 64 AND username = trim(username)`),
  check('admins_webauthn_user_handle_check', byteLength(t.webauthnUserHandle, 32)),
]);

const adminId = () => integer('admin_id').notNull().references(() => admins.id, { onDelete: 'cascade' });

export const adminSessions = sqliteTable('admin_sessions', {
  tokenHash: bytes('token_hash').notNull().primaryKey(),
  adminId: adminId(),
  expiresAt: instant('expires_at').notNull(),
}, t => [
  check('admin_sessions_token_hash_check', byteLength(t.tokenHash, 32)),
  index('sessions_admin_idx').on(t.adminId),
  index('sessions_expiry_idx').on(t.expiresAt),
]);

export const adminTotp = sqliteTable('admin_totp', {
  adminId: adminId().primaryKey(),
  secretEncrypted: bytes('secret_encrypted').notNull(),
  lastUsedStep: counter('last_used_step').notNull(),
  recoveryCode: text('recovery_code').notNull(),
});

export const passkeys = sqliteTable('passkeys', {
  id: identity(),
  adminId: adminId(),
  name: text('name').notNull(),
  credentialId: bytes('credential_id').notNull().unique(),
  publicKey: bytes('public_key').notNull(),
  signCount: counter('sign_count').notNull(),
  uvInitialized: boolean('uv_initialized').notNull(),
  backupEligible: boolean('backup_eligible').notNull(),
  backupState: boolean('backup_state').notNull(),
  transports: text('transports', { mode: 'json' }).notNull().default(sql`'[]'`),
}, t => [
  check('passkeys_name_check', sql`length(name) > 0`),
  check('passkeys_credential_id_check', sql`typeof(credential_id) = 'blob' AND length(credential_id) BETWEEN 1 AND 1023`),
  check('passkeys_sign_count_check', sql`sign_count >= 0`),
  check('passkeys_flags_check', sql`uv_initialized IN (0, 1) AND backup_eligible IN (0, 1) AND backup_state IN (0, 1)`),
  check('passkeys_transports_check', sql`json_valid(transports) AND json_type(transports) = 'array'`),
  index('passkeys_admin_idx').on(t.adminId),
]);

export const authFlows = sqliteTable('auth_flows', {
  flowId: bytes('flow_id').notNull().primaryKey(),
  adminId: adminId(),
  purpose: text('purpose').notNull(),
  sessionHash: bytes('session_hash').references(() => adminSessions.tokenHash, { onDelete: 'cascade' }),
  browserHash: bytes('browser_hash'),
  challenge: bytes('challenge'),
  pendingSecretEncrypted: bytes('pending_secret_encrypted'),
  expiresAt: instant('expires_at').notNull(),
}, t => [
  check('auth_flows_flow_id_check', byteLength(t.flowId, 32)),
  check('auth_flows_browser_hash_check', sql`${t.browserHash} IS NULL OR (${byteLength(t.browserHash, 32)})`),
  check('auth_flows_purpose_check', sql`purpose IN ('passkey_login', 'passkey_register', 'totp_setup')`),
  check('auth_flows_binding_check', flowBinding),
  check('auth_flows_payload_check', flowPayload),
  index('flows_admin_idx').on(t.adminId),
  index('flows_expiry_idx').on(t.expiresAt),
]);

export const webhooks = sqliteTable('webhooks', {
  id: identity(),
  name: text('name').notNull(),
  url: text('url').notNull(),
}, () => [check('webhooks_name_check', sql`length(name) > 0`)]);

// A failed guard aborts the entire D1 batch, including preceding writes.
export const d1Assert = sqliteTable('d1_assert', {
  ok: integer('ok').notNull(),
}, () => [check('d1_precondition', sql`ok = 1`)]);
