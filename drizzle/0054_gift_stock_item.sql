CREATE TABLE `gift_stock_item` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`created_by` text NOT NULL,
	`visibility` text DEFAULT 'shared' NOT NULL,
	`title` text NOT NULL,
	`note` text,
	`url` text,
	`value` integer,
	`count` integer NOT NULL,
	`age_from` integer,
	`age_to` integer,
	`bought_on` text,
	`bought_at` text,
	`stored_at` text,
	`created_at` integer DEFAULT (cast(strftime('%s','now') as integer) * 1000) NOT NULL,
	`updated_at` integer DEFAULT (cast(strftime('%s','now') as integer) * 1000) NOT NULL,
	FOREIGN KEY (`household_id`) REFERENCES `household`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
ALTER TABLE `gift` ADD `stock_item_id` text REFERENCES gift_stock_item(id);--> statement-breakpoint
CREATE INDEX `gift_stock_item_idx` ON `gift` (`stock_item_id`);--> statement-breakpoint
CREATE TRIGGER `gift_stock_item_visibility_insert` BEFORE INSERT ON `gift_stock_item`
WHEN new.`visibility` NOT IN ('shared', 'private')
BEGIN
	SELECT RAISE(ABORT, 'CHECK constraint failed: gift_stock_item_visibility');
END;--> statement-breakpoint
CREATE TRIGGER `gift_stock_item_visibility_update` BEFORE UPDATE OF `visibility` ON `gift_stock_item`
WHEN new.`visibility` NOT IN ('shared', 'private')
BEGIN
	SELECT RAISE(ABORT, 'CHECK constraint failed: gift_stock_item_visibility');
END;
