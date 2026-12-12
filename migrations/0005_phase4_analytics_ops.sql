-- INKFRAME Phase 4 (analytics counters, cron run log, server error log, job state). ADDITIVE ONLY: new tables + indexes; no DROP / ALTER / UPDATE / table rebuilds.
CREATE TABLE `analytics_dims` (
	`day` text NOT NULL,
	`kind` text NOT NULL,
	`key` text NOT NULL,
	`views` integer DEFAULT 0 NOT NULL,
	`uniques` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`day`, `kind`, `key`)
);
--> statement-breakpoint
CREATE TABLE `analytics_paths` (
	`day` text NOT NULL,
	`path` text NOT NULL,
	`views` integer DEFAULT 0 NOT NULL,
	`uniques` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`day`, `path`)
);
--> statement-breakpoint
CREATE INDEX `analytics_paths_path_idx` ON `analytics_paths` (`path`,`day`);--> statement-breakpoint
CREATE TABLE `analytics_seen` (
	`day` text NOT NULL,
	`k` text NOT NULL,
	`n` text NOT NULL,
	PRIMARY KEY(`day`, `k`)
);
--> statement-breakpoint
CREATE TABLE `cron_runs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`at` integer NOT NULL,
	`ms` integer NOT NULL,
	`ok` integer DEFAULT true NOT NULL,
	`jobs` text DEFAULT '{}' NOT NULL
);
--> statement-breakpoint
CREATE INDEX `cron_runs_at_idx` ON `cron_runs` (`at`);--> statement-breakpoint
CREATE TABLE `error_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`at` integer NOT NULL,
	`source` text NOT NULL,
	`message` text NOT NULL,
	`detail` text,
	`path` text
);
--> statement-breakpoint
CREATE INDEX `error_log_at_idx` ON `error_log` (`at`);--> statement-breakpoint
CREATE TABLE `job_state` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_at` integer NOT NULL
);
