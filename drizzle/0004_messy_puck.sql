CREATE TABLE `guest_trials` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`payload` text,
	`lease_until` integer DEFAULT 0 NOT NULL,
	`user_id` text,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `accounts`(`user_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `trial_expiry` ON `guest_trials` (`expires_at`);