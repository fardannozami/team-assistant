ALTER TABLE "naya_videos" ADD COLUMN "kind" text DEFAULT 'reel' NOT NULL;--> statement-breakpoint
ALTER TABLE "naya_videos" ADD COLUMN "body" text;--> statement-breakpoint
ALTER TABLE "naya_videos" ADD COLUMN "hashtags" text;