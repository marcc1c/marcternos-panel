import type { FastifyRequest } from "fastify"
import { fromNodeHeaders } from "better-auth/node"
import type { Auth } from "../auth/index.js"
import type { Db } from "../db/index.js"
import type { UserRow } from "../db/schema.js"
import { unauthorized } from "../lib/errors.js"
import {
  getEffectiveGrants,
  getUserById,
  type AuthUserView,
  toAuthUserView
} from "../services/permissions.js"
import type { PermissionGrant } from "@marcternos/shared"

export interface RequestAuth {
  user: AuthUserView
  row: UserRow
  grants: PermissionGrant[]
  sessionToken: string
}

/** Resolve the Better Auth session and load panel user + grants. */
export async function requireSession(
  request: FastifyRequest,
  auth: Auth,
  db: Db
): Promise<RequestAuth> {
  const session = await auth.api.getSession({
    headers: fromNodeHeaders(request.headers)
  })

  if (!session?.user?.id) {
    throw unauthorized()
  }

  const row = await getUserById(db, session.user.id)
  if (!row) {
    throw unauthorized("User no longer exists")
  }

  const grants = await getEffectiveGrants(db, row)

  return {
    user: toAuthUserView(row),
    row,
    grants,
    sessionToken: session.session.token
  }
}
