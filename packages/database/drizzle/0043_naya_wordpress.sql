ALTER TABLE "naya_video_settings" ADD COLUMN "wordpress_url" text;--> statement-breakpoint
ALTER TABLE "naya_video_settings" ADD COLUMN "wordpress_username" text;--> statement-breakpoint
ALTER TABLE "naya_video_settings" ADD COLUMN "wordpress_app_password" text;--> statement-breakpoint
ALTER TABLE "naya_video_settings" ADD COLUMN "wordpress_app_password_hint" text;--> statement-breakpoint
ALTER TABLE "naya_video_settings" ADD COLUMN "wordpress_site_name" text;--> statement-breakpoint
ALTER TABLE "naya_video_settings" ADD COLUMN "wordpress_post_status" text DEFAULT 'draft' NOT NULL;--> statement-breakpoint
ALTER TABLE "naya_video_settings" ADD COLUMN "wordpress_auto_post" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "naya_videos" ADD COLUMN "wordpress_status" text;--> statement-breakpoint
ALTER TABLE "naya_videos" ADD COLUMN "wordpress_post_id" text;--> statement-breakpoint
ALTER TABLE "naya_videos" ADD COLUMN "wordpress_permalink" text;--> statement-breakpoint
ALTER TABLE "naya_videos" ADD COLUMN "wordpress_error" text;--> statement-breakpoint
ALTER TABLE "naya_videos" ADD COLUMN "wordpress_started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "naya_videos" ADD COLUMN "wordpress_posted_at" timestamp with time zone;