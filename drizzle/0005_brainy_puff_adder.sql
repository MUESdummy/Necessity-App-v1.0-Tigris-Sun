CREATE TABLE `ent_trials` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`payload` text,
	`lease_until` integer DEFAULT 0 NOT NULL,
	`progress` text,
	`user_id` text,
	FOREIGN KEY (`token_hash`) REFERENCES `guest_trials`(`token_hash`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `accounts`(`user_id`) ON UPDATE no action ON DELETE cascade
);
