ALTER TABLE "naya_videos" ADD COLUMN IF NOT EXISTS "kind" text DEFAULT 'reel' NOT NULL;--> statement-breakpoint
ALTER TABLE "naya_videos" ADD COLUMN IF NOT EXISTS "body" text;--> statement-breakpoint
ALTER TABLE "naya_videos" ADD COLUMN IF NOT EXISTS "hashtags" text;