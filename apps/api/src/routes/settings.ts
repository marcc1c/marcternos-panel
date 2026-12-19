import type { FastifyInstance } from "fastify"
import { PERMISSIONS } from "@marcternos/shared"
import type { Auth } from "../auth/index.js"
import type { Db } from "../db/index.js"
import type { Env } from "../env.js"
import { requireSession } from "../middleware/session.js"
import { assertPermission } from "../services/permissions.js"
import { getSettings, updateSettings } from "../services/settings.js"
import { actorAudit, writeAudit } from "../services/audit.js"

export function registerSettingsRoutes(
  app: FastifyInstance,
  deps: { auth: Auth; db: Db; env: Env }
): void {
  app.get("/api/settings", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    assertPermission(session.grants, PERMISSIONS.SETTINGS_VIEW)
    return getSettings(deps.db, deps.env)
  })

  app.put("/api/settings", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    assertPermission(session.grants, PERMISSIONS.SETTINGS_MANAGE)
    const body =
      request.body && typeof request.body === "object"
        ? (request.body as Record<string, unknown>)
        : {}
    const result = await updateSettings(deps.db, deps.env, body)
    await writeAudit(deps.db, {
      action: "settings.update",
      ...actorAudit(request, session),
      meta: { keys: Object.keys(body) }
    })
    return result
  })
}
