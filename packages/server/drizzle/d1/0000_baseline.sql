CREATE TABLE `admin_sessions` (
	`token_hash` blob PRIMARY KEY NOT NULL,
	`admin_id` integer NOT NULL,
	`expires_at` integer NOT NULL,
	FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "admin_sessions_token_hash_check" CHECK(typeof("admin_sessions"."token_hash") = 'blob' AND length("admin_sessions"."token_hash") = 32)
);
--> statement-breakpoint
CREATE INDEX `sessions_admin_idx` ON `admin_sessions` (`admin_id`);--> statement-breakpoint
CREATE INDEX `sessions_expiry_idx` ON `admin_sessions` (`expires_at`);--> statement-breakpoint
CREATE TABLE `admin_totp` (
	`admin_id` integer PRIMARY KEY NOT NULL,
	`secret_encrypted` blob NOT NULL,
	`last_used_step` integer NOT NULL,
	`recovery_code` text NOT NULL,
	FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `admins` (
	`id` integer PRIMARY KEY NOT NULL,
	`username` text NOT NULL,
	`password_hash` text NOT NULL,
	`webauthn_user_handle` blob NOT NULL,
	CONSTRAINT "admins_id_check" CHECK(id = 1),
	CONSTRAINT "admins_username_check" CHECK(length(username) BETWEEN 1 AND 64 AND username = trim(username)),
	CONSTRAINT "admins_webauthn_user_handle_check" CHECK(typeof("admins"."webauthn_user_handle") = 'blob' AND length("admins"."webauthn_user_handle") = 32)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `admins_webauthn_user_handle_unique` ON `admins` (`webauthn_user_handle`);--> statement-breakpoint
CREATE TABLE `auth_flows` (
	`flow_id` blob PRIMARY KEY NOT NULL,
	`admin_id` integer NOT NULL,
	`purpose` text NOT NULL,
	`session_hash` blob,
	`browser_hash` blob,
	`challenge` blob,
	`pending_secret_encrypted` blob,
	`expires_at` integer NOT NULL,
	FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`session_hash`) REFERENCES `admin_sessions`(`token_hash`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "auth_flows_flow_id_check" CHECK(typeof("auth_flows"."flow_id") = 'blob' AND length("auth_flows"."flow_id") = 32),
	CONSTRAINT "auth_flows_browser_hash_check" CHECK("auth_flows"."browser_hash" IS NULL OR (typeof("auth_flows"."browser_hash") = 'blob' AND length("auth_flows"."browser_hash") = 32)),
	CONSTRAINT "auth_flows_purpose_check" CHECK(purpose IN ('passkey_login', 'passkey_register', 'totp_setup')),
	CONSTRAINT "auth_flows_binding_check" CHECK((purpose = 'passkey_login' AND browser_hash IS NOT NULL AND session_hash IS NULL)
  OR (purpose IN ('passkey_register', 'totp_setup') AND browser_hash IS NULL AND session_hash IS NOT NULL)),
	CONSTRAINT "auth_flows_payload_check" CHECK((purpose = 'totp_setup' AND challenge IS NULL AND pending_secret_encrypted IS NOT NULL)
  OR (purpose <> 'totp_setup' AND challenge IS NOT NULL AND pending_secret_encrypted IS NULL))
);
--> statement-breakpoint
CREATE INDEX `flows_admin_idx` ON `auth_flows` (`admin_id`);--> statement-breakpoint
CREATE INDEX `flows_expiry_idx` ON `auth_flows` (`expires_at`);--> statement-breakpoint
CREATE TABLE `d1_assert` (
	`ok` integer NOT NULL,
	CONSTRAINT "d1_precondition" CHECK(ok = 1)
);
--> statement-breakpoint
CREATE TABLE `installation_secrets` (
	`id` integer PRIMARY KEY NOT NULL,
	`build_secret` text NOT NULL,
	`totp_encryption_key` blob NOT NULL,
	CONSTRAINT "installation_secrets_id_check" CHECK(id = 1),
	CONSTRAINT "installation_secrets_build_secret_check" CHECK(length(build_secret) > 0),
	CONSTRAINT "installation_secrets_totp_encryption_key_check" CHECK(typeof("installation_secrets"."totp_encryption_key") = 'blob' AND length("installation_secrets"."totp_encryption_key") = 32)
);
--> statement-breakpoint
CREATE TABLE `passkeys` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`admin_id` integer NOT NULL,
	`name` text NOT NULL,
	`credential_id` blob NOT NULL,
	`public_key` blob NOT NULL,
	`sign_count` integer NOT NULL,
	`uv_initialized` integer NOT NULL,
	`backup_eligible` integer NOT NULL,
	`backup_state` integer NOT NULL,
	`transports` text DEFAULT '[]' NOT NULL,
	FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "passkeys_name_check" CHECK(length(name) > 0),
	CONSTRAINT "passkeys_credential_id_check" CHECK(typeof(credential_id) = 'blob' AND length(credential_id) BETWEEN 1 AND 1023),
	CONSTRAINT "passkeys_sign_count_check" CHECK(sign_count >= 0),
	CONSTRAINT "passkeys_flags_check" CHECK(uv_initialized IN (0, 1) AND backup_eligible IN (0, 1) AND backup_state IN (0, 1)),
	CONSTRAINT "passkeys_transports_check" CHECK(json_valid(transports) AND json_type(transports) = 'array')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `passkeys_credential_id_unique` ON `passkeys` (`credential_id`);--> statement-breakpoint
CREATE INDEX `passkeys_admin_idx` ON `passkeys` (`admin_id`);--> statement-breakpoint
CREATE TABLE `settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`webhooks_enabled` integer DEFAULT false NOT NULL,
	`admin_revision` integer DEFAULT 0 NOT NULL,
	`sites_revision` integer DEFAULT 0 NOT NULL,
	CONSTRAINT "settings_admin_revision_check" CHECK(admin_revision >= 0),
	CONSTRAINT "settings_enabled_check" CHECK(webhooks_enabled IN (0, 1)),
	CONSTRAINT "settings_id_check" CHECK(id = 1),
	CONSTRAINT "settings_sites_revision_check" CHECK(sites_revision >= 0)
);
--> statement-breakpoint
CREATE TABLE `sites` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`site_name` text NOT NULL,
	`site_description` text NOT NULL,
	`site_url` text NOT NULL,
	`favicon_url` text NOT NULL,
	`is_approved` integer DEFAULT false NOT NULL,
	`deleted_at` integer,
	CONSTRAINT "sites_site_name_check" CHECK(length("sites"."site_name") BETWEEN 1 AND 20 AND "sites"."site_name" = trim("sites"."site_name")
    AND instr("sites"."site_name", char(0)) = 0 AND instr("sites"."site_name", char(10)) = 0 AND instr("sites"."site_name", char(13)) = 0
    AND instr("sites"."site_name", char(8232)) = 0 AND instr("sites"."site_name", char(8233)) = 0),
	CONSTRAINT "sites_site_description_check" CHECK(length("sites"."site_description") BETWEEN 1 AND 20 AND "sites"."site_description" = trim("sites"."site_description")
    AND instr("sites"."site_description", char(0)) = 0 AND instr("sites"."site_description", char(10)) = 0 AND instr("sites"."site_description", char(13)) = 0
    AND instr("sites"."site_description", char(8232)) = 0 AND instr("sites"."site_description", char(8233)) = 0),
	CONSTRAINT "sites_site_url_check" CHECK(length(CAST(site_url AS BLOB)) <= 2048),
	CONSTRAINT "sites_favicon_url_check" CHECK(length(CAST(favicon_url AS BLOB)) <= 2048),
	CONSTRAINT "sites_approved_check" CHECK(is_approved IN (0, 1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sites_site_url_key` ON `sites` (`site_url`);--> statement-breakpoint
CREATE INDEX `sites_status_idx` ON `sites` (`deleted_at`,`is_approved`,`id`);--> statement-breakpoint
CREATE TABLE `webhooks` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`url` text NOT NULL,
	CONSTRAINT "webhooks_name_check" CHECK(length(name) > 0)
);

--> statement-breakpoint
INSERT INTO settings (id) VALUES (1);
--> statement-breakpoint
-- Draw 256 random bits as 42 base64url digits and one four-bit final digit.
-- The final two padding bits must be zero for canonical unpadded base64url.
WITH RECURSIVE
  alphabet(chars) AS (VALUES ('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_')),
  secret(value) AS (
    VALUES ('')
    UNION ALL
    SELECT value || substr(chars, 1 + (random() & 63), 1)
    FROM secret, alphabet WHERE length(value) < 42
  )
INSERT INTO installation_secrets (id, build_secret, totp_encryption_key)
SELECT 1, value || substr(chars, 1 + 4 * (random() & 15), 1), randomblob(32)
FROM secret, alphabet WHERE length(value) = 42;
