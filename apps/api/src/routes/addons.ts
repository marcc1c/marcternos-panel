import type { FastifyInstance } from "fastify"
import { PERMISSIONS } from "@marcternos/shared"
import type { Auth } from "../auth/index.js"
import type { Db } from "../db/index.js"
import type { Env } from "../env.js"
import { requireSession } from "../middleware/session.js"
import { assertPermission } from "../services/permissions.js"
import { validation } from "../lib/errors.js"
import { writeAudit } from "../services/audit.js"
import {
  deleteAddon,
  listAddons,
  uploadAddon
} from "../services/addons.js"

export function registerAddonRoutes(
  app: FastifyInstance,
  deps: { auth: Auth; db: Db; env: Env }
): void {
  app.get("/api/instances/:id/addons", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.FILES_VIEW, id)
    return listAddons(deps.db, deps.env, id)
  })

  app.post("/api/instances/:id/addons", async (request, reply) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id } = request.params as { id: string }
    assertPermission(session.grants, PERMISSIONS.FILES_MANAGE, id)

    const file = await request.file()
    if (!file) {
      throw validation("file is required")
    }

    const result = await uploadAddon(
      deps.db,
      deps.env,
      id,
      file.filename,
      file.file
    )
    await writeAudit(deps.db, {
      action: "addon.upload",
      userId: session.user.id,
      userEmail: session.user.email,
      instanceId: id,
      meta: { path: result.path, kind: result.kind }
    })
    return reply.code(201).send(result)
  })

  app.delete("/api/instances/:id/addons/:fileName", async (request, reply) => {
    const session = await requireSession(request, deps.auth, deps.db)
    const { id, fileName } = request.params as { id: string; fileName: string }
    assertPermission(session.grants, PERMISSIONS.FILES_MANAGE, id)
    await deleteAddon(deps.db, deps.env, id, decodeURIComponent(fileName))
    await writeAudit(deps.db, {
      action: "addon.delete",
      userId: session.user.id,
      userEmail: session.user.email,
      instanceId: id,
      meta: { fileName }
    })
    return reply.code(204).send()
  })
}
