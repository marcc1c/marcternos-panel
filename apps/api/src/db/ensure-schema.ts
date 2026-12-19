import { migrate } from "drizzle-orm/postgres-js/migrator"
import path from "node:path"
import { fileURLToPath } from "node:url"
import type { Db, SqlClient } from "./index.js"

const currentDir = path.dirname(fileURLToPath(import.meta.url))

/** Resolve migrations folder for both `src/` (tsx) and `dist/` (Docker). */
function resolveMigrationsFolder(): string {
  return path.resolve(currentDir, "../../drizzle")
}

interface EnsureSchemaLog {
  info: (obj: unknown, msg?: string) => void
  warn: (obj: unknown, msg?: string) => void
  error: (obj: unknown, msg?: string) => void
}

async function tableExists(sql: SqlClient, tableName: string): Promise<boolean> {
  const rows = await sql<{ exists: boolean }[]>`
    select exists (
      select 1
      from information_schema.tables
      where table_schema = 'public' and table_name = ${tableName}
    ) as exists
  `
  return Boolean(rows[0]?.exists)
}

async function columnExists(
  sql: SqlClient,
  tableName: string,
  columnName: string
): Promise<boolean> {
  const rows = await sql<{ exists: boolean }[]>`
    select exists (
      select 1
      from information_schema.columns
      where table_schema = 'public'
        and table_name = ${tableName}
        and column_name = ${columnName}
    ) as exists
  `
  return Boolean(rows[0]?.exists)
}

/**
 * Idempotent DDL for panel features that often never land on NAS when the DB
 * was first created with an older `db:push` (migrate then skips because `user`
 * already exists). Without this, `/backups` queries fail with "Failed query".
 */
