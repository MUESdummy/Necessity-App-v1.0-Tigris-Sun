CREATE TABLE `closed_accounts` (
	`user_id` text PRIMARY KEY NOT NULL,
	`closed_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `deletion_challenges` (
	`user_id` text PRIMARY KEY NOT NULL,
	`challenge_id` text NOT NULL,
	`code_hash` text NOT NULL,
	`expires_at` integer NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`sent_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `accounts`(`user_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `preferences` (
	`user_id` text PRIMARY KEY NOT NULL,
	`theme` text DEFAULT 'system' NOT NULL,
	`interests` text DEFAULT '' NOT NULL,
	`location_enabled` integer DEFAULT 0 NOT NULL,
	`region` text,
	`email_reminders` integer DEFAULT 0 NOT NULL,
	`email` text,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `accounts`(`user_id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "valid_theme" CHECK("preferences"."theme" IN ('system','light','dark')),
	CONSTRAINT "boolean_preferences" CHECK("preferences"."location_enabled" IN (0,1) AND "preferences"."email_reminders" IN (0,1))
);
--> statement-breakpoint
CREATE TABLE `forecast_results` (
	`research_id` text PRIMARY KEY NOT NULL,
	`issued_at` integer,
	`matures_at` integer,
	`lower_bound` text,
	`upper_bound` text,
	`coverage` text,
	`point_estimate` text,
	`observed_value` text,
	`observed_at` integer,
	`unit` text,
	`outcome_source` text,
	`metric` text,
	FOREIGN KEY (`research_id`) REFERENCES `research`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `research` ADD `category` text DEFAULT 'crypto' NOT NULL;