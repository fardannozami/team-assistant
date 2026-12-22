ALTER TABLE "naya_cards" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "naya_cards" ADD COLUMN "archived_by" uuid;--> statement-breakpoint
ALTER TABLE "naya_cards" ADD COLUMN "archived_from" text;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "naya_cards" ADD CONSTRAINT "naya_cards_archived_by_users_id_fk" FOREIGN KEY ("archived_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
