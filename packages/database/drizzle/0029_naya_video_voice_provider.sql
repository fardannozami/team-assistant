ALTER TABLE "naya_video_settings" ADD COLUMN "voice_provider" text DEFAULT 'edge' NOT NULL;--> statement-breakpoint
ALTER TABLE "naya_video_settings" ADD COLUMN "voice_gender" text DEFAULT 'female' NOT NULL;--> statement-breakpoint
ALTER TABLE "naya_video_settings" ADD COLUMN "google_api_key" text;--> statement-breakpoint
ALTER TABLE "naya_video_settings" ADD COLUMN "google_api_key_hint" text;--> statement-breakpoint
ALTER TABLE "naya_video_settings" ADD COLUMN "elevenlabs_api_key" text;--> statement-breakpoint
ALTER TABLE "naya_video_settings" ADD COLUMN "elevenlabs_api_key_hint" text;--> statement-breakpoint
-- Workspaces that already set a HeyGen key keep using it.
UPDATE "naya_video_settings" SET "voice_provider" = 'heygen' WHERE "heygen_api_key" IS NOT NULL;