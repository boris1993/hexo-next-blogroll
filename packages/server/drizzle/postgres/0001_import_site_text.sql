ALTER TABLE "sites" DROP CONSTRAINT "sites_site_description_check";--> statement-breakpoint
ALTER TABLE "sites" ALTER COLUMN "site_name" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "sites" ALTER COLUMN "site_description" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "sites" ADD CONSTRAINT "sites_site_description_check" CHECK (char_length("site_description") = char_length(trim("site_description"))
    AND position(chr(10) IN "site_description") = 0 AND position(chr(13) IN "site_description") = 0
    AND position(chr(8232) IN "site_description") = 0 AND position(chr(8233) IN "site_description") = 0);
