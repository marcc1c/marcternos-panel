import type { FastifyInstance } from "fastify"
import { PERMISSIONS } from "@marcternos/shared"
import type { Auth } from "../auth/index.js"
import type { Db } from "../db/index.js"
import { requireSession } from "../middleware/session.js"
import { assertPermission } from "../services/permissions.js"
import { validation } from "../lib/errors.js"
import { getVersionCatalog } from "../services/catalog.js"

export function registerCatalogRoutes(
  app: FastifyInstance,
  deps: { auth: Auth; db: Db }
): void {
  app.get("/api/catalog/versions", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)
    assertPermission(session.grants, PERMISSIONS.INSTANCE_VIEW)
    const software = (request.query as { software?: string }).software
    if (!software) {
      throw validation("software query is required")
    }
    return getVersionCatalog(deps.db, software)
  })
}
