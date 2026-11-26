'use strict';

import { sql } from 'drizzle-orm';
import {
  bigint, boolean, check, customType, index, integer, jsonb, pgTable, smallint, text, timestamp, varchar,
} from 'drizzle-orm/pg-core';
import { byteLength, flowBinding, flowPayload, singleLine, trimmedNonEmpty } from './schema-checks.js';

const bytea = customType({ dataType: () => 'bytea' });
const exactText = customType({ dataType: () => 'text COLLATE "C"' });
const exactVarchar = customType({ dataType: ({ length }) => `varchar(${length}) COLLATE "C"` });
const instant = name => timestamp(name, { withTimezone: true, mode: 'date' });
const signedBigint = name => bigint(name, { mode: 'bigint' });
const identity = () => integer('id').primaryKey().generatedByDefaultAsIdentity();
const newline = code => sql`chr(${sql.raw(String(code))})`;

export const sites = pgTable('sites', {
  id: identity(),
  siteName: varchar('site_name', { length: 20 }).notNull(),
  siteDescription: varchar('site_description', { length: 20 }).notNull(),
  siteUrl: exactText('site_url').notNull().unique('sites_site_url_key'),
  faviconUrl: exactText('favicon_url').notNull(),
  isApproved: boolean('is_approved').notNull().default(false),
  deletedAt: instant('deleted_at'),
}, t => [
  check('sites_site_name_check', singleLine(t.siteName, newline)),
  check('sites_site_description_check', singleLine(t.siteDescription, newline)),
  check('sites_site_url_check', sql`octet_length(site_url) <= 2048`),
  check('sites_favicon_url_check', sql`octet_length(favicon_url) <= 2048`),
  index('sites_status_idx').on(t.deletedAt, t.isApproved, t.id),
]);

export const settings = pgTable('settings', {
  id: smallint('id').primaryKey(),
  webhooksEnabled: boolean('webhooks_enabled').notNull().default(false),
  sitesRevision: signedBigint('sites_revision').notNull().default(0),
}, () => [
  check('settings_id_check', sql`id = 1`),
  check('settings_sites_revision_check', sql`sites_revision >= 0`),
]);

export const installationSecrets = pgTable('installation_secrets', {
  id: smallint('id').primaryKey(),
  buildSecret: text('build_secret').notNull(),
  totpEncryptionKey: bytea('totp_encryption_key').notNull(),
}, t => [
  check('installation_secrets_id_check', sql`id = 1`),
  check('installation_secrets_build_secret_check', sql`octet_length(build_secret) > 0`),
  check('installation_secrets_totp_encryption_key_check', byteLength(t.totpEncryptionKey, 32)),
]);

export const admins = pgTable('admins', {
  id: smallint('id').primaryKey(),
  username: exactVarchar('username', { length: 64 }).notNull(),
  passwordHash: text('password_hash').notNull(),
  webauthnUserHandle: bytea('webauthn_user_handle').notNull().unique(),
}, t => [
  check('admins_id_check', sql`id = 1`),
  check('admins_username_check', trimmedNonEmpty(t.username)),
  check('admins_webauthn_user_handle_check', byteLength(t.webauthnUserHandle, 32)),
]);

const adminId = () => smallint('admin_id').notNull().references(() => admins.id, { onDelete: 'cascade' });

export const adminSessions = pgTable('admin_sessions', {
  tokenHash: bytea('token_hash').primaryKey(),
  adminId: adminId(),
  expiresAt: instant('expires_at').notNull(),
}, t => [
  check('admin_sessions_token_hash_check', byteLength(t.tokenHash, 32)),
  index('sessions_admin_idx').on(t.adminId),
  index('sessions_expiry_idx').on(t.expiresAt),
]);

export const adminTotp = pgTable('admin_totp', {
  adminId: adminId().primaryKey(),
  secretEncrypted: bytea('secret_encrypted').notNull(),
  lastUsedStep: signedBigint('last_used_step').notNull(),
  recoveryCode: exactText('recovery_code').notNull(),
});

export const passkeys = pgTable('passkeys', {
  id: identity(),
  adminId: adminId(),
  name: text('name').notNull(),
  credentialId: bytea('credential_id').notNull().unique(),
  publicKey: bytea('public_key').notNull(),
  signCount: signedBigint('sign_count').notNull(),
  uvInitialized: boolean('uv_initialized').notNull(),
  backupEligible: boolean('backup_eligible').notNull(),
  backupState: boolean('backup_state').notNull(),
  transports: jsonb('transports').notNull().default([]),
}, t => [
  check('passkeys_name_check', sql`char_length(name) > 0`),
  check('passkeys_credential_id_check', sql`octet_length(credential_id) BETWEEN 1 AND 1023`),
  check('passkeys_sign_count_check', sql`sign_count >= 0`),
  index('passkeys_admin_idx').on(t.adminId),
]);

export const authFlows = pgTable('auth_flows', {
  flowId: bytea('flow_id').primaryKey(),
  adminId: adminId(),
  purpose: exactVarchar('purpose', { length: 32 }).notNull(),
  sessionHash: bytea('session_hash').references(() => adminSessions.tokenHash, { onDelete: 'cascade' }),
  browserHash: bytea('browser_hash'),
  challenge: bytea('challenge'),
  pendingSecretEncrypted: bytea('pending_secret_encrypted'),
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

export const webhooks = pgTable('webhooks', {
  id: identity(),
  name: text('name').notNull(),
  url: exactText('url').notNull(),
}, () => [check('webhooks_name_check', sql`char_length(name) > 0`)]);
