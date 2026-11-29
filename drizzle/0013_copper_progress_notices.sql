CREATE TABLE `copper_progress_schedule` (
	`job_id` text PRIMARY KEY NOT NULL,
	`daily_due` integer,
	`weekly_due` integer,
	FOREIGN KEY (`job_id`) REFERENCES `demo_research_jobs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `copper_progress_daily_due` ON `copper_progress_schedule` (`daily_due`);--> statement-breakpoint
CREATE INDEX `copper_progress_weekly_due` ON `copper_progress_schedule` (`weekly_due`);--> statement-breakpoint
CREATE TABLE `notice_dispatch_attempts` (
	`notice_id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`attempted_at` integer NOT NULL,
	`body_hash` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `demo_accounts`(`user_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `__new_copper_job_mail` (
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
	CONSTRAINT "copper_job_mail_kind" CHECK("__new_copper_job_mail"."kind" IN ('release','weekly','daily'))
);
--> statement-breakpoint
INSERT INTO `__new_copper_job_mail`("id", "job_id", "kind", "report_at", "checks", "active_ms", "job_state", "available_at", "expires_at", "sent_at", "lease_until", "attempts") SELECT "id", "job_id", "kind", "report_at", "checks", "active_ms", "job_state", "available_at", "expires_at", "sent_at", "lease_until", "attempts" FROM `copper_job_mail`;--> statement-breakpoint
DROP TABLE `copper_job_mail`;--> statement-breakpoint
ALTER TABLE `__new_copper_job_mail` RENAME TO `copper_job_mail`;--> statement-breakpoint
CREATE INDEX `copper_job_mail_due` ON `copper_job_mail` (`sent_at`,`available_at`);--> statement-breakpoint
ALTER TABLE `copper_mail_preferences` ADD `daily` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `copper_mail_preferences` ADD `daily_since` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `copper_mail_preferences` ADD `progress_time` text;--> statement-breakpoint
ALTER TABLE `copper_mail_preferences` ADD `progress_zone` text;
--> statement-breakpoint
-- An earlier claimed message may already have reached the provider. Its payload
-- was not fingerprinted, so it cannot be safely retried across this upgrade.
INSERT OR IGNORE INTO notice_dispatch_attempts(notice_id,user_id,attempted_at,body_hash)
SELECT m.id,f.user_id,0,'legacy-unconfirmed' FROM demo_mail m JOIN demo_forecasts f ON f.id=m.forecast_id
WHERE m.sent_at IS NULL AND m.attempts>0
UNION ALL
SELECT m.id,f.user_id,0,'legacy-unconfirmed' FROM demo_research_mail m JOIN demo_forecasts f ON f.id=m.forecast_id
WHERE m.sent_at IS NULL AND m.attempts>0
UNION ALL
SELECT m.id,j.user_id,0,'legacy-unconfirmed' FROM copper_job_mail m JOIN demo_research_jobs j ON j.id=m.job_id
WHERE m.sent_at IS NULL AND m.attempts>0;
