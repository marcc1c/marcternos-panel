import type { FastifyRequest } from "fastify"
import { repairAuditMeta } from "@marcternos/shared"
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

export function requestIp(request: FastifyRequest): string | null {
  const forwarded = request.headers["x-forwarded-for"]
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded
  if (raw) {
    const first = raw.split(",")[0]?.trim()
    if (first) {
      return normalizeIp(first)
    }
  }

  const realIp = request.headers["x-real-ip"]
  if (typeof realIp === "string" && realIp.trim()) {
    return normalizeIp(realIp.trim())
  }

  return request.ip ? normalizeIp(request.ip) : null
}

function normalizeIp(value: string): string {
  return value.startsWith("::ffff:") ? value.slice(7) : value
}

export function actorAudit(
  request: FastifyRequest,
  session: { user: { id: string; email: string } }
) {
  return {
    userId: session.user.id,
    userEmail: session.user.email,
    ip: requestIp(request)
  }
}

export async function writeAudit(
  db: Db,
  input: {
    action: AuditAction | string
    userId?: string | null
    userEmail?: string | null
    instanceId?: string | null
    ip?: string | null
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
      ip: input.ip ?? null,
      meta: input.meta ? JSON.stringify(repairAuditMeta(input.meta)) : null,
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
    ip: string | null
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
        meta = repairAuditMeta(
          JSON.parse(row.meta) as Record<string, unknown>
        ) as Record<string, unknown>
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
      ip: row.ip,
      meta,
      createdAt: row.createdAt.toISOString()
    }
  })
}

const SECRET_KEY = /password|secret|token/i

export function propertyChanges(
  before: Record<string, string>,
  after: Record<string, string>
): Array<{ key: string; from: string | null; to: string | null }> {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)])
  const changes: Array<{ key: string; from: string | null; to: string | null }> = []

  for (const key of [...keys].sort((a, b) => a.localeCompare(b))) {
    if (before[key] === after[key]) {
      continue
    }

    const secret = SECRET_KEY.test(key)
    changes.push({
      key,
      from: secret ? "(oculto)" : (before[key] ?? null),
      to: secret ? "(oculto)" : (after[key] ?? null)
    })
  }

  return changes
}
