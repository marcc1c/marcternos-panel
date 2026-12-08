import { desc } from "drizzle-orm"
import type { Db } from "../db/index.js"
import { auditLogs } from "../db/schema.js"
import { createId } from "../lib/ids.js"

export type AuditAction =
  | "auth.login_failed"
  | "instance.create"
  | "instance.start"
  | "instance.stop"
  | "instance.delete"
  | "backup.create"
  | "backup.restore"
  | "backup.delete"

export async function writeAudit(
  db: Db,
  input: {
    action: AuditAction | string
    userId?: string | null
    userEmail?: string | null
    instanceId?: string | null
    meta?: Record<string, unknown> | null
  }
): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      id: createId("aud"),
      userId: input.userId ?? null,
      userEmail: input.userEmail ?? null,
      action: input.action,
      instanceId: input.instanceId ?? null,
      meta: input.meta ? JSON.stringify(input.meta) : null,
      createdAt: new Date()
    })
  } catch {
    // Never fail the main request because of audit
  }
}

export async function listAudit(
  db: Db,
  limit = 100
): Promise<
  Array<{
    id: string
    userId: string | null
    userEmail: string | null
    action: string
    instanceId: string | null
    meta: Record<string, unknown> | null
    createdAt: string
  }>
> {
  const safeLimit = Math.min(Math.max(limit, 1), 500)
  const rows = await db
    .select()
    .from(auditLogs)
    .orderBy(desc(auditLogs.createdAt))
    .limit(safeLimit)

  return rows.map((row) => {
    let meta: Record<string, unknown> | null = null
    if (row.meta) {
      try {
        meta = JSON.parse(row.meta) as Record<string, unknown>
      } catch {
        meta = { raw: row.meta }
      }
    }

    return {
      id: row.id,
      userId: row.userId,
      userEmail: row.userEmail,
      action: row.action,
      instanceId: row.instanceId,
      meta,
      createdAt: row.createdAt.toISOString()
    }
  })
}
