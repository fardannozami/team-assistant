CREATE TABLE "naya_radar_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source" text NOT NULL,
	"external_id" text NOT NULL,
	"category" text NOT NULL,
	"title" text NOT NULL,
	"company" text NOT NULL,
	"location" text,
	"salary" text,
	"job_type" text,
	"tags" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"url" text NOT NULL,
	"summary" text,
	"dedupe_key" text NOT NULL,
	"posted_at" timestamp with time zone,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "naya_radar_marks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"job_id" uuid NOT NULL,
	"saved" boolean DEFAULT false NOT NULL,
	"applied" boolean DEFAULT false NOT NULL,
	"note" text,
	"marked_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "naya_radar_sources" (
	"source" text PRIMARY KEY NOT NULL,
	"last_attempt_at" timestamp with time zone,
	"last_success_at" timestamp with time zone,
	"last_error" text,
	"last_count" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "naya_radar_marks" ADD CONSTRAINT "naya_radar_marks_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "naya_radar_marks" ADD CONSTRAINT "naya_radar_marks_job_id_naya_radar_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."naya_radar_jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "naya_radar_marks" ADD CONSTRAINT "naya_radar_marks_marked_by_users_id_fk" FOREIGN KEY ("marked_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "naya_radar_jobs_source_external_idx" ON "naya_radar_jobs" USING btree ("source","external_id");--> statement-breakpoint
CREATE INDEX "naya_radar_jobs_active_category_posted_idx" ON "naya_radar_jobs" USING btree ("is_active","category","posted_at");--> statement-breakpoint
CREATE INDEX "naya_radar_jobs_dedupe_idx" ON "naya_radar_jobs" USING btree ("dedupe_key");--> statement-breakpoint
CREATE UNIQUE INDEX "naya_radar_marks_workspace_job_idx" ON "naya_radar_marks" USING btree ("workspace_id","job_id");--> statement-breakpoint
CREATE INDEX "naya_radar_marks_workspace_marks_idx" ON "naya_radar_marks" USING btree ("workspace_id","saved","applied");