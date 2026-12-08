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
import {
  createInstance,
  deleteInstance,
  getInstance,
  listInstances,
  startInstance,
  stopInstance
} from "../services/instances.js"
export function registerInstanceRoutes(
  app: FastifyInstance,
  deps: { auth: Auth; db: Db; env: Env; docker: DockerService }
): void {
  app.get("/api/instances", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    assertPermission(session.grants, PERMISSIONS.INSTANCE_VIEW)
    const filter = visibleInstanceFilter(session.grants)
    const items = await listInstances(deps.db, deps.docker, filter)
    return { instances: items }
  })

  app.post("/api/instances", async (request, reply) => {
    const session = await requireSession(request, deps.auth, deps.db)
    assertPermission(session.grants, PERMISSIONS.INSTANCE_CREATE)
    const body =
      request.body && typeof request.body === "object"
        ? (request.body as Record<string, unknown>)
        : {}
    const created = await createInstance(deps.db, deps.docker, deps.env, body)
    return reply.code(201).send(created)
  })

  app.get("/api/instances/:id", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.INSTANCE_VIEW, id)
    return getInstance(deps.db, deps.docker, id)
  })

  app.post("/api/instances/:id/start", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.INSTANCE_START, id)
    return startInstance(deps.db, deps.docker, id)
  })

  app.post("/api/instances/:id/stop", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.INSTANCE_STOP, id)
    return stopInstance(deps.db, deps.docker, id)
  })

  app.delete("/api/instances/:id", async (request, reply) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.INSTANCE_DELETE, id)
    const wipe = (request.query as { wipe?: string }).wipe === "true"
    await deleteInstance(deps.db, deps.docker, deps.env, id, wipe)
    return reply.code(204).send()
  })
}
