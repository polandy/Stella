-- An estimated birth year gets its own column (docs/dev/03 §3.4); `updated_at` stays, or an undo takes the person for changed.
ALTER TABLE `contact` ADD `birth_year_estimate` text;--> statement-breakpoint
UPDATE `contact` SET `birth_year_estimate` = `birth_date`, `birth_date` = NULL, `birth_date_precision` = 'full' WHERE `birth_date_precision` = 'age';--> statement-breakpoint
CREATE TRIGGER `contact_birth_date_precision_insert` BEFORE INSERT ON `contact`
WHEN new.`birth_date_precision` = 'age'
BEGIN
	SELECT RAISE(ABORT, 'CHECK constraint failed: contact_birth_date_precision');
END;--> statement-breakpoint
CREATE TRIGGER `contact_birth_date_precision_update` BEFORE UPDATE OF `birth_date_precision` ON `contact`
WHEN new.`birth_date_precision` = 'age'
BEGIN
	SELECT RAISE(ABORT, 'CHECK constraint failed: contact_birth_date_precision');
END;--> statement-breakpoint
CREATE TRIGGER `contact_birth_year_estimate_insert` BEFORE INSERT ON `contact`
WHEN new.`birth_year_estimate` IS NOT NULL AND new.`birth_date` IS NOT NULL AND new.`birth_date_precision` <> 'month_day'
BEGIN
	SELECT RAISE(ABORT, 'CHECK constraint failed: contact_birth_year_estimate');
END;--> statement-breakpoint
CREATE TRIGGER `contact_birth_year_estimate_update` BEFORE UPDATE OF `birth_date`, `birth_date_precision`, `birth_year_estimate` ON `contact`
WHEN new.`birth_year_estimate` IS NOT NULL AND new.`birth_date` IS NOT NULL AND new.`birth_date_precision` <> 'month_day'
BEGIN
	SELECT RAISE(ABORT, 'CHECK constraint failed: contact_birth_year_estimate');
END;
