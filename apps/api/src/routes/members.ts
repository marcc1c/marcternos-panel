import type { FastifyInstance } from "fastify"
import {
  hasPermission,
  isInstanceRole,
  PERMISSIONS,
  type PermissionGrant
} from "@marcternos/shared"
import type { Auth } from "../auth/index.js"
import type { Db } from "../db/index.js"
import { user } from "../db/schema.js"
import { requireSession } from "../middleware/session.js"
import { assertPermission } from "../services/permissions.js"
import {
  listInstanceMembers,
  removeInstanceMember,
  setInstanceMember
} from "../services/instance-members.js"
import { actorAudit, writeAudit } from "../services/audit.js"
import { validation } from "../lib/errors.js"

function assertCanManageMembers(grants: PermissionGrant[], instanceId: string): void {
  if (
    hasPermission(grants, PERMISSIONS.USERS_MANAGE) ||
    hasPermission(grants, PERMISSIONS.INSTANCE_UPDATE, instanceId)
  ) {
    return
  }

  assertPermission(grants, PERMISSIONS.USERS_MANAGE)
}

function assertCanViewMembers(grants: PermissionGrant[], instanceId: string): void {
  if (
    hasPermission(grants, PERMISSIONS.USERS_VIEW) ||
    hasPermission(grants, PERMISSIONS.INSTANCE_UPDATE, instanceId)
  ) {
    return
  }

  assertPermission(grants, PERMISSIONS.USERS_VIEW)
}

export function registerMemberRoutes(
  app: FastifyInstance,
  deps: { auth: Auth; db: Db }
): void {
  app.get("/api/instances/:id/members", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertCanViewMembers(session.grants, id)
    const members = await listInstanceMembers(deps.db, id)
    return { members }
  })

  /** Lightweight user picker for instance admins without global users.view. */
  app.get("/api/instances/:id/member-candidates", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertCanManageMembers(session.grants, id)

    const members = await listInstanceMembers(deps.db, id)
    const memberIds = new Set(members.map((member) => member.userId))
    const rows = await deps.db
      .select({
        id: user.id,
        email: user.email,
        name: user.name
      })
      .from(user)

    return {
      users: rows
        .filter((row) => !memberIds.has(row.id))
        .map((row) => ({
          id: row.id,
          email: row.email,
          name: row.name
        }))
    }
  })

  app.put("/api/instances/:id/members/:userId", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id, userId } = request.params as { id: string; userId: string }
    assertCanManageMembers(session.grants, id)

    const body =
      request.body && typeof request.body === "object"
        ? (request.body as Record<string, unknown>)
        : {}

    if (!isInstanceRole(body.role)) {
      throw validation("role must be admin, operator, or viewer")
    }

    const result = await setInstanceMember(deps.db, id, userId, body.role)
    await writeAudit(deps.db, {
      action: "members.set",
      ...actorAudit(request, session),
      instanceId: id,
      meta: { userId, role: body.role }
    })
    return result
  })

  app.delete("/api/instances/:id/members/:userId", async (request, reply) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id, userId } = request.params as { id: string; userId: string }
    assertCanManageMembers(session.grants, id)
    await removeInstanceMember(deps.db, id, userId)
    await writeAudit(deps.db, {
      action: "members.remove",
      ...actorAudit(request, session),
      instanceId: id,
      meta: { userId }
    })
    return reply.code(204).send()
  })
}
