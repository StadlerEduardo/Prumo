CREATE TABLE `budgets` (
	`id` text PRIMARY KEY NOT NULL,
	`category` text NOT NULL,
	`monthly_limit_cents` integer NOT NULL,
	`group` text DEFAULT 'needs' NOT NULL,
	CONSTRAINT "budgets_limit_positive" CHECK("budgets"."monthly_limit_cents" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `budgets_category_uq` ON `budgets` (`category`);--> statement-breakpoint
CREATE TABLE `transactions` (
	`id` text PRIMARY KEY NOT NULL,
	`description` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`type` text NOT NULL,
	`category` text NOT NULL,
	`date` text NOT NULL,
	`purchase_date` text NOT NULL,
	`payment_method` text DEFAULT 'pix_debit' NOT NULL,
	`installments` integer DEFAULT 1 NOT NULL,
	`installment_number` integer DEFAULT 1 NOT NULL,
	`purchase_group_id` text,
	`is_recurring` integer DEFAULT false NOT NULL,
	`external_id` text,
	`source` text DEFAULT 'manual' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	CONSTRAINT "transactions_amount_positive" CHECK("transactions"."amount_cents" > 0),
	CONSTRAINT "transactions_installment_range" CHECK("transactions"."installment_number" >= 1 AND "transactions"."installment_number" <= "transactions"."installments")
);
--> statement-breakpoint
CREATE INDEX `transactions_date_idx` ON `transactions` (`date`);--> statement-breakpoint
CREATE INDEX `transactions_group_idx` ON `transactions` (`purchase_group_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `transactions_external_id_uq` ON `transactions` (`external_id`);--> statement-breakpoint
CREATE TABLE `user_settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`hourly_rate_cents` integer,
	`daily_alert_threshold_cents` integer DEFAULT 5000 NOT NULL,
	`card_closing_day` integer DEFAULT 3 NOT NULL,
	`card_due_day` integer DEFAULT 10 NOT NULL
);
