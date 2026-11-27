CREATE TABLE `demo_previews` (
	`owner_key` text PRIMARY KEY NOT NULL,
	`user_id` text,
	`lease_id` text NOT NULL,
	`lease_until` integer NOT NULL,
	`selection` text NOT NULL,
	`issued_at` integer,
	`payload` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `demo_previews_user_id_unique` ON `demo_previews` (`user_id`);--> statement-breakpoint
CREATE TABLE `email_challenges` (
	`address_key` text PRIMARY KEY NOT NULL,
	`browser_key` text NOT NULL,
	`proof` text NOT NULL,
	`sent_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX `email_challenge_expiry` ON `email_challenges` (`expires_at`);--> statement-breakpoint
CREATE TABLE `email_sessions` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`email` text NOT NULL,
	`expires_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `email_session_expiry` ON `email_sessions` (`expires_at`);--> statement-breakpoint
CREATE INDEX `email_session_user` ON `email_sessions` (`user_id`);