import type { FastifyInstance } from "fastify"
import type { Auth } from "../auth/index.js"
import type { Db } from "../db/index.js"
import { requireSession } from "../middleware/session.js"

export function registerMeRoutes(
  app: FastifyInstance,
  deps: { auth: Auth; db: Db }
): void {
  app.get("/api/me", async (request) => {
    const session = await requireSession(request, deps.auth, deps.db)

    return {
      user: {
        id: session.user.id,
        email: session.user.email,
        name: session.user.name,
        rolePreset: session.user.rolePreset
      },
      permissions: session.grants,
      authDisabled: session.authDisabled
    }
  })
}
