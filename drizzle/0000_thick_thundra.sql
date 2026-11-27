CREATE TABLE `accounts` (
	`user_id` text PRIMARY KEY NOT NULL,
	`trial_copper` integer DEFAULT 1 NOT NULL,
	`accepted_version` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT "trial_nonnegative" CHECK("accounts"."trial_copper" >= 0 AND "accounts"."trial_copper" <= 1)
);
--> statement-breakpoint
CREATE TABLE `audits` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`type` text NOT NULL,
	`subject` text NOT NULL,
	`at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `audit_once` ON `audits` (`user_id`,`type`,`subject`);--> statement-breakpoint
CREATE TABLE `feed_cache` (
	`key` text PRIMARY KEY NOT NULL,
	`payload` text,
	`fetched_at` integer DEFAULT 0 NOT NULL,
	`lease_until` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `request_limits` (
	`key` text PRIMARY KEY NOT NULL,
	`until` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `research` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`request_key` text NOT NULL,
	`question` text NOT NULL,
	`instrument` text NOT NULL,
	`days` integer NOT NULL,
	`status` text DEFAULT 'awaiting_evidence' NOT NULL,
	`created_at` integer NOT NULL,
	`policy_version` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `accounts`(`user_id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "valid_horizon" CHECK("research"."days" = 12 OR ("research"."days" >= 14 AND "research"."days" <= 84))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `research_idempotency` ON `research` (`user_id`,`request_key`);--> statement-breakpoint
CREATE INDEX `research_user_created` ON `research` (`user_id`,`created_at`);