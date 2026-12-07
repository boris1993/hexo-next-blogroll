ALTER TABLE `sites` DROP CONSTRAINT `sites_site_description_check`,
  MODIFY COLUMN `site_name` mediumtext NOT NULL,
  MODIFY COLUMN `site_description` mediumtext NOT NULL,
  ADD CONSTRAINT `sites_site_description_check` CHECK (char_length(`site_description`) = char_length(trim(`site_description`))
    AND position(CONVERT(X'0a' USING utf8mb4) IN `site_description`) = 0 AND position(CONVERT(X'0d' USING utf8mb4) IN `site_description`) = 0
    AND position(CONVERT(X'e280a8' USING utf8mb4) IN `site_description`) = 0 AND position(CONVERT(X'e280a9' USING utf8mb4) IN `site_description`) = 0);
