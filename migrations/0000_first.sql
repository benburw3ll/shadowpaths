-- The first migration: every table the app has, and the rows a fresh database starts with.
-- Generated from src/worker/db/schema/ by `pnpm db:generate` and read against docs/adr/0001 and
-- 0003 to 0006. The rows at the end were added by hand and equal src/worker/db/seeded.ts.
CREATE TABLE `ask_picks` (
	`ask_id` text NOT NULL,
	`place_id` text NOT NULL,
	`parking_spot_id` text,
	`role` text NOT NULL,
	`rank` integer NOT NULL,
	`drive_min` integer,
	`reason_json` text,
	`chosen_at` text,
	PRIMARY KEY(`ask_id`, `place_id`),
	FOREIGN KEY (`ask_id`) REFERENCES `asks`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`place_id`) REFERENCES `places`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`parking_spot_id`) REFERENCES `parking_spots`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "ask_picks_role_check" CHECK("ask_picks"."role" IN ('pick', 'wildcard', 'already-been', 'extra'))
);
--> statement-breakpoint
CREATE INDEX `ask_picks_place_idx` ON `ask_picks` (`place_id`);--> statement-breakpoint
CREATE TABLE `ask_presets` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`ask_json` text NOT NULL,
	`sort` integer NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `asks` (
	`id` text PRIMARY KEY NOT NULL,
	`start_point_id` text NOT NULL,
	`ask_json` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`start_point_id`) REFERENCES `start_points`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `asks_created_idx` ON `asks` (`created_at`);--> statement-breakpoint
