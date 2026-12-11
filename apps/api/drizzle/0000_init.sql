CREATE TABLE "item_images" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"item_id" uuid NOT NULL,
	"url" text NOT NULL,
	"position" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"category" text NOT NULL,
	"condition" text NOT NULL,
	"rarity" text,
	"authenticity_notes" text,
	"visibility" text DEFAULT 'PRIVATE' NOT NULL,
	"reserved_by_trade_id" uuid,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "items_visibility_chk" CHECK ("items"."visibility" IN ('PRIVATE','PUBLIC')),
	CONSTRAINT "items_condition_chk" CHECK ("items"."condition" IN ('NEW','LIKE_NEW','GOOD','FAIR','POOR')),
	CONSTRAINT "items_rarity_chk" CHECK ("items"."rarity" IS NULL OR "items"."rarity" IN ('COMMON','UNCOMMON','RARE','EPIC','LEGENDARY')),
	CONSTRAINT "items_deleted_unlocked_chk" CHECK ("items"."deleted_at" IS NULL OR "items"."reserved_by_trade_id" IS NULL)
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"trade_id" uuid NOT NULL,
	"trade_event_id" uuid,
	"trade_message_id" uuid,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notifications_one_target_chk" CHECK (("notifications"."trade_event_id" IS NULL) <> ("notifications"."trade_message_id" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trade_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trade_id" uuid NOT NULL,
	"actor_id" uuid,
	"event_type" text NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"seq" bigserial NOT NULL,
	"created_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trade_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trade_id" uuid NOT NULL,
	"sender_id" uuid NOT NULL,
	"body" text NOT NULL,
	"seq" bigserial NOT NULL,
	"created_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	"edited_at" timestamp with time zone,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "trade_offer_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trade_id" uuid NOT NULL,
	"side" text NOT NULL,
	"kind" text NOT NULL,
	"item_id" uuid,
	"money_amount_minor" bigint,
	"currency" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "entries_side_chk" CHECK ("trade_offer_entries"."side" IN ('PROPOSER','RECIPIENT')),
	CONSTRAINT "entries_kind_chk" CHECK (("trade_offer_entries"."kind" = 'ITEM' AND "trade_offer_entries"."item_id" IS NOT NULL AND "trade_offer_entries"."money_amount_minor" IS NULL AND "trade_offer_entries"."currency" IS NULL)
       OR ("trade_offer_entries"."kind" = 'MONEY' AND "trade_offer_entries"."item_id" IS NULL AND "trade_offer_entries"."money_amount_minor" > 0 AND "trade_offer_entries"."currency" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "trades" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"proposer_id" uuid NOT NULL,
	"recipient_id" uuid NOT NULL,
	"status" text DEFAULT 'NEGOTIATING' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_by_proposer_at" timestamp with time zone,
	"accepted_by_recipient_at" timestamp with time zone,
	"last_asked_more_at" timestamp with time zone,
	"last_asked_more_by" uuid,
	"received_by_proposer_at" timestamp with time zone,
	"received_by_recipient_at" timestamp with time zone,
	"is_public" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trades_status_chk" CHECK ("trades"."status" IN ('NEGOTIATING','LOCKED','COMPLETED','DECLINED','EXPIRED','CANCELLED')),
	CONSTRAINT "trades_distinct_parties_chk" CHECK ("trades"."proposer_id" <> "trades"."recipient_id"),
	CONSTRAINT "trades_accept_state_chk" CHECK (("trades"."status" <> 'LOCKED' OR ("trades"."accepted_by_proposer_at" IS NULL) <> ("trades"."accepted_by_recipient_at" IS NULL))
      AND ("trades"."status" <> 'COMPLETED' OR ("trades"."accepted_by_proposer_at" IS NOT NULL AND "trades"."accepted_by_recipient_at" IS NOT NULL)))
);
--> statement-breakpoint
CREATE TABLE "user_contacts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"label" text,
	"value" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_contacts_kind_chk" CHECK ("user_contacts"."kind" IN ('EMAIL','PHONE','HANDLE','OTHER'))
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"display_name" text NOT NULL,
	"bio" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "item_images" ADD CONSTRAINT "item_images_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_reserved_by_trade_id_trades_id_fk" FOREIGN KEY ("reserved_by_trade_id") REFERENCES "public"."trades"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_trade_id_trades_id_fk" FOREIGN KEY ("trade_id") REFERENCES "public"."trades"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_trade_event_id_trade_events_id_fk" FOREIGN KEY ("trade_event_id") REFERENCES "public"."trade_events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_trade_message_id_trade_messages_id_fk" FOREIGN KEY ("trade_message_id") REFERENCES "public"."trade_messages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trade_events" ADD CONSTRAINT "trade_events_trade_id_trades_id_fk" FOREIGN KEY ("trade_id") REFERENCES "public"."trades"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trade_events" ADD CONSTRAINT "trade_events_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trade_messages" ADD CONSTRAINT "trade_messages_trade_id_trades_id_fk" FOREIGN KEY ("trade_id") REFERENCES "public"."trades"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trade_messages" ADD CONSTRAINT "trade_messages_sender_id_users_id_fk" FOREIGN KEY ("sender_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trade_offer_entries" ADD CONSTRAINT "trade_offer_entries_trade_id_trades_id_fk" FOREIGN KEY ("trade_id") REFERENCES "public"."trades"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trade_offer_entries" ADD CONSTRAINT "trade_offer_entries_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trades" ADD CONSTRAINT "trades_proposer_id_users_id_fk" FOREIGN KEY ("proposer_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trades" ADD CONSTRAINT "trades_recipient_id_users_id_fk" FOREIGN KEY ("recipient_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trades" ADD CONSTRAINT "trades_last_asked_more_by_users_id_fk" FOREIGN KEY ("last_asked_more_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_contacts" ADD CONSTRAINT "user_contacts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "item_images_position_uq" ON "item_images" USING btree ("item_id","position");--> statement-breakpoint
CREATE INDEX "items_owner_idx" ON "items" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "items_reserved_idx" ON "items" USING btree ("reserved_by_trade_id");--> statement-breakpoint
CREATE INDEX "items_browse_idx" ON "items" USING btree ("category","created_at") WHERE "items"."visibility" = 'PUBLIC' AND "items"."deleted_at" IS NULL AND "items"."reserved_by_trade_id" IS NULL;--> statement-breakpoint
CREATE INDEX "notifications_user_idx" ON "notifications" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "sessions_user_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "trade_events_trade_idx" ON "trade_events" USING btree ("trade_id","created_at");--> statement-breakpoint
CREATE INDEX "trade_messages_trade_idx" ON "trade_messages" USING btree ("trade_id","created_at");--> statement-breakpoint
CREATE INDEX "trade_messages_sender_idx" ON "trade_messages" USING btree ("sender_id","created_at");--> statement-breakpoint
CREATE INDEX "entries_trade_idx" ON "trade_offer_entries" USING btree ("trade_id");--> statement-breakpoint
CREATE INDEX "entries_item_idx" ON "trade_offer_entries" USING btree ("item_id");--> statement-breakpoint
CREATE UNIQUE INDEX "entries_item_once_per_trade_uq" ON "trade_offer_entries" USING btree ("trade_id","item_id");--> statement-breakpoint
CREATE UNIQUE INDEX "entries_one_money_per_trade_uq" ON "trade_offer_entries" USING btree ("trade_id") WHERE "trade_offer_entries"."kind" = 'MONEY';--> statement-breakpoint
CREATE INDEX "trades_proposer_idx" ON "trades" USING btree ("proposer_id","updated_at");--> statement-breakpoint
CREATE INDEX "trades_recipient_idx" ON "trades" USING btree ("recipient_id","updated_at");--> statement-breakpoint
CREATE INDEX "trades_active_expiry_idx" ON "trades" USING btree ("expires_at") WHERE "trades"."status" IN ('NEGOTIATING','LOCKED');--> statement-breakpoint
CREATE INDEX "user_contacts_user_idx" ON "user_contacts" USING btree ("user_id");