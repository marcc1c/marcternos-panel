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

async function userTableExists(sql: SqlClient): Promise<boolean> {
  const rows = await sql<{ exists: boolean }[]>`
    select exists (
      select 1
      from information_schema.tables
      where table_schema = 'public' and table_name = 'user'
    ) as exists
  `
  return Boolean(rows[0]?.exists)
}

/**
 * Apply pending Drizzle SQL migrations on boot.
 * If migrate fails because the DB was created with `db:push` (no journal) but
 * auth tables already exist, continue so login/seed still work.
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
    if (await userTableExists(sql)) {
      log.warn(
        { err: error, migrationsFolder },
        "Migrate skipped — schema already present (likely prior db:push)"
      )
      return
    }

    log.error(
      { err: error, migrationsFolder },
      "Database migrate failed — run: pnpm --filter @marcternos/api db:push"
    )
    throw error
  }
}
