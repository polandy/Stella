ALTER TABLE `photo` ADD `gift_stock_item_id` text;--> statement-breakpoint
CREATE UNIQUE INDEX `photo_stock_item_idx` ON `photo` (`gift_stock_item_id`);