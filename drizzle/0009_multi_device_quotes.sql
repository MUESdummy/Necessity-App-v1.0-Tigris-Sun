CREATE TABLE `demo_pending_quotes` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`instrument` text NOT NULL,
	`matures_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`eligible` integer NOT NULL,
	`policy` text NOT NULL,
	`payload` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `demo_accounts`(`user_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `demo_quote_expiry` ON `demo_pending_quotes` (`expires_at`);--> statement-breakpoint
CREATE INDEX `demo_quote_owner` ON `demo_pending_quotes` (`user_id`);--> statement-breakpoint
ALTER TABLE `demo_research_jobs` ADD `released_at` integer;