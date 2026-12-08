import type { SqlClient } from "./index.js"

interface WaitForDbLog {
  info: (obj: unknown, msg?: string) => void
  warn: (obj: unknown, msg?: string) => void
}

const DEFAULT_ATTEMPTS = 30
const DEFAULT_DELAY_MS = 2000

/**
 * Retry a simple `select 1` until Postgres accepts connections.
 * Helps when compose marks postgres healthy just as the API starts on slow NAS disks.
 */
export async function waitForDb(
  sql: SqlClient,
  log: WaitForDbLog,
  attempts = DEFAULT_ATTEMPTS,
  delayMs = DEFAULT_DELAY_MS
): Promise<void> {
  let lastError: unknown

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      await sql`select 1`
      if (attempt > 1) {
        log.info({ attempt }, "Database connection ready")
      }
      return
    } catch (error) {
      lastError = error
      log.warn(
        { attempt, attempts, err: error },
        "Waiting for database connection"
      )
      if (attempt < attempts) {
        await new Promise((resolve) => setTimeout(resolve, delayMs))
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Database did not become ready in time")
}
