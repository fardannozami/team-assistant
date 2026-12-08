-- The Manager role is gone. Anyone still holding it becomes an Employee (the safer side: no access
-- they did not have), Manager invites are dropped, and agents no longer list it for chat.
UPDATE "employees" SET "role_id" = (SELECT "id" FROM "roles" WHERE "name" = 'Employee')
  WHERE "role_id" = (SELECT "id" FROM "roles" WHERE "name" = 'Manager');--> statement-breakpoint
UPDATE "users" SET "role_id" = (SELECT "id" FROM "roles" WHERE "name" = 'Employee')
  WHERE "role_id" = (SELECT "id" FROM "roles" WHERE "name" = 'Manager');--> statement-breakpoint
DELETE FROM "workspace_invites" WHERE "role_id" = (SELECT "id" FROM "roles" WHERE "name" = 'Manager');--> statement-breakpoint
UPDATE "naya_agents" SET "chat_roles" = array_remove("chat_roles", 'Manager') WHERE 'Manager' = ANY("chat_roles");--> statement-breakpoint
DELETE FROM "roles" WHERE "name" = 'Manager';
