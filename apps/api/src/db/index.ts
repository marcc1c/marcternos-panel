import { drizzle } from "drizzle-orm/postgres-js"
import postgres from "postgres"
import type { Env } from "../env.js"
import * as schema from "./schema.js"

export type SqlClient = ReturnType<typeof postgres>

export function createDb(env: Env) {
  const sql = postgres(env.DATABASE_URL, {
    max: 10,
    prepare: false
  })

  const db = drizzle(sql, { schema })
  return { db, sql }
}

export type Db = ReturnType<typeof createDb>["db"]

export { schema }
