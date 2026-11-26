CREATE TABLE IF NOT EXISTS `admins` (
	`id` smallint NOT NULL,
	`username` varchar(64) COLLATE utf8mb4_0900_bin NOT NULL,
	`password_hash` text NOT NULL,
	`webauthn_user_handle` varbinary(32) NOT NULL,
	CONSTRAINT `admins_id` PRIMARY KEY(`id`),
	CONSTRAINT `admins_webauthn_user_handle_unique` UNIQUE(`webauthn_user_handle`),
	CONSTRAINT `admins_id_check` CHECK(id = 1),
	CONSTRAINT `admins_username_check` CHECK(char_length(`username`) > 0 AND char_length(`username`) = char_length(trim(`username`))),
	CONSTRAINT `admins_webauthn_user_handle_check` CHECK(octet_length(`webauthn_user_handle`) = 32)
) ENGINE=InnoDB ROW_FORMAT=DYNAMIC DEFAULT CHARSET=utf8mb4;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `admin_sessions` (
	`token_hash` varbinary(32) NOT NULL,
	`admin_id` smallint NOT NULL,
	`expires_at` datetime(6) NOT NULL,
	CONSTRAINT `admin_sessions_token_hash` PRIMARY KEY(`token_hash`),
	CONSTRAINT `admin_sessions_token_hash_check` CHECK(octet_length(`token_hash`) = 32),
	CONSTRAINT `admin_sessions_admin_id_admins_id_fk` FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON DELETE cascade ON UPDATE no action,
	INDEX `sessions_admin_idx` (`admin_id`),
	INDEX `sessions_expiry_idx` (`expires_at`)
) ENGINE=InnoDB ROW_FORMAT=DYNAMIC DEFAULT CHARSET=utf8mb4;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `admin_totp` (
	`admin_id` smallint NOT NULL,
	`secret_encrypted` blob NOT NULL,
	`last_used_step` bigint NOT NULL,
	`recovery_code` text COLLATE utf8mb4_0900_bin NOT NULL,
	CONSTRAINT `admin_totp_admin_id` PRIMARY KEY(`admin_id`),
	CONSTRAINT `admin_totp_admin_id_admins_id_fk` FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON DELETE cascade ON UPDATE no action
) ENGINE=InnoDB ROW_FORMAT=DYNAMIC DEFAULT CHARSET=utf8mb4;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `auth_flows` (
	`flow_id` varbinary(32) NOT NULL,
	`admin_id` smallint NOT NULL,
	`purpose` varchar(32) COLLATE utf8mb4_0900_bin NOT NULL,
	`session_hash` varbinary(32),
	`browser_hash` varbinary(32),
	`challenge` blob,
	`pending_secret_encrypted` blob,
	`expires_at` datetime(6) NOT NULL,
	CONSTRAINT `auth_flows_flow_id` PRIMARY KEY(`flow_id`),
	CONSTRAINT `auth_flows_flow_id_check` CHECK(octet_length(`flow_id`) = 32),
	CONSTRAINT `auth_flows_browser_hash_check` CHECK(octet_length(`browser_hash`) = 32),
	CONSTRAINT `auth_flows_purpose_check` CHECK(purpose IN ('passkey_login', 'passkey_register', 'totp_setup')),
	CONSTRAINT `auth_flows_binding_check` CHECK((purpose = 'passkey_login' AND browser_hash IS NOT NULL AND session_hash IS NULL)
  OR (purpose IN ('passkey_register', 'totp_setup') AND browser_hash IS NULL AND session_hash IS NOT NULL)),
	CONSTRAINT `auth_flows_payload_check` CHECK((purpose = 'totp_setup' AND challenge IS NULL AND pending_secret_encrypted IS NOT NULL)
  OR (purpose <> 'totp_setup' AND challenge IS NOT NULL AND pending_secret_encrypted IS NULL)),
	CONSTRAINT `auth_flows_admin_id_admins_id_fk` FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON DELETE cascade ON UPDATE no action,
	CONSTRAINT `auth_flows_session_hash_admin_sessions_token_hash_fk` FOREIGN KEY (`session_hash`) REFERENCES `admin_sessions`(`token_hash`) ON DELETE cascade ON UPDATE no action,
	INDEX `flows_admin_idx` (`admin_id`),
	INDEX `flows_expiry_idx` (`expires_at`)
) ENGINE=InnoDB ROW_FORMAT=DYNAMIC DEFAULT CHARSET=utf8mb4;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `installation_secrets` (
	`id` smallint NOT NULL,
	`build_secret` mediumtext NOT NULL,
	`totp_encryption_key` varbinary(32) NOT NULL,
	CONSTRAINT `installation_secrets_id` PRIMARY KEY(`id`),
	CONSTRAINT `installation_secrets_id_check` CHECK(id = 1),
	CONSTRAINT `installation_secrets_build_secret_check` CHECK(octet_length(build_secret) > 0),
	CONSTRAINT `installation_secrets_totp_encryption_key_check` CHECK(octet_length(`totp_encryption_key`) = 32)
) ENGINE=InnoDB ROW_FORMAT=DYNAMIC DEFAULT CHARSET=utf8mb4;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `passkeys` (
	`id` int AUTO_INCREMENT NOT NULL,
	`admin_id` smallint NOT NULL,
	`name` text NOT NULL,
	`credential_id` varbinary(1023) NOT NULL,
	`public_key` blob NOT NULL,
	`sign_count` bigint NOT NULL,
	`uv_initialized` boolean NOT NULL,
	`backup_eligible` boolean NOT NULL,
	`backup_state` boolean NOT NULL,
	`transports` json NOT NULL DEFAULT (JSON_ARRAY()),
	CONSTRAINT `passkeys_id` PRIMARY KEY(`id`),
	CONSTRAINT `passkeys_credential_id_unique` UNIQUE(`credential_id`),
	CONSTRAINT `passkeys_name_check` CHECK(char_length(name) > 0),
	CONSTRAINT `passkeys_credential_id_check` CHECK(octet_length(credential_id) BETWEEN 1 AND 1023),
	CONSTRAINT `passkeys_sign_count_check` CHECK(sign_count >= 0),
	CONSTRAINT `passkeys_uv_initialized_check` CHECK(`uv_initialized` IN (TRUE, FALSE)),
	CONSTRAINT `passkeys_backup_eligible_check` CHECK(`backup_eligible` IN (TRUE, FALSE)),
	CONSTRAINT `passkeys_backup_state_check` CHECK(`backup_state` IN (TRUE, FALSE)),
	CONSTRAINT `passkeys_admin_id_admins_id_fk` FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON DELETE cascade ON UPDATE no action,
	INDEX `passkeys_admin_idx` (`admin_id`)
) ENGINE=InnoDB ROW_FORMAT=DYNAMIC DEFAULT CHARSET=utf8mb4;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `settings` (
	`id` smallint NOT NULL,
	`webhooks_enabled` boolean NOT NULL DEFAULT false,
	`sites_revision` bigint NOT NULL DEFAULT 0,
	CONSTRAINT `settings_id` PRIMARY KEY(`id`),
	CONSTRAINT `settings_id_check` CHECK(id = 1),
	CONSTRAINT `settings_sites_revision_check` CHECK(sites_revision >= 0),
	CONSTRAINT `settings_webhooks_enabled_check` CHECK(`webhooks_enabled` IN (TRUE, FALSE))
) ENGINE=InnoDB ROW_FORMAT=DYNAMIC DEFAULT CHARSET=utf8mb4;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `sites` (
	`id` int AUTO_INCREMENT NOT NULL,
	`site_name` varchar(20) NOT NULL,
	`site_description` varchar(20) NOT NULL,
	`site_url` varbinary(2048) NOT NULL,
	`favicon_url` varbinary(2048) NOT NULL,
	`is_approved` boolean NOT NULL DEFAULT false,
	`deleted_at` datetime(6),
	CONSTRAINT `sites_id` PRIMARY KEY(`id`),
	CONSTRAINT `sites_site_url_key` UNIQUE(`site_url`),
	CONSTRAINT `sites_site_name_check` CHECK(char_length(`site_name`) > 0 AND char_length(`site_name`) = char_length(trim(`site_name`))
    AND position(CONVERT(X'0a' USING utf8mb4) IN `site_name`) = 0 AND position(CONVERT(X'0d' USING utf8mb4) IN `site_name`) = 0
    AND position(CONVERT(X'e280a8' USING utf8mb4) IN `site_name`) = 0 AND position(CONVERT(X'e280a9' USING utf8mb4) IN `site_name`) = 0),
	CONSTRAINT `sites_site_description_check` CHECK(char_length(`site_description`) > 0 AND char_length(`site_description`) = char_length(trim(`site_description`))
    AND position(CONVERT(X'0a' USING utf8mb4) IN `site_description`) = 0 AND position(CONVERT(X'0d' USING utf8mb4) IN `site_description`) = 0
    AND position(CONVERT(X'e280a8' USING utf8mb4) IN `site_description`) = 0 AND position(CONVERT(X'e280a9' USING utf8mb4) IN `site_description`) = 0),
	CONSTRAINT `sites_is_approved_check` CHECK(`is_approved` IN (TRUE, FALSE)),
	INDEX `sites_status_idx` (`deleted_at`,`is_approved`,`id`)
) ENGINE=InnoDB ROW_FORMAT=DYNAMIC DEFAULT CHARSET=utf8mb4;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `webhooks` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` text NOT NULL,
	`url` text COLLATE utf8mb4_0900_bin NOT NULL,
	CONSTRAINT `webhooks_id` PRIMARY KEY(`id`),
	CONSTRAINT `webhooks_name_check` CHECK(char_length(name) > 0)
) ENGINE=InnoDB ROW_FORMAT=DYNAMIC DEFAULT CHARSET=utf8mb4;
