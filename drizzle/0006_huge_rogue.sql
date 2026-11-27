CREATE TABLE `demo_accounts` (
	`user_id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`policy` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `accounts`(`user_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `demo_accounts_email_unique` ON `demo_accounts` (`email`);--> statement-breakpoint
CREATE TABLE `demo_forecasts` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`instrument` text NOT NULL,
	`matures_at` integer NOT NULL,
	`confirmed_at` integer NOT NULL,
	`policy` text NOT NULL,
	`payload` text NOT NULL,
	`status` text DEFAULT 'held' NOT NULL,
	`observed` text,
	`source_url` text,
	`settled_at` integer,
	`next_check_at` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `demo_accounts`(`user_id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "demo_state" CHECK("demo_forecasts"."status" IN ('held','consumed','refunded')),
	CONSTRAINT "demo_clock" CHECK("demo_forecasts"."confirmed_at"<"demo_forecasts"."matures_at" AND (("demo_forecasts"."status"='held' AND "demo_forecasts"."settled_at" IS NULL AND "demo_forecasts"."observed" IS NULL AND "demo_forecasts"."source_url" IS NULL) OR ("demo_forecasts"."status"!='held' AND "demo_forecasts"."settled_at" IS NOT NULL AND "demo_forecasts"."settled_at">="demo_forecasts"."matures_at" AND "demo_forecasts"."observed" IS NOT NULL AND "demo_forecasts"."source_url" IS NOT NULL)))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `demo_one_target` ON `demo_forecasts` (`user_id`,`instrument`,`matures_at`);--> statement-breakpoint
CREATE INDEX `demo_due` ON `demo_forecasts` (`status`,`next_check_at`,`matures_at`);--> statement-breakpoint
CREATE TABLE `demo_grants` (
	`user_tag` text PRIMARY KEY NOT NULL,
	`email_tag` text NOT NULL,
	`ip_tag` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `demo_grants_email_tag_unique` ON `demo_grants` (`email_tag`);--> statement-breakpoint
CREATE UNIQUE INDEX `demo_grants_ip_tag_unique` ON `demo_grants` (`ip_tag`);--> statement-breakpoint
CREATE TABLE `demo_mail` (
	`id` text PRIMARY KEY NOT NULL,
	`forecast_id` text NOT NULL,
	`kind` text NOT NULL,
	`created_at` integer NOT NULL,
	`sent_at` integer,
	`lease_until` integer DEFAULT 0 NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`available_at` integer NOT NULL,
	FOREIGN KEY (`forecast_id`) REFERENCES `demo_forecasts`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "demo_mail_kind" CHECK("demo_mail"."kind" IN ('reminder','result'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `demo_notice_once` ON `demo_mail` (`forecast_id`,`kind`);--> statement-breakpoint
CREATE INDEX `demo_mail_due` ON `demo_mail` (`sent_at`,`available_at`);--> statement-breakpoint
CREATE TABLE `demo_quotes` (
	`user_id` text PRIMARY KEY NOT NULL,
	`id` text NOT NULL,
	`instrument` text NOT NULL,
	`matures_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`eligible` integer NOT NULL,
	`policy` text NOT NULL,
	`payload` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `demo_accounts`(`user_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `demo_quotes_id_unique` ON `demo_quotes` (`id`);--> statement-breakpoint
CREATE TABLE `demo_ticks` (
	`id` integer PRIMARY KEY NOT NULL,
	`ticket` text NOT NULL,
	`expires_at` integer NOT NULL,
	`last_run` integer DEFAULT 0 NOT NULL
);
