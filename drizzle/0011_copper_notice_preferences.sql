CREATE TABLE `copper_job_mail` (
	`id` text PRIMARY KEY NOT NULL,
	`job_id` text NOT NULL,
	`kind` text NOT NULL,
	`report_at` integer NOT NULL,
	`checks` integer NOT NULL,
	`active_ms` integer NOT NULL,
	`job_state` text NOT NULL,
	`available_at` integer NOT NULL,
	`expires_at` integer,
	`sent_at` integer,
	`lease_until` integer DEFAULT 0 NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`job_id`) REFERENCES `demo_research_jobs`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "copper_job_mail_kind" CHECK("copper_job_mail"."kind" IN ('release','weekly'))
);
--> statement-breakpoint
CREATE INDEX `copper_job_mail_due` ON `copper_job_mail` (`sent_at`,`available_at`);--> statement-breakpoint
CREATE TABLE `copper_mail_preferences` (
	`user_id` text PRIMARY KEY NOT NULL,
	`ready` integer DEFAULT 0 NOT NULL,
	`result` integer DEFAULT 0 NOT NULL,
	`refund` integer DEFAULT 0 NOT NULL,
	`weekly` integer DEFAULT 0 NOT NULL,
	`weekly_since` integer DEFAULT 0 NOT NULL,
	`legacy` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `demo_accounts`(`user_id`) ON UPDATE no action ON DELETE cascade
);
