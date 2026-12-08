CREATE TYPE "public"."backup_kind" AS ENUM('manual', 'scheduled', 'pre_restore');--> statement-breakpoint
ALTER TABLE "instances" ADD COLUMN "jvmArgs" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "instances" ADD COLUMN "backupAutoEnabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "instances" ADD COLUMN "backupIntervalHours" integer DEFAULT 24 NOT NULL;--> statement-breakpoint
ALTER TABLE "instances" ADD COLUMN "backupRetainNormal" integer DEFAULT 10 NOT NULL;--> statement-breakpoint
ALTER TABLE "instances" ADD COLUMN "backupRetainPreRestore" integer DEFAULT 5 NOT NULL;--> statement-breakpoint
ALTER TABLE "instances" ADD COLUMN "backupLastAutoAt" timestamp with time zone;--> statement-breakpoint
CREATE TABLE "version_catalog_cache" (
	"software" text PRIMARY KEY NOT NULL,
	"versionsJson" text NOT NULL,
	"source" text DEFAULT 'remote' NOT NULL,
	"fetchedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "backups" (
	"id" text PRIMARY KEY NOT NULL,
	"instanceId" text NOT NULL,
	"fileName" text NOT NULL,
	"sizeBytes" integer DEFAULT 0 NOT NULL,
	"kind" "backup_kind" DEFAULT 'manual' NOT NULL,
	"title" text,
	"description" text,
	"createdByUserId" text,
	"createdByEmail" text,
	"note" text,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" text PRIMARY KEY NOT NULL,
	"userId" text,
	"userEmail" text,
	"action" text NOT NULL,
	"instanceId" text,
	"meta" text,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "panel_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" text NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "backups" ADD CONSTRAINT "backups_instanceId_instances_id_fk" FOREIGN KEY ("instanceId") REFERENCES "public"."instances"("id") ON DELETE cascade ON UPDATE no action;
