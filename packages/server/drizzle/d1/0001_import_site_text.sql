CREATE TABLE `__new_sites` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`site_name` text NOT NULL,
	`site_description` text NOT NULL,
	`site_url` text NOT NULL,
	`favicon_url` text NOT NULL,
	`is_approved` integer DEFAULT false NOT NULL,
	`deleted_at` integer,
	CONSTRAINT "sites_site_name_check" CHECK(length("__new_sites"."site_name") > 0 AND "__new_sites"."site_name" = trim("__new_sites"."site_name")
    AND instr("__new_sites"."site_name", char(0)) = 0 AND instr("__new_sites"."site_name", char(10)) = 0 AND instr("__new_sites"."site_name", char(13)) = 0
    AND instr("__new_sites"."site_name", char(8232)) = 0 AND instr("__new_sites"."site_name", char(8233)) = 0),
	CONSTRAINT "sites_site_description_check" CHECK("__new_sites"."site_description" = trim("__new_sites"."site_description")
    AND instr("__new_sites"."site_description", char(0)) = 0 AND instr("__new_sites"."site_description", char(10)) = 0 AND instr("__new_sites"."site_description", char(13)) = 0
    AND instr("__new_sites"."site_description", char(8232)) = 0 AND instr("__new_sites"."site_description", char(8233)) = 0),
	CONSTRAINT "sites_site_url_check" CHECK(length(CAST(site_url AS BLOB)) <= 2048),
	CONSTRAINT "sites_favicon_url_check" CHECK(length(CAST(favicon_url AS BLOB)) <= 2048),
	CONSTRAINT "sites_approved_check" CHECK(is_approved IN (0, 1))
);
--> statement-breakpoint
INSERT INTO `__new_sites`("id", "site_name", "site_description", "site_url", "favicon_url", "is_approved", "deleted_at") SELECT "id", "site_name", "site_description", "site_url", "favicon_url", "is_approved", "deleted_at" FROM `sites`;--> statement-breakpoint
-- Keep IDs previously issued to sites that were permanently deleted.
UPDATE sqlite_sequence SET seq = max(seq, coalesce((SELECT seq FROM sqlite_sequence WHERE name = 'sites'), 0))
WHERE name = '__new_sites';--> statement-breakpoint
DROP TABLE `sites`;--> statement-breakpoint
ALTER TABLE `__new_sites` RENAME TO `sites`;--> statement-breakpoint
CREATE UNIQUE INDEX `sites_site_url_key` ON `sites` (`site_url`);--> statement-breakpoint
CREATE INDEX `sites_status_idx` ON `sites` (`deleted_at`,`is_approved`,`id`);
