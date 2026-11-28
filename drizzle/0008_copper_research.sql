CREATE TABLE `demo_research_jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`instrument` text NOT NULL,
	`delivery` text NOT NULL,
	`reference_at` integer NOT NULL,
	`matures_at` integer NOT NULL,
	`started_at` integer NOT NULL,
	`state` text DEFAULT 'researching' NOT NULL,
	`next_at` integer DEFAULT 0 NOT NULL,
	`lease_id` text,
	`lease_until` integer DEFAULT 0 NOT NULL,
	`active_ms` integer DEFAULT 0 NOT NULL,
	`checks` integer DEFAULT 0 NOT NULL,
	`retries` integer DEFAULT 0 NOT NULL,
	`inputs` text,
	`progress` text,
	`reason` text,
	FOREIGN KEY (`user_id`) REFERENCES `demo_accounts`(`user_id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "research_state" CHECK("demo_research_jobs"."state" IN ('researching','ready','released','ineligible')),
	CONSTRAINT "research_delivery" CHECK("demo_research_jobs"."delivery" IN ('email','wallet'))
);
--> statement-breakpoint
CREATE INDEX `demo_research_due` ON `demo_research_jobs` (`state`,`next_at`,`lease_until`);--> statement-breakpoint
CREATE INDEX `demo_research_owner` ON `demo_research_jobs` (`user_id`,`started_at`);--> statement-breakpoint
CREATE TABLE `demo_research_mail` (
	`id` text PRIMARY KEY NOT NULL,
	`forecast_id` text NOT NULL,
	`available_at` integer NOT NULL,
	`sent_at` integer,
	`lease_until` integer DEFAULT 0 NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`forecast_id`) REFERENCES `demo_forecasts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `demo_research_mail_forecast_id_unique` ON `demo_research_mail` (`forecast_id`);--> statement-breakpoint
CREATE INDEX `demo_research_mail_due` ON `demo_research_mail` (`sent_at`,`available_at`);