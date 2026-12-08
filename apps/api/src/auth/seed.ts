import { and, eq, sql } from "drizzle-orm"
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

async function ensureOwnerGrants(db: Db, userId: string): Promise<void> {
  const existing = await db
    .select({ permission: permissionGrants.permission })
    .from(permissionGrants)
    .where(
      and(
        eq(permissionGrants.userId, userId),
        eq(permissionGrants.scopeType, "global")
      )
    )

  const have = new Set(existing.map((row) => row.permission))
  const missing = ALL_PERMISSIONS.filter((permission) => !have.has(permission))
  if (missing.length === 0) {
    return
  }

  const now = new Date()
  const grants: PermissionGrant[] = missing.map((permission) => ({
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
}

/**
 * Bootstrap owner from OWNER_* env.
 * Creates the account when missing; always syncs password/name/role from env
 * so local/NAS restarts recover from a drifted hash without manual SQL.
 */
export async function seedOwnerIfNeeded(
  db: Db,
  env: Env,
  log: {
    info: (obj: unknown, msg?: string) => void
    warn: (obj: unknown, msg?: string) => void
    error?: (obj: unknown, msg?: string) => void
  }
): Promise<void> {
  const email = env.OWNER_EMAIL.toLowerCase()
  const now = new Date()

  try {
    await db.select({ count: sql<number>`count(*)::int` }).from(user)
  } catch (error) {
    if (isMissingRelationError(error)) {
      const message =
        "Auth tables missing — apply schema with db:push or restart after migrate"
      log.error?.({ err: error }, message)
      throw new Error(message)
    }
    throw error
  }

  const passwordHash = await hashPassword(env.OWNER_PASSWORD)
  const [existing] = await db
    .select()
    .from(user)
    .where(eq(user.email, email))
    .limit(1)

  if (!existing) {
    const userId = createId("usr")

    await db.insert(user).values({
      id: userId,
      name: env.OWNER_NAME,
      email,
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

    await ensureOwnerGrants(db, userId)
    log.info({ email, userId }, "Seeded Owner user")
    return
  }

  const userId = existing.id

  await db
    .update(user)
    .set({
      name: env.OWNER_NAME,
      emailVerified: true,
      rolePreset: ROLE_PRESETS.owner,
      updatedAt: now
    })
    .where(eq(user.id, userId))

  const [cred] = await db
    .select()
    .from(account)
    .where(
      and(eq(account.userId, userId), eq(account.providerId, "credential"))
    )
    .limit(1)

  if (cred) {
    await db
      .update(account)
      .set({
        password: passwordHash,
        updatedAt: now
      })
      .where(eq(account.id, cred.id))
  } else {
    await db.insert(account).values({
      id: createId("acc"),
      accountId: userId,
      providerId: "credential",
      userId,
      password: passwordHash,
      createdAt: now,
      updatedAt: now
    })
  }

  await ensureOwnerGrants(db, userId)
  log.info({ email, userId }, "Synced Owner credentials from OWNER_* env")
}

/** Ensure a user still has at least one owner after mutations. */
export async function countOwners(db: Db): Promise<number> {
  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(user)
    .where(eq(user.rolePreset, ROLE_PRESETS.owner))

  return count
}
