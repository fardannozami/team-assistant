ALTER TABLE "naya_video_settings" ADD COLUMN "instagram_access_token" text;--> statement-breakpoint
ALTER TABLE "naya_video_settings" ADD COLUMN "instagram_access_token_hint" text;--> statement-breakpoint
ALTER TABLE "naya_video_settings" ADD COLUMN "instagram_user_id" text;--> statement-breakpoint
ALTER TABLE "naya_video_settings" ADD COLUMN "instagram_username" text;--> statement-breakpoint
ALTER TABLE "naya_video_settings" ADD COLUMN "instagram_token_refreshed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "naya_video_settings" ADD COLUMN "instagram_auto_post" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "naya_video_settings" ADD COLUMN "facebook_page_token" text;--> statement-breakpoint
ALTER TABLE "naya_video_settings" ADD COLUMN "facebook_page_token_hint" text;--> statement-breakpoint
ALTER TABLE "naya_video_settings" ADD COLUMN "facebook_page_id" text;--> statement-breakpoint
ALTER TABLE "naya_video_settings" ADD COLUMN "facebook_page_name" text;--> statement-breakpoint
ALTER TABLE "naya_video_settings" ADD COLUMN "facebook_auto_post" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "naya_videos" ADD COLUMN "instagram_status" text;--> statement-breakpoint
ALTER TABLE "naya_videos" ADD COLUMN "instagram_media_id" text;--> statement-breakpoint
ALTER TABLE "naya_videos" ADD COLUMN "instagram_permalink" text;--> statement-breakpoint
ALTER TABLE "naya_videos" ADD COLUMN "instagram_error" text;--> statement-breakpoint
ALTER TABLE "naya_videos" ADD COLUMN "instagram_started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "naya_videos" ADD COLUMN "instagram_posted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "naya_videos" ADD COLUMN "facebook_status" text;--> statement-breakpoint
ALTER TABLE "naya_videos" ADD COLUMN "facebook_media_id" text;--> statement-breakpoint
ALTER TABLE "naya_videos" ADD COLUMN "facebook_permalink" text;--> statement-breakpoint
ALTER TABLE "naya_videos" ADD COLUMN "facebook_error" text;--> statement-breakpoint
ALTER TABLE "naya_videos" ADD COLUMN "facebook_started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "naya_videos" ADD COLUMN "facebook_posted_at" timestamp with time zone;