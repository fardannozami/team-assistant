ALTER TABLE "naya_cards" ADD COLUMN "creator_notice" text;--> statement-breakpoint
-- Cards from before these notices: their instructors are not told about old work.
UPDATE "naya_cards" SET "creator_notice" = 'off';
