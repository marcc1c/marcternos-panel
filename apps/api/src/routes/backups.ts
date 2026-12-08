import { createReadStream } from "node:fs"
import { stat } from "node:fs/promises"
import type { FastifyInstance } from "fastify"
import { PERMISSIONS } from "@marcternos/shared"
import type { Auth } from "../auth/index.js"
import type { Db } from "../db/index.js"
import type { Env } from "../env.js"
import { requireSession } from "../middleware/session.js"
import { assertPermission } from "../services/permissions.js"
import type { DockerService } from "../services/docker.js"
import { writeAudit } from "../services/audit.js"
import {
  createBackup,
  deleteBackup,
  getBackupRow,
  listBackups,
  resolveBackupPath,
  restoreBackup
} from "../services/backups.js"

export function registerBackupRoutes(
  app: FastifyInstance,
  deps: { auth: Auth; db: Db; env: Env; docker: DockerService }
): void {
  app.get("/api/instances/:id/backups", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.BACKUPS_VIEW, id)
    return listBackups(deps.db, deps.env, id)
  })

  app.post("/api/instances/:id/backups", async (request, reply) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.BACKUPS_MANAGE, id)
    const body =
      request.body && typeof request.body === "object"
        ? (request.body as { note?: string })
        : {}
    const created = await createBackup(
      deps.db,
      deps.docker,
      deps.env,
      id,
      { userId: session.user.id, email: session.user.email },
      body.note
    )
    if (created.stoppedServer) {
      await writeAudit(deps.db, {
        action: "instance.stop",
        userId: session.user.id,
        userEmail: session.user.email,
        instanceId: id,
        meta: { reason: "backup.create" }
      })
    }
    await writeAudit(deps.db, {
      action: "backup.create",
      userId: session.user.id,
      userEmail: session.user.email,
      instanceId: id,
      meta: {
        backupId: created.id,
        note: body.note ?? null,
        stoppedServer: created.stoppedServer
      }
    })
    return reply.code(201).send(created)
  })

  app.get("/api/instances/:id/backups/:backupId/download", async (request, reply) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id, backupId } = request.params as { id: string; backupId: string }
    assertPermission(session.grants, PERMISSIONS.BACKUPS_VIEW, id)
    const row = await getBackupRow(deps.db, id, backupId)
    const full = resolveBackupPath(deps.env, id, row.fileName)
    const fileStat = await stat(full)
    reply.header("Content-Type", "application/zip")
    reply.header(
      "Content-Disposition",
      `attachment; filename="${row.fileName}"`
    )
    reply.header("Content-Length", String(fileStat.size))
    return reply.send(createReadStream(full))
  })

  app.post("/api/instances/:id/backups/:backupId/restore", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id, backupId } = request.params as { id: string; backupId: string }
    assertPermission(session.grants, PERMISSIONS.BACKUPS_MANAGE, id)
    const body =
      request.body && typeof request.body === "object"
        ? (request.body as { startAfter?: boolean })
        : {}
    const startAfter = body.startAfter !== false
    const result = await restoreBackup(
      deps.db,
      deps.docker,
      deps.env,
      id,
      backupId,
      { startAfter }
    )
    await writeAudit(deps.db, {
      action: "backup.restore",
      userId: session.user.id,
      userEmail: session.user.email,
      instanceId: id,
      meta: { backupId, startAfter }
    })
    return result
  })

  app.delete("/api/instances/:id/backups/:backupId", async (request, reply) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id, backupId } = request.params as { id: string; backupId: string }
    assertPermission(session.grants, PERMISSIONS.BACKUPS_MANAGE, id)
    await deleteBackup(deps.db, deps.env, id, backupId)
    await writeAudit(deps.db, {
      action: "backup.delete",
      userId: session.user.id,
      userEmail: session.user.email,
      instanceId: id,
      meta: { backupId }
    })
    return reply.code(204).send()
  })
}
