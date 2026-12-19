import type { FastifyInstance } from "fastify"
import { PERMISSIONS } from "@marcternos/shared"
import type { Auth } from "../auth/index.js"
import type { Db } from "../db/index.js"
import { requireSession } from "../middleware/session.js"
import { assertPermission } from "../services/permissions.js"
import {
  createUser,
  deleteUser,
  getUserDto,
  listUsers,
  updateUser
} from "../services/users.js"
import { actorAudit, writeAudit } from "../services/audit.js"
import { notFound } from "../lib/errors.js"

export function registerUserRoutes(
  app: FastifyInstance,
  deps: { auth: Auth; db: Db }
): void {
  app.get("/api/users", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    assertPermission(session.grants, PERMISSIONS.USERS_VIEW)
    const users = await listUsers(deps.db)
    return { users }
  })

  app.get("/api/users/:id", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    assertPermission(session.grants, PERMISSIONS.USERS_VIEW)
    const { id } = request.params as { id: string }
    const found = await getUserDto(deps.db, id)
    if (!found) {
      throw notFound("User not found")
    }
    return found
  })

  app.post("/api/users", async (request, reply) => {
    const session = await requireSession(request, deps.auth, deps.db)
    assertPermission(session.grants, PERMISSIONS.USERS_MANAGE)
    const body =
      request.body && typeof request.body === "object"
        ? (request.body as Record<string, unknown>)
        : {}
    const created = await createUser(deps.db, body)
    await writeAudit(deps.db, {
      action: "users.create",
      ...actorAudit(request, session),
      meta: { email: created.email, name: created.name }
    })
    return reply.code(201).send(created)
  })

  app.patch("/api/users/:id", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    assertPermission(session.grants, PERMISSIONS.USERS_MANAGE)
    const { id } = request.params as { id: string }
    const body =
      request.body && typeof request.body === "object"
        ? (request.body as Record<string, unknown>)
        : {}
    const updated = await updateUser(deps.db, id, body, session.user.id)
    await writeAudit(deps.db, {
      action: "users.update",
      ...actorAudit(request, session),
      meta: {
        email: updated.email,
        keys: Object.keys(body).filter((key) => key !== "password"),
        passwordChanged: typeof body.password === "string" && body.password.length > 0
      }
    })
    return updated
  })

  app.delete("/api/users/:id", async (request, reply) => {
    const session = await requireSession(request, deps.auth, deps.db)
    assertPermission(session.grants, PERMISSIONS.USERS_MANAGE)
    const { id } = request.params as { id: string }
    await deleteUser(deps.db, id, session.user.id)
    await writeAudit(deps.db, {
      action: "users.delete",
      ...actorAudit(request, session),
      meta: { userId: id }
    })
    return reply.code(204).send()
  })
}
