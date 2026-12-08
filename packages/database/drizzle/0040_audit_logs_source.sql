ALTER TABLE "audit_logs" ADD COLUMN "actor_employee_id" uuid;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD COLUMN "source" text;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_employee_id_employees_id_fk" FOREIGN KEY ("actor_employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
