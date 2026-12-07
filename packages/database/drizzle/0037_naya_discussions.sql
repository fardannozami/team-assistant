CREATE TABLE IF NOT EXISTS "naya_discussions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"employee_id" uuid NOT NULL,
	"user_id" uuid,
	"status" text DEFAULT 'open' NOT NULL,
	"closed_reason" text,
	"brand_id" uuid,
	"messages" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"brief" jsonb,
	"turns" integer DEFAULT 0 NOT NULL,
	"brief_turn" integer DEFAULT 0 NOT NULL,
	"claimed_at" timestamp with time zone,
	"claimed_turn" integer,
	"board" text,
	"task_id" text,
	"last_activity_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "naya_discussions" ADD CONSTRAINT "naya_discussions_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "naya_discussions" ADD CONSTRAINT "naya_discussions_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "naya_discussions" ADD CONSTRAINT "naya_discussions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "naya_discussions" ADD CONSTRAINT "naya_discussions_brand_id_naya_brands_id_fk" FOREIGN KEY ("brand_id") REFERENCES "public"."naya_brands"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "naya_discussions_person" ON "naya_discussions" USING btree ("workspace_id","employee_id","status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "naya_discussions_status" ON "naya_discussions" USING btree ("status");