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
  restoreBackup,
  updateBackupMeta,
  updateBackupSettings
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

  app.patch("/api/instances/:id/backup-settings", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.BACKUPS_MANAGE, id)
    const body =
      request.body && typeof request.body === "object"
        ? (request.body as {
            autoEnabled?: boolean
            intervalHours?: number
            retainNormal?: number
            retainPreRestore?: number
          })
        : {}
    const result = await updateBackupSettings(deps.db, id, body)
    await writeAudit(deps.db, {
      action: "backup.settings",
      userId: session.user.id,
      userEmail: session.user.email,
      instanceId: id,
      meta: body
    })
    return result
  })

  app.post("/api/instances/:id/backups", async (request, reply) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.BACKUPS_MANAGE, id)
    const body =
      request.body && typeof request.body === "object"
        ? (request.body as {
            title?: string
            description?: string
            note?: string
          })
        : {}
    const created = await createBackup(
      deps.db,
      deps.docker,
      deps.env,
      id,
      { userId: session.user.id, email: session.user.email },
      {
        kind: "manual",
        title: body.title,
        description: body.description ?? body.note
      }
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
        kind: created.kind,
        title: created.title,
        stoppedServer: created.stoppedServer
      }
    })
    return reply.code(201).send(created)
  })

  app.patch("/api/instances/:id/backups/:backupId", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id, backupId } = request.params as { id: string; backupId: string }
    assertPermission(session.grants, PERMISSIONS.BACKUPS_MANAGE, id)
    const body =
      request.body && typeof request.body === "object"
        ? (request.body as {
            title?: string | null
            description?: string | null
          })
        : {}
    const updated = await updateBackupMeta(deps.db, id, backupId, body)
    await writeAudit(deps.db, {
      action: "backup.update",
      userId: session.user.id,
      userEmail: session.user.email,
      instanceId: id,
      meta: { backupId, ...body }
    })
    return updated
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
      { userId: session.user.id, email: session.user.email },
      { startAfter }
    )
    await writeAudit(deps.db, {
      action: "backup.restore",
      userId: session.user.id,
      userEmail: session.user.email,
      instanceId: id,
      meta: {
        backupId,
        startAfter,
        preRestoreBackupId: result.preRestoreBackupId
      }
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
