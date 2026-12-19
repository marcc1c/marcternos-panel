import type { FastifyInstance } from "fastify"
import multipart from "@fastify/multipart"
import { PERMISSIONS } from "@marcternos/shared"
import type { Auth } from "../auth/index.js"
import type { Db } from "../db/index.js"
import type { Env } from "../env.js"
import { requireSession } from "../middleware/session.js"
import { assertPermission } from "../services/permissions.js"
import { actorAudit, writeAudit } from "../services/audit.js"
import { validation } from "../lib/errors.js"
import {
  createDirectory,
  deletePath,
  listFiles,
  openDownloadStream,
  openZipDownloadStream,
  readTextFile,
  renamePath,
  readServerIcon,
  saveServerIcon,
  saveUpload,
  writeTextFile
} from "../services/files.js"

export async function registerFileRoutes(
  app: FastifyInstance,
  deps: { auth: Auth; db: Db; env: Env }
): Promise<void> {
  await app.register(multipart, {
    limits: {
      fileSize: 50 * 1024 * 1024
    }
  })

  app.get("/api/instances/:id/files", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.FILES_VIEW, id)
    const pathQuery = (request.query as { path?: string }).path ?? ""
    return listFiles(deps.db, deps.env, id, pathQuery)
  })

  app.get("/api/instances/:id/files/content", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.FILES_VIEW, id)
    const pathQuery = (request.query as { path?: string }).path
    if (!pathQuery) {
      throw validation("path is required")
    }
    return readTextFile(deps.db, deps.env, id, pathQuery)
  })

  app.put("/api/instances/:id/files/content", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.FILES_MANAGE, id)
    const body =
      request.body && typeof request.body === "object"
        ? (request.body as { path?: string; content?: string })
        : {}
    if (!body.path) {
      throw validation("path is required")
    }
    const result = await writeTextFile(
      deps.db,
      deps.env,
      id,
      body.path,
      body.content ?? ""
    )
    await writeAudit(deps.db, {
      action: "files.write",
      ...actorAudit(request, session),
      instanceId: id,
      meta: {
        path: body.path,
        bytes: (body.content ?? "").length
      }
    })
    return result
  })

  app.get("/api/instances/:id/files/download", async (request, reply) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.FILES_VIEW, id)
    const pathQuery = (request.query as { path?: string }).path
    if (!pathQuery) {
      throw validation("path is required")
    }
    const file = await openDownloadStream(deps.db, deps.env, id, pathQuery)
    reply.header(
      "Content-Disposition",
      `attachment; filename="${file.fileName}"`
    )
    reply.header("Content-Length", String(file.size))
    return reply.send(file.stream)
  })

  app.get("/api/instances/:id/files/zip", async (request, reply) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.FILES_VIEW, id)
    const pathQuery = (request.query as { path?: string }).path ?? ""
    const zip = await openZipDownloadStream(deps.db, deps.env, id, pathQuery)
    reply.header("Content-Type", "application/zip")
    reply.header(
      "Content-Disposition",
      `attachment; filename="${zip.fileName}"`
    )
    return reply.send(zip.stream)
  })

  app.post("/api/instances/:id/files/rename", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.FILES_MANAGE, id)
    const body =
      request.body && typeof request.body === "object"
        ? (request.body as { path?: string; newName?: string })
        : {}
    if (!body.path || !body.newName) {
      throw validation("path and newName are required")
    }
    const result = await renamePath(deps.db, deps.env, id, body.path, body.newName)
    await writeAudit(deps.db, {
      action: "files.rename",
      ...actorAudit(request, session),
      instanceId: id,
      meta: { path: body.path, newName: body.newName }
    })
    return result
  })

  app.post("/api/instances/:id/files/mkdir", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.FILES_MANAGE, id)
    const body =
      request.body && typeof request.body === "object"
        ? (request.body as { path?: string })
        : {}
    if (!body.path) {
      throw validation("path is required")
    }
    const result = await createDirectory(deps.db, deps.env, id, body.path)
    await writeAudit(deps.db, {
      action: "files.mkdir",
      ...actorAudit(request, session),
      instanceId: id,
      meta: { path: body.path }
    })
    return result
  })

  app.get("/api/instances/:id/server-icon", async (request, reply) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.INSTANCE_VIEW, id)
    const file = await readServerIcon(deps.db, deps.env, id)
    reply.header("Content-Type", "image/png")
    reply.header("Cache-Control", "no-store")
    reply.header("Content-Length", String(file.size))
    return reply.send(file.stream)
  })

  app.post("/api/instances/:id/server-icon", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.INSTANCE_UPDATE, id)
    const file = await request.file()
    if (!file) {
      throw validation("file is required")
    }
    const result = await saveServerIcon(deps.db, deps.env, id, file.file)
    await writeAudit(deps.db, {
      action: "files.icon",
      ...actorAudit(request, session),
      instanceId: id,
      meta: { fileName: file.filename }
    })
    return result
  })

  app.post("/api/instances/:id/files/upload", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.FILES_MANAGE, id)
    const dir = (request.query as { path?: string }).path ?? ""
    const file = await request.file()
    if (!file) {
      throw validation("file is required")
    }
    const result = await saveUpload(
      deps.db,
      deps.env,
      id,
      dir,
      file.filename,
      file.file
    )
    await writeAudit(deps.db, {
      action: "files.upload",
      ...actorAudit(request, session),
      instanceId: id,
      meta: { path: dir, fileName: file.filename }
    })
    return result
  })

  app.delete("/api/instances/:id/files", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.FILES_MANAGE, id)
    const pathQuery = (request.query as { path?: string }).path
    if (!pathQuery) {
      throw validation("path is required")
    }
    const result = await deletePath(deps.db, deps.env, id, pathQuery)
    await writeAudit(deps.db, {
      action: "files.delete",
      ...actorAudit(request, session),
      instanceId: id,
      meta: { path: pathQuery }
    })
    return result
  })
}
