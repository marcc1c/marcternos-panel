import type { FastifyInstance } from "fastify"
import { PERMISSIONS } from "@marcternos/shared"
import type { Auth } from "../auth/index.js"
import type { Db } from "../db/index.js"
import type { Env } from "../env.js"
import { requireSession } from "../middleware/session.js"
import {
  assertPermission,
  visibleInstanceFilter
} from "../services/permissions.js"
import type { DockerService } from "../services/docker.js"
import { writeAudit } from "../services/audit.js"
import {
  createInstance,
  deleteInstance,
  getInstance,
  listInstances,
  recoverOrphanInstances,
  restartInstance,
  startInstance,
  stopInstance,
  updateInstance
} from "../services/instances.js"

export function registerInstanceRoutes(
  app: FastifyInstance,
  deps: { auth: Auth; db: Db; env: Env; docker: DockerService }
): void {
  app.get("/api/instances", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    assertPermission(session.grants, PERMISSIONS.INSTANCE_VIEW)
    const filter = visibleInstanceFilter(session.grants)
    const items = await listInstances(deps.db, deps.docker, deps.env, filter)
    return { instances: items }
  })

  app.post("/api/instances/recover", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    assertPermission(session.grants, PERMISSIONS.INSTANCE_CREATE)
    const recovered = await recoverOrphanInstances(
      deps.db,
      deps.docker,
      deps.env
    )
    await writeAudit(deps.db, {
      action: "instance.recover",
      userId: session.user.id,
      userEmail: session.user.email,
      instanceId: null,
      meta: { recovered }
    })
    return { recovered }
  })

  app.post("/api/instances", async (request, reply) => {
    const session = await requireSession(request, deps.auth, deps.db)
    assertPermission(session.grants, PERMISSIONS.INSTANCE_CREATE)
    const body =
      request.body && typeof request.body === "object"
        ? (request.body as Record<string, unknown>)
        : {}
    const created = await createInstance(deps.db, deps.docker, deps.env, body)
    await writeAudit(deps.db, {
      action: "instance.create",
      userId: session.user.id,
      userEmail: session.user.email,
      instanceId: created.id,
      meta: { name: created.name }
    })
    return reply.code(201).send(created)
  })

  app.get("/api/instances/:id", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.INSTANCE_VIEW, id)
    return getInstance(deps.db, deps.docker, deps.env, id)
  })

  app.patch("/api/instances/:id", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.INSTANCE_UPDATE, id)
    const body =
      request.body && typeof request.body === "object"
        ? (request.body as Record<string, unknown>)
        : {}
    const updated = await updateInstance(deps.db, deps.docker, deps.env, id, body)
    await writeAudit(deps.db, {
      action: "instance.update",
      userId: session.user.id,
      userEmail: session.user.email,
      instanceId: id,
      meta: {
        keys: Object.keys(body),
        pendingRestart: Boolean(updated.pendingRestart)
      }
    })
    return updated
  })

  app.post("/api/instances/:id/start", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.INSTANCE_START, id)
    const result = await startInstance(deps.db, deps.docker, deps.env, id)
    await writeAudit(deps.db, {
      action: "instance.start",
      userId: session.user.id,
      userEmail: session.user.email,
      instanceId: id
    })
    return result
  })

  app.post("/api/instances/:id/stop", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.INSTANCE_STOP, id)
    const result = await stopInstance(deps.db, deps.docker, id)
    await writeAudit(deps.db, {
      action: "instance.stop",
      userId: session.user.id,
      userEmail: session.user.email,
      instanceId: id
    })
    return result
  })

  app.post("/api/instances/:id/restart", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.INSTANCE_RESTART, id)
    const result = await restartInstance(deps.db, deps.docker, deps.env, id)
    await writeAudit(deps.db, {
      action: "instance.restart",
      userId: session.user.id,
      userEmail: session.user.email,
      instanceId: id
    })
    return result
  })

  app.delete("/api/instances/:id", async (request, reply) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.INSTANCE_DELETE, id)
    const wipe = (request.query as { wipe?: string }).wipe === "true"
    await deleteInstance(deps.db, deps.docker, deps.env, id, wipe)
    await writeAudit(deps.db, {
      action: "instance.delete",
      userId: session.user.id,
      userEmail: session.user.email,
      instanceId: id,
      meta: { wipe }
    })
    return reply.code(204).send()
  })
}
