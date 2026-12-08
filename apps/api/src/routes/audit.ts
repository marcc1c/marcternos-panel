import type { FastifyInstance } from "fastify"
import { PERMISSIONS } from "@marcternos/shared"
import type { Auth } from "../auth/index.js"
import type { Db } from "../db/index.js"
import { requireSession } from "../middleware/session.js"
import { assertPermission } from "../services/permissions.js"
import { listAudit } from "../services/audit.js"

export function registerAuditRoutes(
  app: FastifyInstance,
  deps: { auth: Auth; db: Db }
): void {
  app.get("/api/audit", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    assertPermission(session.grants, PERMISSIONS.SETTINGS_VIEW)
    const limitRaw = (request.query as { limit?: string }).limit
    const limit = limitRaw ? Number(limitRaw) : 100
    const entries = await listAudit(deps.db, limit)
    return { entries }
  })
}
