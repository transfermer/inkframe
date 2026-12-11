-- INKFRAME Phase 3a (audit log, recycle bin, search docs, friend links, works, photo albums). ADDITIVE ONLY: new tables + ADD COLUMN deleted_at on posts/pages; no DROP / table rebuilds.
CREATE TABLE `album_photos` (
	`album_id` integer NOT NULL,
	`media_id` integer NOT NULL,
	`sort` integer DEFAULT 0 NOT NULL,
	`caption` text,
	PRIMARY KEY(`album_id`, `media_id`),
	FOREIGN KEY (`album_id`) REFERENCES `albums`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`media_id`) REFERENCES `media`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `album_photos_media_idx` ON `album_photos` (`media_id`);--> statement-breakpoint
CREATE TABLE `albums` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text NOT NULL,
	`slug` text NOT NULL,
	`description` text,
	`cover_media_id` integer,
	`visibility` text DEFAULT 'public' NOT NULL,
	`sort` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `albums_slug_uq` ON `albums` (`slug`);--> statement-breakpoint
CREATE TABLE `audit_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`at` integer NOT NULL,
	`actor_id` text,
	`actor_name` text,
	`action` text NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text,
	`entity_label` text,
	`summary` text,
	`diff` text,
	`ip_hash` text
);
--> statement-breakpoint
CREATE INDEX `audit_at_idx` ON `audit_log` (`at`);--> statement-breakpoint
CREATE INDEX `audit_entity_idx` ON `audit_log` (`entity_type`,`entity_id`);--> statement-breakpoint
CREATE INDEX `audit_actor_idx` ON `audit_log` (`actor_id`,`at`);--> statement-breakpoint
CREATE TABLE `friend_links` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`url` text NOT NULL,
	`avatar` text,
	`description` text,
	`group_name` text DEFAULT '' NOT NULL,
	`sort` integer DEFAULT 0 NOT NULL,
	`hidden` integer DEFAULT false NOT NULL,
	`status` text DEFAULT 'unknown' NOT NULL,
	`fail_count` integer DEFAULT 0 NOT NULL,
	`latency_ms` integer,
	`last_code` integer,
	`last_error` text,
	`last_checked_at` integer,
	`last_ok_at` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `friend_links_check_idx` ON `friend_links` (`last_checked_at`);--> statement-breakpoint
CREATE INDEX `friend_links_group_idx` ON `friend_links` (`group_name`,`sort`);--> statement-breakpoint
CREATE TABLE `search_docs` (
	`key` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`ref_id` integer NOT NULL,
	`title` text NOT NULL,
	`url` text NOT NULL,
	`tags` text DEFAULT '' NOT NULL,
	`headings` text DEFAULT '' NOT NULL,
	`body` text DEFAULT '' NOT NULL,
	`date` integer,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `search_docs_kind_idx` ON `search_docs` (`kind`,`ref_id`);--> statement-breakpoint
CREATE TABLE `trash` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`label` text NOT NULL,
	`data` text NOT NULL,
	`deleted_by` text,
	`deleted_by_name` text,
	`deleted_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `trash_at_idx` ON `trash` (`deleted_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `trash_entity_uq` ON `trash` (`entity_type`,`entity_id`);--> statement-breakpoint
CREATE TABLE `works` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text NOT NULL,
	`slug` text NOT NULL,
	`summary` text,
	`description` text,
	`cover` text,
	`tags` text DEFAULT '[]' NOT NULL,
	`links` text DEFAULT '[]' NOT NULL,
	`repo` text,
	`repo_data` text,
	`repo_etag` text,
	`repo_synced_at` integer,
	`repo_error` text,
	`status` text DEFAULT 'draft' NOT NULL,
	`featured` integer DEFAULT false NOT NULL,
	`sort` integer DEFAULT 0 NOT NULL,
	`year` integer,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `works_slug_uq` ON `works` (`slug`);--> statement-breakpoint
CREATE INDEX `works_sync_idx` ON `works` (`repo_synced_at`);--> statement-breakpoint
ALTER TABLE `pages` ADD `deleted_at` integer;--> statement-breakpoint
ALTER TABLE `posts` ADD `deleted_at` integer;