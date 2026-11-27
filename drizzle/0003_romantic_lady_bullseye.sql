CREATE TABLE `analysis_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`research_id` text NOT NULL,
	`receipt_hash` text NOT NULL,
	`previous_hash` text,
	`payload` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`research_id`) REFERENCES `research`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `run_once` ON `analysis_runs` (`research_id`,`receipt_hash`);--> statement-breakpoint
CREATE INDEX `runs_research_time` ON `analysis_runs` (`research_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `settlement_receipts` (
	`commitment_hash` text PRIMARY KEY NOT NULL,
	`wallet_address` text NOT NULL,
	`chain_id` integer NOT NULL,
	`token` text NOT NULL,
	`token_units` integer NOT NULL,
	`issued_at` integer NOT NULL,
	`matures_at` integer NOT NULL,
	`resolved_at` integer NOT NULL,
	`score_numerator` text NOT NULL,
	`score_denominator` text NOT NULL,
	`disposition` text NOT NULL,
	`receipt_hash` text NOT NULL,
	`transaction_hash` text,
	CONSTRAINT "receipt_metal" CHECK("settlement_receipts"."token" IN ('copper','silver','gold')),
	CONSTRAINT "receipt_positive" CHECK("settlement_receipts"."token_units">0 AND "settlement_receipts"."chain_id">0),
	CONSTRAINT "receipt_order" CHECK("settlement_receipts"."issued_at"<"settlement_receipts"."matures_at" AND "settlement_receipts"."matures_at"<="settlement_receipts"."resolved_at"),
	CONSTRAINT "receipt_disposition" CHECK("settlement_receipts"."disposition" IN ('refund','reserve'))
);
