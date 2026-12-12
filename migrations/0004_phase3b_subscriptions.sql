-- INKFRAME Phase 3b (email subscriptions: subscribers, mail_campaigns, mail_daily). ADDITIVE ONLY: new tables + indexes; no DROP / ALTER / table rebuilds. Page-builder pages reuse pages.type = "blocks" (text column, no schema change).
CREATE TABLE `mail_campaigns` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`post_id` integer NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`cursor` integer DEFAULT 0 NOT NULL,
	`sent` integer DEFAULT 0 NOT NULL,
	`failed` integer DEFAULT 0 NOT NULL,
	`last_error` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`finished_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `mail_campaigns_post_uq` ON `mail_campaigns` (`post_id`);--> statement-breakpoint
CREATE INDEX `mail_campaigns_status_idx` ON `mail_campaigns` (`status`,`id`);--> statement-breakpoint
CREATE TABLE `mail_daily` (
	`day` text PRIMARY KEY NOT NULL,
	`count` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `subscribers` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`email` text NOT NULL,
	`email_hash` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`token` text NOT NULL,
	`scope` text DEFAULT '{"all":true,"categories":[],"tags":[]}' NOT NULL,
	`ip_hash` text,
	`confirm_sent_at` integer,
	`confirmed_at` integer,
	`unsubscribed_at` integer,
	`last_sent_at` integer,
	`sent_count` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `subscribers_email_uq` ON `subscribers` (`email_hash`);--> statement-breakpoint
CREATE UNIQUE INDEX `subscribers_token_uq` ON `subscribers` (`token`);--> statement-breakpoint
CREATE INDEX `subscribers_status_idx` ON `subscribers` (`status`,`id`);