async function ensureRequiredPanelObjects(
  sql: SqlClient,
  log: EnsureSchemaLog
): Promise<void> {
  await sql.unsafe(`
    DO $$ BEGIN
      CREATE TYPE "public"."backup_kind" AS ENUM('manual', 'scheduled', 'pre_restore');
    EXCEPTION
      WHEN duplicate_object THEN NULL;
    END $$
  `)

  const instanceColumns: Array<{ name: string; ddl: string }> = [
    {
      name: "jvmArgs",
      ddl: `ALTER TABLE "instances" ADD COLUMN IF NOT EXISTS "jvmArgs" text DEFAULT '' NOT NULL`
    },
    {
      name: "backupAutoEnabled",
      ddl: `ALTER TABLE "instances" ADD COLUMN IF NOT EXISTS "backupAutoEnabled" boolean DEFAULT false NOT NULL`
    },
    {
      name: "backupIntervalHours",
      ddl: `ALTER TABLE "instances" ADD COLUMN IF NOT EXISTS "backupIntervalHours" integer DEFAULT 24 NOT NULL`
    },
    {
      name: "backupRetainNormal",
      ddl: `ALTER TABLE "instances" ADD COLUMN IF NOT EXISTS "backupRetainNormal" integer DEFAULT 10 NOT NULL`
    },
    {
      name: "backupRetainPreRestore",
      ddl: `ALTER TABLE "instances" ADD COLUMN IF NOT EXISTS "backupRetainPreRestore" integer DEFAULT 5 NOT NULL`
    },
    {
      name: "backupLastAutoAt",
      ddl: `ALTER TABLE "instances" ADD COLUMN IF NOT EXISTS "backupLastAutoAt" timestamp with time zone`
    }
  ]

  if (await tableExists(sql, "instances")) {
    for (const column of instanceColumns) {
      if (await columnExists(sql, "instances", column.name)) {
        continue
      }
      await sql.unsafe(column.ddl)
      log.info({ column: column.name }, "Added missing instances column")
    }
  }

  await sql.unsafe(`
    CREATE TABLE IF NOT EXISTS "version_catalog_cache" (
      "software" text PRIMARY KEY NOT NULL,
      "versionsJson" text NOT NULL,
      "source" text DEFAULT 'remote' NOT NULL,
      "fetchedAt" timestamp with time zone DEFAULT now() NOT NULL
    )
  `)

  await sql.unsafe(`
    CREATE TABLE IF NOT EXISTS "backups" (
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
    )
  `)

  await sql.unsafe(`
    CREATE TABLE IF NOT EXISTS "audit_logs" (
      "id" text PRIMARY KEY NOT NULL,
      "userId" text,
      "userEmail" text,
      "action" text NOT NULL,
      "instanceId" text,
      "ip" text,
      "meta" text,
      "createdAt" timestamp with time zone DEFAULT now() NOT NULL
    )
  `)

  await sql.unsafe(`
    ALTER TABLE "audit_logs" ADD COLUMN IF NOT EXISTS "ip" text
  `)

  await sql.unsafe(`
    CREATE TABLE IF NOT EXISTS "panel_settings" (
      "key" text PRIMARY KEY NOT NULL,
      "value" text NOT NULL,
      "updatedAt" timestamp with time zone DEFAULT now() NOT NULL
    )
  `)

  await sql.unsafe(`
    DO $$ BEGIN
      CREATE TYPE "public"."instance_role" AS ENUM('admin', 'operator', 'viewer');
    EXCEPTION
      WHEN duplicate_object THEN NULL;
    END $$
  `)

  await sql.unsafe(`
    CREATE TABLE IF NOT EXISTS "instance_members" (
      "id" text PRIMARY KEY NOT NULL,
      "userId" text NOT NULL,
      "instanceId" text NOT NULL,
      "role" "instance_role" NOT NULL,
      "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
      "updatedAt" timestamp with time zone DEFAULT now() NOT NULL
    )
  `)

  await sql.unsafe(`
    CREATE UNIQUE INDEX IF NOT EXISTS "instance_members_user_instance"
      ON "instance_members" ("userId", "instanceId")
  `)

  await sql.unsafe(`
    DO $$ BEGIN
      ALTER TABLE "backups"
        ADD CONSTRAINT "backups_instanceId_instances_id_fk"
        FOREIGN KEY ("instanceId") REFERENCES "public"."instances"("id")
        ON DELETE cascade ON UPDATE no action;
    EXCEPTION
      WHEN duplicate_object THEN NULL;
      WHEN undefined_table THEN NULL;
    END $$
  `)

  await sql.unsafe(`
    DO $$ BEGIN
      ALTER TABLE "instance_members"
        ADD CONSTRAINT "instance_members_userId_user_id_fk"
        FOREIGN KEY ("userId") REFERENCES "public"."user"("id")
        ON DELETE cascade ON UPDATE no action;
    EXCEPTION
      WHEN duplicate_object THEN NULL;
      WHEN undefined_table THEN NULL;
    END $$
  `)

  await sql.unsafe(`
    DO $$ BEGIN
      ALTER TABLE "instance_members"
        ADD CONSTRAINT "instance_members_instanceId_instances_id_fk"
        FOREIGN KEY ("instanceId") REFERENCES "public"."instances"("id")
        ON DELETE cascade ON UPDATE no action;
    EXCEPTION
      WHEN duplicate_object THEN NULL;
      WHEN undefined_table THEN NULL;
    END $$
  `)

  const required = [
    "backups",
    "audit_logs",
    "panel_settings",
    "version_catalog_cache",
    "instance_members"
  ]
  const missing: string[] = []
  for (const table of required) {
    if (!(await tableExists(sql, table))) {
      missing.push(table)
    }
  }

  if (missing.length > 0) {
    log.error(
      { missing },
      "Required panel tables still missing — backups/audit may 500 until DDL succeeds"
    )
    return
  }

  log.info({ tables: required }, "Required panel tables present")
}

/**
 * Apply pending Drizzle SQL migrations on boot.
 * If migrate fails because the DB was created with `db:push` (no journal) but
 * auth tables already exist, continue and still ensure panel feature tables.
 */
export async function ensureSchema(
  db: Db,
  sql: SqlClient,
  log: EnsureSchemaLog
): Promise<void> {
  const migrationsFolder = resolveMigrationsFolder()
  log.info({ migrationsFolder }, "Ensuring database schema")

  try {
    await migrate(db, { migrationsFolder })
    log.info("Database migrations up to date")
  } catch (error) {
    if (await tableExists(sql, "user")) {
      log.warn(
        { err: error, migrationsFolder },
        "Migrate skipped — schema already present (likely prior db:push); applying additive panel DDL"
      )
    } else {
      log.error(
        { err: error, migrationsFolder },
        "Database migrate failed — run: pnpm --filter @marcternos/api db:push"
      )
      throw error
    }
  }

  await ensureRequiredPanelObjects(sql, log)
}
