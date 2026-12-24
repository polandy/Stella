CREATE TABLE `gift_occasion_person` (
	`household_id` text NOT NULL,
	`occasion` text NOT NULL,
	`contact_id` text NOT NULL,
	`on_list` integer NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`household_id`, `occasion`, `contact_id`),
	FOREIGN KEY (`household_id`) REFERENCES `household`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`contact_id`) REFERENCES `contact`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "gift_occasion_person_occasion" CHECK("gift_occasion_person"."occasion" in ('christmas')),
	CONSTRAINT "gift_occasion_person_on_list" CHECK("gift_occasion_person"."on_list" in (0, 1))
);
--> statement-breakpoint
CREATE INDEX `gift_occasion_person_household_idx` ON `gift_occasion_person` (`household_id`,`occasion`);