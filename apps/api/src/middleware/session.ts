import type { FastifyRequest } from "fastify"
import { fromNodeHeaders } from "better-auth/node"
import { eq } from "drizzle-orm"
import type { Auth } from "../auth/index.js"
import type { Db } from "../db/index.js"
import { user, type UserRow } from "../db/schema.js"
import { loadEnv } from "../env.js"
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
  authDisabled: boolean
}

async function resolveOwnerAuth(db: Db): Promise<RequestAuth> {
  const env = loadEnv()
  const email = env.OWNER_EMAIL.toLowerCase()
  const [row] = await db.select().from(user).where(eq(user.email, email)).limit(1)

  if (!row) {
    throw unauthorized("Auth disabled but owner user is missing")
  }

  const grants = await getEffectiveGrants(db, row)

  return {
    user: toAuthUserView(row),
    row,
    grants,
    sessionToken: "auth-disabled",
    authDisabled: true
  }
}

/** Resolve the Better Auth session and load panel user + grants. */
export async function requireSession(
  request: FastifyRequest,
  auth: Auth,
  db: Db
): Promise<RequestAuth> {
  const env = loadEnv()
  if (env.AUTH_DISABLED) {
    return resolveOwnerAuth(db)
  }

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
    sessionToken: session.session.token,
    authDisabled: false
  }
}