CREATE TABLE `taste_corrections` (
	`key` text PRIMARY KEY NOT NULL,
	`verdict` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT "taste_corrections_verdict_check" CHECK("taste_corrections"."verdict" IN ('more', 'less', 'neutral'))
);
--> statement-breakpoint
CREATE TABLE `ai_ledger` (
	`id` text PRIMARY KEY NOT NULL,
	`dig_id` text NOT NULL,
	`month` text NOT NULL,
	`model` text NOT NULL,
	`mode` text NOT NULL,
	`state` text NOT NULL,
	`input_tokens` integer,
	`output_tokens` integer,
	`cache_read_tokens` integer,
	`cache_write_tokens` integer,
	`web_searches` integer,
	`cost_micro_usd` integer NOT NULL,
	`request_id` text,
	`called_at` text,
	`settled_at` text,
	FOREIGN KEY (`dig_id`) REFERENCES `digs`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "ai_ledger_mode_check" CHECK("ai_ledger"."mode" IN ('direct', 'batch')),
	CONSTRAINT "ai_ledger_state_check" CHECK("ai_ledger"."state" IN ('pending', 'settled')),
	CONSTRAINT "ai_ledger_month_check" CHECK("ai_ledger"."month" GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
	CONSTRAINT "ai_ledger_cost_check" CHECK("ai_ledger"."cost_micro_usd" >= 0)
);
--> statement-breakpoint
CREATE INDEX `ai_ledger_month_idx` ON `ai_ledger` (`month`);--> statement-breakpoint
CREATE INDEX `ai_ledger_dig_idx` ON `ai_ledger` (`dig_id`);--> statement-breakpoint
CREATE TABLE `dig_finds` (
	`id` text PRIMARY KEY NOT NULL,
	`dig_id` text NOT NULL,
	`name` text NOT NULL,
	`what_is_there` text,
	`lat` real,
	`lon` real,
	`claims_json` text,
	`pages_json` text NOT NULL,
	`outcome` text NOT NULL,
	`reason` text,
	`place_id` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`dig_id`) REFERENCES `digs`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`place_id`) REFERENCES `places`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "dig_finds_outcome_check" CHECK("dig_finds"."outcome" IN ('checked', 'candidate', 'known', 'dropped'))
);
--> statement-breakpoint
CREATE INDEX `dig_finds_dig_idx` ON `dig_finds` (`dig_id`);--> statement-breakpoint
CREATE TABLE `digs` (
	`id` text PRIMARY KEY NOT NULL,
	`ask_id` text,
	`ask_json` text NOT NULL,
	`region_json` text NOT NULL,
	`status` text NOT NULL,
	`fail_reason` text,
	`mode` text NOT NULL,
	`model` text NOT NULL,
	`searches` integer,
	`fetches` integer,
	`cost_micro_usd` integer,
	`created_at` text NOT NULL,
	`started_at` text,
	`finished_at` text,
	FOREIGN KEY (`ask_id`) REFERENCES `asks`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "digs_status_check" CHECK("digs"."status" IN ('queued', 'running', 'checking', 'done', 'failed', 'refused')),
	CONSTRAINT "digs_mode_check" CHECK("digs"."mode" IN ('direct', 'batch'))
);
--> statement-breakpoint
CREATE INDEX `digs_status_idx` ON `digs` (`status`);--> statement-breakpoint
CREATE INDEX `digs_created_idx` ON `digs` (`created_at`);--> statement-breakpoint
CREATE TABLE `drive_times` (
	`start_point_id` text NOT NULL,
	`parking_spot_id` text NOT NULL,
	`drive_min` integer NOT NULL,
	`drive_m` integer,
	`method` text NOT NULL,
	`computed_at` text NOT NULL,
	PRIMARY KEY(`start_point_id`, `parking_spot_id`),
	FOREIGN KEY (`start_point_id`) REFERENCES `start_points`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`parking_spot_id`) REFERENCES `parking_spots`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "drive_times_method_check" CHECK("drive_times"."method" IN ('routed', 'estimate')),
	CONSTRAINT "drive_times_drive_min_check" CHECK("drive_times"."drive_min" >= 0),
	CONSTRAINT "drive_times_estimate_check" CHECK("drive_times"."method" = 'routed' OR "drive_times"."drive_m" IS NULL)
);
--> statement-breakpoint
CREATE INDEX `drive_times_band_idx` ON `drive_times` (`start_point_id`,`drive_min`);--> statement-breakpoint
CREATE INDEX `drive_times_spot_idx` ON `drive_times` (`parking_spot_id`);--> statement-breakpoint
CREATE TABLE `checks` (
	`id` text PRIMARY KEY NOT NULL,
	`place_id` text NOT NULL,
	`parking_spot_id` text,
	`fact` text NOT NULL,
	`value` text NOT NULL,
	`source` text NOT NULL,
	`evidence_url` text,
	`evidence_note` text,
	`checked_at` text NOT NULL,
	FOREIGN KEY (`place_id`) REFERENCES `places`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`parking_spot_id`) REFERENCES `parking_spots`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "checks_fact_check" CHECK("checks"."fact" IN ('location', 'parking', 'reach', 'access', 'dogs', 'walk-m', 'isolated', 'state'))
);
--> statement-breakpoint
CREATE INDEX `checks_place_idx` ON `checks` (`place_id`,`fact`,`checked_at`);--> statement-breakpoint
CREATE INDEX `checks_parking_spot_idx` ON `checks` (`parking_spot_id`);--> statement-breakpoint
CREATE TABLE `parking_spots` (
	`id` text PRIMARY KEY NOT NULL,
	`place_id` text NOT NULL,
	`lat` real NOT NULL,
	`lon` real NOT NULL,
	`kind` text NOT NULL,
	`state` text DEFAULT 'ok' NOT NULL,
	`reach` text DEFAULT 'unknown' NOT NULL,
	`walk_to_place_m` integer,
	`entrance_lat` real,
	`entrance_lon` real,
	`entrance_note` text,
	`preferred` integer DEFAULT 0 NOT NULL,
	`note` text,
	`source` text NOT NULL,
	`source_ref` text,
	`checked_at` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`place_id`) REFERENCES `places`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "parking_spots_kind_check" CHECK("parking_spots"."kind" IN ('lot', 'street', 'pull-off')),
	CONSTRAINT "parking_spots_state_check" CHECK("parking_spots"."state" IN ('ok', 'flagged', 'gone')),
	CONSTRAINT "parking_spots_reach_check" CHECK("parking_spots"."reach" IN ('adjacent', 'routed', 'confirmed', 'unknown')),
	CONSTRAINT "parking_spots_preferred_check" CHECK("parking_spots"."preferred" IN (0, 1)),
	CONSTRAINT "parking_spots_walk_check" CHECK("parking_spots"."reach" <> 'unknown' OR "parking_spots"."walk_to_place_m" IS NULL),
	CONSTRAINT "parking_spots_entrance_pair_check" CHECK(("parking_spots"."entrance_lat" IS NULL) = ("parking_spots"."entrance_lon" IS NULL)),
	CONSTRAINT "parking_spots_lat_range_check" CHECK("parking_spots"."lat" >= -90 AND "parking_spots"."lat" <= 90),
	CONSTRAINT "parking_spots_lon_range_check" CHECK("parking_spots"."lon" >= -180 AND "parking_spots"."lon" <= 180)
);
--> statement-breakpoint
CREATE INDEX `parking_spots_place_idx` ON `parking_spots` (`place_id`,`state`,`reach`);--> statement-breakpoint
CREATE TABLE `place_sources` (
	`source` text NOT NULL,
	`source_ref` text NOT NULL,
	`place_id` text NOT NULL,
	`name` text,
	`url` text,
	`first_seen_at` text NOT NULL,
	`last_seen_at` text NOT NULL,
	PRIMARY KEY(`source`, `source_ref`),
	FOREIGN KEY (`place_id`) REFERENCES `places`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `place_sources_place_idx` ON `place_sources` (`place_id`);--> statement-breakpoint
CREATE TABLE `place_tags` (
	`place_id` text NOT NULL,
	`tag_slug` text NOT NULL,
	`source` text NOT NULL,
	`created_at` text NOT NULL,
	PRIMARY KEY(`place_id`, `tag_slug`),
	FOREIGN KEY (`place_id`) REFERENCES `places`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tag_slug`) REFERENCES `tags`(`slug`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `place_tags_tag_idx` ON `place_tags` (`tag_slug`,`place_id`);--> statement-breakpoint
CREATE TABLE `places` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`summary` text,
	`lat` real,
	`lon` real,
	`state` text NOT NULL,
	`retired_reason` text,
	`merged_into_id` text,
	`access` text DEFAULT 'unknown' NOT NULL,
	`access_source` text,
	`access_checked_at` text,
	`dogs` text DEFAULT 'unknown' NOT NULL,
	`dogs_source` text,
	`dogs_checked_at` text,
	`dogs_note` text,
	`land_kind` text,
	`walk_m` integer,
	`walk_m_source` text,
	`isolated_guess` text DEFAULT 'unknown' NOT NULL,
	`isolated_cards` text,
	`standout` integer DEFAULT 0 NOT NULL,
	`source` text NOT NULL,
	`source_ref` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`merged_into_id`) REFERENCES `places`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "places_state_check" CHECK("places"."state" IN ('unlocated', 'candidate', 'checked', 'retired')),
	CONSTRAINT "places_retired_reason_check" CHECK("places"."retired_reason" IS NULL OR "places"."retired_reason" IN ('never-again', 'private', 'gone', 'duplicate')),
	CONSTRAINT "places_access_check" CHECK("places"."access" IN ('walkable', 'view-only', 'unknown', 'private')),
	CONSTRAINT "places_dogs_check" CHECK("places"."dogs" IN ('allowed', 'banned', 'unknown')),
	CONSTRAINT "places_land_kind_check" CHECK("places"."land_kind" IS NULL OR "places"."land_kind" IN ('state-park', 'state-forest', 'state-wildlife-area', 'state-natural-area', 'state-trail', 'national-forest', 'army-corps', 'national-park', 'national-wildlife-refuge', 'county-park', 'city-park', 'regional-park', 'public-way', 'other')),
	CONSTRAINT "places_isolated_guess_check" CHECK("places"."isolated_guess" IN ('yes', 'no', 'unknown')),
	CONSTRAINT "places_isolated_cards_check" CHECK("places"."isolated_cards" IS NULL OR "places"."isolated_cards" IN ('yes', 'no')),
	CONSTRAINT "places_standout_check" CHECK("places"."standout" IN (0, 1)),
	CONSTRAINT "places_retired_pair_check" CHECK(("places"."state" = 'retired') = ("places"."retired_reason" IS NOT NULL)),
	CONSTRAINT "places_merged_pair_check" CHECK(("places"."retired_reason" IS 'duplicate') = ("places"."merged_into_id" IS NOT NULL)),
	CONSTRAINT "places_lat_lon_pair_check" CHECK(("places"."lat" IS NULL) = ("places"."lon" IS NULL)),
	CONSTRAINT "places_unlocated_check" CHECK("places"."state" <> 'unlocated' OR "places"."lat" IS NULL),
	CONSTRAINT "places_located_check" CHECK("places"."state" IN ('unlocated', 'retired') OR "places"."lat" IS NOT NULL),
	CONSTRAINT "places_lat_range_check" CHECK("places"."lat" IS NULL OR ("places"."lat" >= -90 AND "places"."lat" <= 90)),
	CONSTRAINT "places_lon_range_check" CHECK("places"."lon" IS NULL OR ("places"."lon" >= -180 AND "places"."lon" <= 180)),
	CONSTRAINT "places_walk_m_check" CHECK("places"."walk_m" IS NULL OR "places"."walk_m" >= 200)
);
--> statement-breakpoint
CREATE INDEX `places_state_idx` ON `places` (`state`);--> statement-breakpoint
CREATE INDEX `places_source_idx` ON `places` (`source`,`source_ref`);--> statement-breakpoint
CREATE INDEX `places_lat_lon_idx` ON `places` (`lat`,`lon`);--> statement-breakpoint
CREATE TABLE `tags` (
	`slug` text PRIMARY KEY NOT NULL,
	`label` text NOT NULL,
	`sort` integer NOT NULL,
	`active` integer DEFAULT 1 NOT NULL,
	`added_by` text NOT NULL,
	`created_at` text NOT NULL,
	CONSTRAINT "tags_active_check" CHECK("tags"."active" IN (0, 1)),
	CONSTRAINT "tags_added_by_check" CHECK("tags"."added_by" IN ('list', 'owner'))
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `source_kinds` (
	`source` text NOT NULL,
	`kind` text NOT NULL,
	`tag_slug` text NOT NULL,
	PRIMARY KEY(`source`, `kind`),
	FOREIGN KEY (`tag_slug`) REFERENCES `tags`(`slug`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `source_pulls` (
	`id` text PRIMARY KEY NOT NULL,
	`source` text NOT NULL,
	`state_key` text NOT NULL,
	`status` text NOT NULL,
	`resume_at` text,
	`rows_written` integer NOT NULL,
	`started_at` text NOT NULL,
	`finished_at` text,
	CONSTRAINT "source_pulls_status_check" CHECK("source_pulls"."status" IN ('running', 'paused', 'done'))
);
--> statement-breakpoint
CREATE INDEX `source_pulls_source_idx` ON `source_pulls` (`source`,`state_key`,`started_at`);--> statement-breakpoint
CREATE TABLE `cards` (
	`walk_id` text PRIMARY KEY NOT NULL,
	`rating` text NOT NULL,
	`parking` text,
	`people` text,
	`access_problem` integer,
	`would_come_back` integer,
	`note` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`walk_id`) REFERENCES `walks`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "cards_rating_check" CHECK("cards"."rating" IN ('loved', 'fine', 'never-again')),
	CONSTRAINT "cards_parking_check" CHECK("cards"."parking" IS NULL OR "cards"."parking" IN ('as-described', 'bad')),
	CONSTRAINT "cards_people_check" CHECK("cards"."people" IS NULL OR "cards"."people" IN ('empty', 'a-few', 'crowded')),
	CONSTRAINT "cards_access_problem_check" CHECK("cards"."access_problem" IS NULL OR "cards"."access_problem" IN (0, 1)),
	CONSTRAINT "cards_would_come_back_check" CHECK("cards"."would_come_back" IS NULL OR "cards"."would_come_back" IN (0, 1))
);
--> statement-breakpoint
CREATE TABLE `start_points` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`label` text NOT NULL,
	`address_text` text,
	`lat` real NOT NULL,
	`lon` real NOT NULL,
	`active` integer DEFAULT 1 NOT NULL,
	`created_at` text NOT NULL,
	CONSTRAINT "start_points_kind_check" CHECK("start_points"."kind" IN ('home', 'address')),
	CONSTRAINT "start_points_active_check" CHECK("start_points"."active" IN (0, 1)),
	CONSTRAINT "start_points_lat_range_check" CHECK("start_points"."lat" >= -90 AND "start_points"."lat" <= 90),
	CONSTRAINT "start_points_lon_range_check" CHECK("start_points"."lon" >= -180 AND "start_points"."lon" <= 180)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `start_points_one_home_idx` ON `start_points` (`kind`) WHERE "start_points"."kind" = 'home' AND "start_points"."active" = 1;--> statement-breakpoint
CREATE TABLE `walks` (
	`id` text PRIMARY KEY NOT NULL,
	`place_id` text,
	`parking_spot_id` text,
	`walked_on` text,
	`origin` text NOT NULL,
	`memo` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`place_id`) REFERENCES `places`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`parking_spot_id`) REFERENCES `parking_spots`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "walks_origin_check" CHECK("walks"."origin" IN ('log', 'seed')),
	CONSTRAINT "walks_day_check" CHECK("walks"."origin" = 'seed' OR "walks"."walked_on" IS NOT NULL),
	CONSTRAINT "walks_place_check" CHECK("walks"."origin" = 'seed' OR "walks"."place_id" IS NOT NULL),
	CONSTRAINT "walks_memo_check" CHECK("walks"."place_id" IS NOT NULL OR "walks"."memo" IS NOT NULL),
	CONSTRAINT "walks_walked_on_check" CHECK("walks"."walked_on" IS NULL OR "walks"."walked_on" GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]')
);
--> statement-breakpoint
CREATE INDEX `walks_place_idx` ON `walks` (`place_id`);--> statement-breakpoint
CREATE INDEX `walks_walked_on_idx` ON `walks` (`walked_on`);--> statement-breakpoint
-- The kinds of place the owner filters on. Isolated is not one of them: it is its own pair of columns.
INSERT INTO `tags` (`slug`, `label`, `sort`, `active`, `added_by`, `created_at`) VALUES
	('abandoned', 'Abandoned', 1, 1, 'list', '2026-12-31T00:00:00.000Z'),
	('ruins', 'Ruins', 2, 1, 'list', '2026-12-31T00:00:00.000Z'),
	('quirky', 'Quirky', 3, 1, 'list', '2026-12-31T00:00:00.000Z'),
	('industrial', 'Industrial', 4, 1, 'list', '2026-12-31T00:00:00.000Z'),
	('urban', 'Urban', 5, 1, 'list', '2026-12-31T00:00:00.000Z'),
	('nature', 'Nature', 6, 1, 'list', '2026-12-31T00:00:00.000Z'),
	('state-park', 'State park', 7, 1, 'list', '2026-12-31T00:00:00.000Z'),
	('other-park', 'Other park', 8, 1, 'list', '2026-12-31T00:00:00.000Z'),
	('rail-bed', 'Rail bed', 9, 1, 'list', '2026-12-31T00:00:00.000Z'),
	('ghost-town', 'Ghost town', 10, 1, 'list', '2026-12-31T00:00:00.000Z'),
	('cemetery', 'Cemetery', 11, 1, 'list', '2026-12-31T00:00:00.000Z'),
	('water', 'Water', 12, 1, 'list', '2026-12-31T00:00:00.000Z');--> statement-breakpoint
-- The owner's cap on model spend, in dollars a month. It has no default in code (docs/adr/0006).
INSERT INTO `settings` (`key`, `value`, `updated_at`) VALUES ('ai.monthly_cap_usd', '20', '2026-12-31T00:00:00.000Z');
