import { eq, sql } from "drizzle-orm"
import {
  ALL_PERMISSIONS,
  ROLE_PRESETS,
  type PermissionGrant
} from "@marcternos/shared"
import { hashPassword } from "better-auth/crypto"
import type { Db } from "../db/index.js"
import { account, permissionGrants, user } from "../db/schema.js"
import type { Env } from "../env.js"
import { createId } from "../lib/ids.js"

function isMissingRelationError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false
  }

  const code = "code" in error ? String(error.code) : ""
  const message =
    error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase()

  return (
    code === "42P01" ||
    message.includes("does not exist") ||
    (message.includes("relation") && message.includes("user"))
  )
}

/** Seed the first Owner when the user table is empty. */
export async function seedOwnerIfNeeded(db: Db, env: Env, log: {
  info: (obj: unknown, msg?: string) => void
  warn: (obj: unknown, msg?: string) => void
  error?: (obj: unknown, msg?: string) => void
}): Promise<void> {
  let count = 0
  try {
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(user)
    count = row?.count ?? 0
  } catch (error) {
    if (isMissingRelationError(error)) {
      const message =
        "Auth tables missing — apply schema with db:push or restart after migrate"
      log.error?.({ err: error }, message)
      throw new Error(message)
    }
    throw error
  }

  if (count > 0) {
    log.info({ count }, "Owner seed skipped — users already exist")
    return
  }

  const userId = createId("usr")
  const now = new Date()
  const passwordHash = await hashPassword(env.OWNER_PASSWORD)

  await db.insert(user).values({
    id: userId,
    name: env.OWNER_NAME,
    email: env.OWNER_EMAIL.toLowerCase(),
    emailVerified: true,
    rolePreset: ROLE_PRESETS.owner,
    createdAt: now,
    updatedAt: now
  })

  await db.insert(account).values({
    id: createId("acc"),
    accountId: userId,
    providerId: "credential",
    userId,
    password: passwordHash,
    createdAt: now,
    updatedAt: now
  })

  const grants: PermissionGrant[] = ALL_PERMISSIONS.map((permission) => ({
    permission,
    scopeType: "global",
    instanceId: null
  }))

  await db.insert(permissionGrants).values(
    grants.map((grant) => ({
      id: createId("grant"),
      userId,
      permission: grant.permission,
      scopeType: "global" as const,
      instanceId: null,
      createdAt: now
    }))
  )

  log.info({ email: env.OWNER_EMAIL, userId }, "Seeded Owner user")
}

/** Ensure a user still has at least one owner after mutations. */
export async function countOwners(db: Db): Promise<number> {
  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(user)
    .where(eq(user.rolePreset, ROLE_PRESETS.owner))

  return count
}
