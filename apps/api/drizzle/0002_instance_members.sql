DO $$ BEGIN
  CREATE TYPE "public"."instance_role" AS ENUM('admin', 'operator', 'viewer');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "instance_members" (
	"id" text PRIMARY KEY NOT NULL,
	"userId" text NOT NULL,
	"instanceId" text NOT NULL,
	"role" "instance_role" NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "instance_members_user_instance" ON "instance_members" USING btree ("userId","instanceId");--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "instance_members" ADD CONSTRAINT "instance_members_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "instance_members" ADD CONSTRAINT "instance_members_instanceId_instances_id_fk" FOREIGN KEY ("instanceId") REFERENCES "public"."instances"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
